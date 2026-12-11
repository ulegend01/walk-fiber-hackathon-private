import { resolve } from 'node:path';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs';

import { AdminService } from './admin.mjs';
import { loadAdminKey, loadPlatformSecret } from './admin-key.mjs';
import { WalkFaucet } from './faucet.mjs';

import { DenyAllAttestationVerifier, RemoteAttestationVerifier } from './attestation.mjs';
import { openDatabase } from './database.mjs';
import { FiberClient } from './fiber-client.mjs';
import { verifyFiberTestnetNetwork } from './network-guard.mjs';
import { createHttpServer } from './http-server.mjs';
import { WalkService } from './walk-service.mjs';
import { loadDemoPolicyFile, watchDemoPolicy } from './demo-policy.mjs';

const port = Number(process.env.WALK_API_PORT ?? 8787);
const host = process.env.WALK_API_HOST ?? '127.0.0.1';
const database = openDatabase(process.env.WALK_DATABASE_PATH ?? resolve('backend', 'data', 'walk.sqlite'));
const fiber = new FiberClient({ rpcUrl: process.env.WALK_FIBER_RPC_URL ?? 'http://127.0.0.1:8237/' });
const attestation = process.env.WALK_ATTESTATION_VERIFY_URL
  ? new RemoteAttestationVerifier({
      verifyUrl: process.env.WALK_ATTESTATION_VERIFY_URL,
      apiKey: process.env.WALK_ATTESTATION_API_KEY,
      policy: process.env.WALK_ATTESTATION_POLICY ?? 'production-play',
    })
  : new DenyAllAttestationVerifier();
const rewardNetwork = process.env.WALK_REWARD_NETWORK ?? 'disabled';
const demoPolicyFile = process.env.WALK_TESTNET_DEMO_POLICY_FILE ?? '';
const demoPolicy = demoPolicyFile ? loadDemoPolicyFile(demoPolicyFile) : null;
const networkVerifier = () => verifyFiberTestnetNetwork(fiber, {
  rpcUrl: process.env.WALK_CKB_TESTNET_RPC_URL ?? 'https://testnet.ckb.dev/',
});
const service = new WalkService({ walletEnabled: process.env.WALK_WALLET === 'testnet-custodial', database, fiber, attestation, rewardNetwork, demoPolicy, networkVerifier });
if (demoPolicyFile && demoPolicy) watchDemoPolicy(demoPolicyFile, service);
// Roles + Walk Admin. Nobody is an administrator until the host runs the bootstrap command; the faucet exists only when a payer node is configured and stays closed until opened from Walk Admin.
const admin = new AdminService({ service, adminKey: loadAdminKey(), fiber });
service.admin = admin;
const platformSecret = loadPlatformSecret();
const faucet = process.env.WALK_FAUCET_RPC_URL ? new WalkFaucet({ service, payer: new FiberClient({ rpcUrl: process.env.WALK_FAUCET_RPC_URL }), killSwitch: process.env.WALK_FAUCET_DISABLED === 'true', ticketSecret: platformSecret }) : null;
admin.faucet = faucet;
const allowedOrigins = String(process.env.WALK_ALLOWED_ORIGINS ?? '').split(',').map(value => value.trim()).filter(Boolean);
const publicHtml = readFileSync(resolve('backend', 'public', 'index.html'), 'utf8');
const publicScript = readFileSync(resolve('backend', 'public', 'app.js'), 'utf8');
const androidApkPath = resolve('artifacts', 'Walk-1.4.0-alpha2-arm64.apk');
const server = createHttpServer({ service, allowedOrigins, publicHtml, publicScript, androidApkPath, requireHttps: process.env.WALK_REQUIRE_HTTPS === 'true', admin, faucet, platformSecret, adminLoopbackOnly: process.env.WALK_ADMIN_LOOPBACK_ONLY === 'true' });
// Consistent daily copies of the database (SQLite VACUUM INTO), kept for 14 days. Restore: stop the API, copy a file over backend/data/walk.sqlite, start the API.
{
  const dir = resolve('backend', 'runtime', 'backups'); mkdirSync(dir, { recursive: true });
  const backup = () => { try { const name = `walk-${new Date().toISOString().slice(0, 10)}.sqlite`; const target = resolve(dir, name); if (!existsSync(target)) database.exec(`VACUUM INTO '${target.replace(/'/g, "''")}'`); const old = readdirSync(dir).filter(n => /^walk-\d{4}-\d{2}-\d{2}\.sqlite$/.test(n)).sort().slice(0, -14); for (const n of old) rmSync(resolve(dir, n)); } catch (error) { console.error(`Daily backup failed: ${error.message}`); } };
  backup(); const backupTimer = setInterval(backup, 6 * 3600_000); backupTimer.unref?.();
}
if (faucet) { const t = setInterval(() => { faucet.reconcile().catch(() => {}); }, 60_000); t.unref?.(); }
{ const views = admin.views ?? (admin.views = new (await import('./admin-views.mjs')).AdminViews(admin)); let beat = 0; const t = setInterval(() => { beat += 1; views.runHealthChecks({ publicUrl: process.env.WALK_PUBLIC_URL ?? '', integrity: beat % 60 === 1 }).catch(() => {}); }, 60_000); t.unref?.(); }

