import { resolve } from 'node:path';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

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
const androidApkPath = resolve('artifacts', 'Walk-1.4.10-arm64.apk');
const server = createHttpServer({ service, allowedOrigins, publicHtml, publicScript, androidApkPath, siteDir: process.env.WALK_SITE === 'on' ? resolve('backend', 'public', 'site') : '', requireHttps: process.env.WALK_REQUIRE_HTTPS === 'true', admin, faucet, platformSecret, adminLoopbackOnly: process.env.WALK_ADMIN_LOOPBACK_ONLY === 'true' });
// Process diagnostics: a heartbeat file lets the next start say whether the previous run ended cleanly, and why this one began.
{
  const beatFile = resolve('backend', 'runtime', 'api-heartbeat.json'); mkdirSync(resolve('backend', 'runtime'), { recursive: true });
  try { const prev = JSON.parse(readFileSync(beatFile, 'utf8')); const deploy = existsSync(resolve('backend', 'runtime', 'api-restart-requested.txt')); if (deploy) { rmSync(resolve('backend', 'runtime', 'api-restart-requested.txt')); console.warn(`Previous API process ${prev.pid} was stopped by backend/restart-api.ps1 (a deployment).`); } else if (!prev.clean) console.warn(`Previous API process ${prev.pid} (started ${prev.started}) ended without a clean shutdown; last heartbeat ${prev.beat}, uptime ${prev.uptimeSeconds}s, event-loop lag ${prev.lagMs}ms. Check Windows logs around that time.`); else console.warn(`Previous API process ${prev.pid} shut down cleanly (${prev.reason}).`); } catch { console.warn('No previous heartbeat file (first start with diagnostics).'); }
  const started = new Date().toISOString(); let last = Date.now(); let lag = 0;
  const write = (clean, reason) => { try { writeFileSync(beatFile, JSON.stringify({ pid: process.pid, started, beat: new Date().toISOString(), uptimeSeconds: Math.round(process.uptime()), lagMs: lag, rssMb: Math.round(process.memoryUsage().rss / 1048576), clean, reason })); } catch { /* diagnostics only */ } };
  const beat = setInterval(() => { const now = Date.now(); lag = Math.max(0, now - last - 10_000); last = now; write(false, null); }, 10_000); beat.unref?.(); write(false, null);
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGBREAK']) process.on(signal, () => { console.warn(`Received ${signal}; shutting down.`); write(true, signal); process.exit(0); });
  process.on('uncaughtException', error => { console.error(`UNCAUGHT EXCEPTION: ${error.stack ?? error}`); write(false, 'uncaughtException'); process.exit(1); });
  process.on('unhandledRejection', reason => { console.error(`UNHANDLED REJECTION: ${reason?.stack ?? reason}`); });
}
// Consistent hourly copies of the database (SQLite VACUUM INTO), the newest 96 kept (about four days; the older daily files are cleaned up as well). Restore: stop the API, copy a file over backend/data/walk.sqlite, start the API.
{
  const dir = resolve('backend', 'runtime', 'backups'); mkdirSync(dir, { recursive: true });
  const backup = () => { try { const name = `walk-${new Date().toISOString().slice(0, 13).replace('T', '-')}.sqlite`; const target = resolve(dir, name); if (!existsSync(target)) database.exec(`VACUUM INTO '${target.replace(/'/g, "''")}'`); const old = readdirSync(dir).filter(n => /^walk-\d{4}-\d{2}-\d{2}(-\d{2})?\.sqlite$/.test(n)).sort().slice(0, -96); for (const n of old) rmSync(resolve(dir, n)); } catch (error) { console.error(`Daily backup failed: ${error.message}`); } };
  backup(); const backupTimer = setInterval(backup, 15 * 60_000); backupTimer.unref?.();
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