if (process.env.WALK_ADMIN_PRIVATE_PORT) { const { startPrivateAdminListener } = await import('./admin-private-listener.mjs'); startPrivateAdminListener({ targetPort: port, port: Number(process.env.WALK_ADMIN_PRIVATE_PORT) }); console.log('Walk Admin private listener on 127.0.0.1:' + process.env.WALK_ADMIN_PRIVATE_PORT + ' (forward it with a tailnet-only proxy; never expose it publicly).'); }
server.listen(port, host, () => {
  console.log(`Walk API listening on http://${host}:${port}`);
  if (!process.env.WALK_ATTESTATION_VERIFY_URL) {
    console.warn('Shared activity sync is locked: WALK_ATTESTATION_VERIFY_URL is not configured.');
  }
  if (demoPolicy) console.warn('Testnet human-review activity policy is enabled for its explicit challenge and account allowlists only.');
  if (rewardNetwork === 'testnet') {
    const payoutTimer = setInterval(() => {
      service.processQueuedClaims().catch(error => logPayoutWorkerFailure('tick', error));
    }, 15_000);
    payoutTimer.unref();
    service.processQueuedClaims().catch(error => logPayoutWorkerFailure('startup', error));
    const walletTimer = setInterval(() => { service.wallet.processWithdrawals().catch(error => logPayoutWorkerFailure('wallet', error)); }, 15_000);
    walletTimer.unref?.();
    service.wallet.processWithdrawals().catch(error => logPayoutWorkerFailure('wallet-startup', error));
    let reconciling = false; const reconcileTimer = setInterval(async () => { if (reconciling) return; reconciling = true; try { await service.wallet.reconcilePendingDeposits(); await service.reconcilePendingFunding(); } catch (error) { logPayoutWorkerFailure('reconcile', error); } finally { reconciling = false; } }, 20_000);
    reconcileTimer.unref?.();
  }
});

let shuttingDown = false;
function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`Walk API received ${signal}; closing the HTTP listener and SQLite connection.`);
  const forcedExit = setTimeout(() => process.exit(1), 10_000);
  forcedExit.unref();
  server.close(() => {
    clearTimeout(forcedExit);
    database.close();
    process.exit(0);
  });
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));


function logPayoutWorkerFailure(stage, error) {
  // Message only: never log invoices, payment preimages, keys or request bodies.
  const reason = String(error?.message ?? 'unknown').replace(/(fibt|0x)[0-9a-z]{16,}/gi, '[redacted]').slice(0, 200);
  console.error(`${new Date().toISOString()} Walk payout reconciliation ${stage} failed: ${reason}`);
}
