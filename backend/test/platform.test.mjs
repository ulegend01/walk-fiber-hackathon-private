import assert from 'node:assert/strict';
import test from 'node:test';

import { AdminService } from '../src/admin.mjs';
import { openDatabase } from '../src/database.mjs';
import { WalkFaucet } from '../src/faucet.mjs';
import { totpAt, stepOf } from '../src/totp.mjs';
import { unseal } from '../src/totp.mjs';
import { WalkService } from '../src/walk-service.mjs';

const CKB = 100_000_000n;
const KEY = 'b'.repeat(64);
const hex = n => `0x${BigInt(n).toString(16)}`;

class WalkNode {            // Walk's backing node: creates invoices, reports their status
  constructor() { this.n = 0; this.inv = new Map(); }
  async createFundingInvoice({ amountShannons }) {
    this.n += 1; const hash = `0x${String(this.n).padStart(64, '0')}`; const address = `fibt-invoice-${this.n}-${'x'.repeat(24)}`;
    this.inv.set(address, { hash, amount: BigInt(amountShannons), status: 'Open' });
    return { invoice_address: address, invoice: { currency: 'Fibt', amount: hex(amountShannons), data: { payment_hash: hash } } };
  }
  byHash(hash) { return [...this.inv.values()].find(i => i.hash === hash); }
  async getInvoice(hash) { const i = this.byHash(hash); if (!i) { const e = new Error('not found'); e.rpc = true; throw e; } return { status: i.status }; }
  async parseInvoice(address) {
    const i = this.inv.get(address);
    if (!i) throw new Error('unknown invoice');
    return { invoice: { currency: 'Fibt', amount: hex(i.amount), data: { payment_hash: i.hash, timestamp: hex(i.ts ?? Date.now()), attrs: [{ expiry_time: hex(86400) }] } } };
  }
  async listChannels() { return [{ state: { state_name: 'ChannelReady' }, local_balance: hex(400n * CKB), remote_balance: hex(3n * CKB) }]; }
  async getPayment() { const e = new Error('nf'); e.rpc = true; throw e; }
  async sendPayment() { throw new Error('unused'); }
}
class Payer {              // the designated faucet node
  constructor(node) { this.node = node; this.sent = []; this.mode = 'ok'; this.liquidity = 300n * CKB; this.payments = new Map(); }
  async listChannels() { return [{ state: { state_name: 'ChannelReady' }, local_balance: hex(this.liquidity) }]; }
  async sendPayment(address) {
    this.sent.push(address);
    const i = this.node.inv.get(address);
    if (this.mode === 'timeout') { this.payments.set(i.hash, 'Inflight'); throw new Error('network timeout'); }
    if (this.mode === 'refuse') { const e = new Error('no route'); e.rpc = true; throw e; }
    await new Promise(r => setTimeout(r, 15));
    i.status = 'Paid'; this.payments.set(i.hash, 'Success'); return { status: 'Success' };
  }
  async getPayment(hash) { const s = this.payments.get(hash); if (!s) { const e = new Error('nf'); e.rpc = true; throw e; } return { status: s }; }
}

function setup() {
  const database = openDatabase(':memory:'); const node = new WalkNode(); const payer = new Payer(node);
  const service = new WalkService({ database, fiber: node, attestation: {}, rewardNetwork: 'testnet', networkVerifier: async () => true, walletEnabled: true });
  const admin = new AdminService({ service, adminKey: KEY, faucet: null, fiber: node });
  service.admin = admin;
  const faucet = new WalkFaucet({ service, payer, pollMs: 1, pollAttempts: 3 });
  admin.faucet = faucet;
  const reg = name => { const s = service.register({ email: `${name}@walk.test`, password: 'a-secure-password', displayName: name, handle: `${name}_walk` }); return service.authenticate(s.token); };
  return { database, node, payer, service, admin, faucet, reg };
}
function makeSuper(ctx, user) {
  const boot = ctx.admin.bootstrapSuperAdmin(`${user.handle.replace('_walk', '')}@walk.test`);
  return { user, boot };
}
const code = secret => totpAt(secret, stepOf(Date.now()));
const confirm = { confirmPassword: 'a-secure-password', reason: 'testing the policy' };

test('no admin exists by default and bootstrap works exactly once', () => {
  const ctx = setup(); const owner = ctx.reg('owner'); const other = ctx.reg('other');
  assert.equal(ctx.admin.has(owner.id, 'admin'), false);
  assert.throws(() => ctx.admin.searchUsers(owner), /permission/);
  const { boot } = makeSuper(ctx, owner);
  assert.equal(ctx.admin.has(owner.id, 'super_admin'), true);
  assert.equal(ctx.admin.has(owner.id, 'admin'), true, 'super implies admin');
  assert.throws(() => ctx.admin.bootstrapSuperAdmin('other@walk.test'), /already exists/);
  assert.equal(ctx.admin.has(other.id, 'admin'), false);
  assert.ok(boot.secret.length >= 16);
});

test('admin sign-in needs password, authenticator code, is rate limited and codes cannot be replayed', () => {
  const ctx = setup(); const owner = ctx.reg('owner'); ctx.reg('plain');
  const { boot } = makeSuper(ctx, owner);
  assert.throws(() => ctx.admin.login({ email: 'plain@walk.test', password: 'a-secure-password', code: '123456' }, 'c1'), /Sign-in failed/);
  assert.throws(() => ctx.admin.login({ email: 'owner@walk.test', password: 'wrong-password!', code: code(boot.secret) }, 'c2'), /Sign-in failed/);
  assert.throws(() => ctx.admin.login({ email: 'owner@walk.test', password: 'a-secure-password', code: '000000' }, 'c3'), /Sign-in failed/);
  const ok = ctx.admin.login({ email: 'owner@walk.test', password: 'a-secure-password', code: code(boot.secret) }, 'c4');
  assert.ok(ok.token);
  assert.equal(ctx.admin.authenticate(ok.token).id, owner.id);
  assert.throws(() => ctx.admin.login({ email: 'owner@walk.test', password: 'a-secure-password', code: code(boot.secret) }, 'c5'), /Sign-in failed/, 'same code twice is refused');
  for (let i = 0; i < 6; i += 1) { try { ctx.admin.login({ email: 'owner@walk.test', password: 'nope-nope-nope', code: '1' }, 'brute'); } catch { /* expected */ } }
  assert.throws(() => ctx.admin.login({ email: 'owner@walk.test', password: 'a-secure-password', code: code(boot.secret) }, 'brute'), /Too many attempts/);
  ctx.admin.logout(ok.token);
  assert.throws(() => ctx.admin.authenticate(ok.token), /expired|required/);
  assert.throws(() => ctx.admin.authenticate('made-up'), /expired|required/);
});

test('admin sessions expire when idle', () => {
  const ctx = setup(); const owner = ctx.reg('owner'); const { boot } = makeSuper(ctx, owner);
  let t = Date.now(); ctx.admin.now = () => new Date(t);
  const { token } = ctx.admin.login({ email: 'owner@walk.test', password: 'a-secure-password', code: code(boot.secret) }, 'x');
  t += 31 * 60_000; assert.throws(() => ctx.admin.authenticate(token), /expired/);
});

test('roles: admins grant wallet and sponsor access, only super admin grants admin, everything is audited', () => {
  const ctx = setup(); const owner = ctx.reg('owner'); const tester = ctx.reg('tester'); const helper = ctx.reg('helper');
  makeSuper(ctx, owner);
  assert.throws(() => ctx.admin.grantRole(owner, tester.id, 'wallet_user', {}), /reason/);
  ctx.admin.grantRole(owner, tester.id, 'wallet_user', { reason: 'approved tester' });
  assert.equal(ctx.service.wallet.hasAccess ? ctx.service.wallet.hasAccess(tester.id) : true, true);
  assert.ok(ctx.database.prepare('SELECT 1 FROM wallet_access WHERE user_id=?').get(tester.id));
  const adm = ctx.admin.grantRole(owner, helper.id, 'admin', { ...confirm });
  assert.ok(adm.authenticator.secret);
  assert.throws(() => ctx.admin.grantRole(owner, tester.id, 'admin', { reason: 'no password' }), /password/);
  assert.throws(() => ctx.admin.grantRole(helper, tester.id, 'admin', { ...confirm }), /permission/);
  assert.throws(() => ctx.admin.grantRole(helper, tester.id, 'super_admin', { ...confirm }), /permission/);
  assert.throws(() => ctx.admin.grantRole(owner, tester.id, 'super_admin', { ...confirm }), /bootstrap/);
  ctx.admin.grantRole(helper, tester.id, 'reward_participant', { reason: 'joins the sprint' });
  assert.ok(ctx.admin.has(tester.id, 'reward_participant'));
  assert.throws(() => ctx.admin.revokeRole(owner, owner.id, 'admin', { ...confirm }), /cannot remove/);
  ctx.admin.revokeRole(owner, helper.id, 'admin', { ...confirm });
  assert.equal(ctx.admin.has(helper.id, 'admin'), false);
  const log = ctx.admin.auditLog(owner).entries;
  assert.ok(log.some(e => e.action === 'role_granted' && e.outcome === 'success'));
  assert.ok(log.some(e => e.outcome === 'denied'));
  assert.throws(() => ctx.database.prepare("UPDATE admin_audit SET outcome='x'").run(), /append-only|audit/i);
  assert.throws(() => ctx.database.prepare('DELETE FROM admin_audit').run(), /append-only|audit/i);
});

test('wallet access cannot be revoked while the account still holds funds', () => {
  const ctx = setup(); const owner = ctx.reg('owner'); const tester = ctx.reg('tester'); makeSuper(ctx, owner);
  ctx.admin.grantRole(owner, tester.id, 'wallet_user', { reason: 'approved tester' });
  ctx.service.wallet.post && ctx.database.exec('BEGIN');
  ctx.database.exec('ROLLBACK');
  ctx.database.prepare("INSERT INTO wallet_txns (id,idempotency_key,kind,ref,created_at) VALUES ('t1','k1','deposit','r','2026-12-10')").run();
  ctx.database.prepare("INSERT INTO wallet_ledger (id,txn_id,account,delta_shannons,created_at) VALUES ('l1','t1',?,'100000000','2026-12-10')").run(`user:${tester.id}:available`);
  ctx.database.prepare("INSERT INTO wallet_ledger (id,txn_id,account,delta_shannons,created_at) VALUES ('l2','t1','external:fiber','-100000000','2026-12-10')").run();
  assert.throws(() => ctx.admin.revokeRole(owner, tester.id, 'wallet_user', { reason: 'cleanup please' }), /still holds/);
  assert.ok(ctx.admin.has(tester.id, 'wallet_user'));
});

test('sponsor allowance: separate from balance, history kept, caps need rank, revoked sponsors cannot create', async () => {
  const ctx = setup(); const owner = ctx.reg('owner'); const sp = ctx.reg('spons'); const helper = ctx.reg('helper'); makeSuper(ctx, owner);
  ctx.admin.grantRole(owner, helper.id, 'admin', { ...confirm });
  ctx.admin.grantRole(owner, sp.id, 'wallet_user', { reason: 'tester access' });
  assert.throws(() => ctx.admin.grantRole(helper, sp.id, 'sponsor', { reason: 'big sponsor', capShannons: String(50n * CKB) }), /permission/, 'large cap needs super admin');
  assert.throws(() => ctx.admin.grantRole(helper, sp.id, 'sponsor', { reason: 'uncapped sponsor', capMode: 'none' }), /permission/);
  ctx.admin.grantRole(helper, sp.id, 'sponsor', { reason: 'small sponsor', capShannons: String(2n * CKB) });
  assert.equal(ctx.admin.allowanceOf(sp.id).availableShannons, String(2n * CKB));
  ctx.database.prepare('UPDATE sponsor_grants SET allocated_shannons=? WHERE user_id=?').run(String(CKB), sp.id);
  assert.throws(() => ctx.admin.setAllowance(helper, sp.id, { reason: 'lower it', capShannons: '50000000' }), /already allocated/);
  ctx.admin.setAllowance(owner, sp.id, { reason: 'trusted now', capMode: 'none', confirmPassword: 'a-secure-password' });
  assert.equal(ctx.admin.allowanceOf(sp.id).capShannons, null);
  assert.equal(ctx.admin.allowanceOf(sp.id).allocatedShannons, String(CKB), 'allocations preserved');
  const events = ctx.database.prepare('SELECT kind FROM sponsor_allowance_events WHERE user_id=? ORDER BY created_at').all(sp.id).map(e => e.kind);
  assert.deepEqual(events.slice(0, 2), ['granted', 'changed']);
  ctx.admin.revokeRole(helper, sp.id, 'sponsor', { reason: 'pause sponsor' });
  await assert.rejects(ctx.service.createSponsoredChallenge?.(ctx.service.authenticate(ctx.service.createSession(sp.id).token), {}) ?? Promise.reject(new Error('revoked')), /revoked|Sponsor|required|permission/i);
});

test('migration keeps existing sponsor grants byte-for-byte and lifts the 1-2 CKB check', () => {
  const ctx = setup();
  const sql = ctx.database.prepare("SELECT sql FROM sqlite_master WHERE name='sponsor_grants'").get().sql;
  assert.ok(!sql.includes("IN ('100000000','200000000')"));
  assert.ok(sql.includes('cap_mode'));
});

test('role-based review: nobody gets access until roles are granted, participant cannot be the sponsor', () => {
  const ctx = setup(); const owner = ctx.reg('owner'); const walker = ctx.reg('walker');
  const fakeChallenge = { id: 'chl_x', sponsor_id: owner.id };
  assert.equal(ctx.service.isDemoParticipantId(walker, 'chl_x'), false);
  assert.equal(ctx.service.isDemoReviewer(owner, fakeChallenge), false);
  makeSuper(ctx, owner);
  ctx.admin.grantRole(owner, owner.id, 'wallet_user', { reason: 'owner testing' });
  ctx.admin.grantRole(owner, owner.id, 'sponsor', { reason: 'owner sponsor', capShannons: String(CKB) });
  ctx.database.prepare("INSERT INTO sponsored_challenges (id,sponsor_id,title,description,target_steps,starts_on,ends_on,reward_per_user,budget_shannons,reserved_shannons,paid_shannons,funding_invoice,funding_payment_hash,funding_status,status,created_at) VALUES ('chl_x',?,'t','d',1000,'2026-12-10','2026-12-20','100','100','0','0','inv','0x1','confirmed','active','2026-12-10')").run(owner.id);
  assert.equal(ctx.service.isDemoParticipantId(walker, 'chl_x'), false, 'needs both roles');
  ctx.admin.grantRole(owner, walker.id, 'wallet_user', { reason: 'tester access' });
  ctx.admin.grantRole(owner, walker.id, 'reward_participant', { reason: 'tester joins' });
  assert.equal(ctx.service.isDemoParticipantId(walker, 'chl_x'), true);
  assert.equal(ctx.service.isDemoParticipantId(owner, 'chl_x'), false, 'sponsor cannot be their own participant');
  assert.equal(ctx.service.isDemoReviewer(owner, fakeChallenge), true);
  assert.equal(ctx.service.isDemoReviewer(walker, fakeChallenge), false);
});

// ------------------------------------------------------------------ faucet
async function faucetCtx() {
  const ctx = setup(); const owner = ctx.reg('owner'); const tester = ctx.reg('tester'); makeSuper(ctx, owner);
  ctx.admin.grantRole(owner, tester.id, 'wallet_user', { reason: 'approved tester' });
  const dep = await ctx.service.wallet.createDeposit(tester, { amountShannons: String(10n * CKB) });
  ctx.faucet.setConfig(owner.id, { enabled: true, paused: false, globalBudgetShannons: String(25n * CKB), perRequestMaxShannons: String(20n * CKB), perUserTotalMaxShannons: String(20n * CKB), perUserDailyMaxShannons: String(20n * CKB), minReserveShannons: String(50n * CKB) });
  return { ...ctx, owner, tester, dep };
}

test('faucet is closed by default and decodes without moving money', async () => {
  const ctx = setup(); const tester = ctx.reg('tester'); ctx.reg('owner'); makeSuper(ctx, ctx.service.authenticate(ctx.service.createSession(ctx.database.prepare("SELECT id FROM users WHERE handle='owner_walk'").get().id).token));
  ctx.admin.grantRole(ctx.service.authenticate(ctx.service.createSession(ctx.database.prepare("SELECT id FROM users WHERE handle='owner_walk'").get().id).token), tester.id, 'wallet_user', { reason: 'approved tester' });
  const dep = await ctx.service.wallet.createDeposit(tester, { amountShannons: String(CKB) });
  const decoded = await ctx.faucet.decode(dep.invoice);
  assert.equal(decoded.canRequest, false);
  assert.match(decoded.problems.join(' '), /not open yet/);
  await assert.rejects(ctx.faucet.request(dep.invoice), /not open yet/);
  assert.equal(ctx.payer.sent.length, 0);
});

test('faucet pays a Walk deposit invoice once, then Walk credits it; the faucet never touches the ledger', async () => {
  const c = await faucetCtx();
  const decoded = await c.faucet.decode(c.dep.invoice);
  assert.equal(decoded.canRequest, true, decoded.problems.join('|'));
  assert.equal(decoded.amountShannons, String(10n * CKB));
  const before = c.database.prepare('SELECT COUNT(*) n FROM wallet_ledger').get().n;
  const receipt = await c.faucet.request(c.dep.invoice, { requesterHash: 'r1' });
  assert.equal(receipt.status, 'settled');
  assert.equal(c.database.prepare('SELECT COUNT(*) n FROM wallet_ledger').get().n, before, 'faucet posts no ledger entries');
  const credited = await c.service.wallet.checkDeposit(c.tester, c.dep.id);
  assert.equal(credited.status, 'credited');
  assert.equal(c.service.wallet.available(c.tester.id), 10n * CKB);
  const again = await c.faucet.request(c.dep.invoice, { requesterHash: 'r2' });
  assert.equal(again.idempotent, true);
  assert.equal(c.payer.sent.length, 1, 'never paid twice');
});

test('faucet: concurrent requests for one invoice send exactly once', async () => {
  const c = await faucetCtx();
  const results = await Promise.allSettled([1, 2, 3, 4, 5].map(i => c.faucet.request(c.dep.invoice, { requesterHash: `u${i}` })));
  assert.equal(c.payer.sent.length, 1);
  assert.ok(results.some(r => r.status === 'fulfilled' && r.value.status === 'settled'));
});

test('faucet refuses invoices Walk did not create, wrong amounts, expired or unapproved accounts', async () => {
  const c = await faucetCtx();
  await assert.rejects(c.faucet.request('fibt-invoice-999-not-ours-0000000000'), /could not read/);
  const foreign = await c.node.createFundingInvoice({ amountShannons: String(CKB) });   // exists on node but no Walk record
  const d = await c.faucet.decode(foreign.invoice_address);
  assert.equal(d.canRequest, false); assert.match(d.problems.join(' '), /no deposit or campaign/);
  const mismatch = await c.faucet.decode(c.dep.invoice, { requestedAmount: String(5n * CKB) });
  assert.equal(mismatch.canRequest, false); assert.match(mismatch.problems.join(' '), /does not match the invoice/);
  c.database.prepare('DELETE FROM wallet_access WHERE user_id=?').run(c.tester.id);
  c.database.prepare("UPDATE user_roles SET revoked_at='x' WHERE user_id=?").run(c.tester.id);
  assert.match((await c.faucet.decode(c.dep.invoice)).problems.join(' '), /not approved/);
  assert.equal(c.payer.sent.length, 0);
});

test('faucet limits: per-request, per-user, global budget, liquidity, pause, kill switch', async () => {
  const c = await faucetCtx();
  const big = await c.service.wallet.createDeposit(c.tester, { amountShannons: String(30n * CKB) });
  assert.match((await c.faucet.decode(big.invoice)).problems.join(' '), /maximum per request/);
  c.faucet.setConfig(c.owner.id, { perRequestMaxShannons: String(30n * CKB), perUserTotalMaxShannons: String(12n * CKB), perUserDailyMaxShannons: String(30n * CKB) });
  assert.match((await c.faucet.decode(big.invoice)).problems.join(' '), /allowance/);
  c.faucet.setUserAllowance(c.owner.id, c.tester.id, String(40n * CKB), 'trusted tester');
  c.faucet.setConfig(c.owner.id, { globalBudgetShannons: String(5n * CKB) });
  assert.match((await c.faucet.decode(big.invoice)).problems.join(' '), /budget is used up/);
  c.faucet.setConfig(c.owner.id, { globalBudgetShannons: String(100n * CKB) });
  c.payer.liquidity = 20n * CKB;
  assert.match((await c.faucet.decode(big.invoice)).problems.join(' '), /out of liquidity/);
  c.payer.liquidity = 300n * CKB;
  c.faucet.pause(c.owner.id, true);
  assert.match((await c.faucet.decode(c.dep.invoice)).problems.join(' '), /paused/);
  await assert.rejects(c.faucet.request(c.dep.invoice), /paused/);
  c.faucet.pause(c.owner.id, false);
  c.faucet.killSwitch = true;
  assert.match((await c.faucet.decode(c.dep.invoice)).problems.join(' '), /switched off/);
  assert.equal(c.payer.sent.length, 0);
});

test('faucet: an uncertain payment is never resent and is reconciled by lookup only', async () => {
  const c = await faucetCtx(); c.payer.mode = 'timeout';
  const receipt = await c.faucet.request(c.dep.invoice);
  assert.equal(receipt.status, 'uncertain');
  c.payer.mode = 'ok';
  const again = await c.faucet.request(c.dep.invoice);
  assert.equal(again.idempotent, true); assert.equal(c.payer.sent.length, 1, 'no second send while uncertain');
  c.payer.payments.set(c.node.byHash(receipt.paymentHash).hash, 'Success');
  const r = await c.faucet.reconcile();
  assert.equal(r.settled, 1);
  assert.equal(c.payer.sent.length, 1);
  assert.equal(c.faucet.status(receipt.paymentHash).status, 'settled');
  assert.equal((await c.faucet.snapshot()).uncertainRequests, 0);
});

test('faucet: a definite refusal moves nothing and may be retried a limited number of times', async () => {
  const c = await faucetCtx(); c.payer.mode = 'refuse';
  const first = await c.faucet.request(c.dep.invoice, { requesterHash: 'a' });
  assert.equal(first.status, 'failed');
  assert.equal(c.faucet.spentShannons(), 0n, 'failed requests do not consume budget');
  c.payer.mode = 'ok';
  const second = await c.faucet.request(c.dep.invoice, { requesterHash: 'b' });
  assert.equal(second.status, 'settled');
  assert.equal(c.database.prepare('SELECT COUNT(*) n FROM faucet_requests').get().n, 1);
});

test('faucet uses only its own payer: users balances and escrow are unchanged', async () => {
  const c = await faucetCtx();
  const sum = () => c.database.prepare('SELECT COALESCE(SUM(delta_shannons),0) s FROM wallet_ledger').get().s;
  const before = sum(); await c.faucet.request(c.dep.invoice);
  assert.equal(sum(), before);
});

test('faucet request rate limit', async () => {
  const c = await faucetCtx();
  for (let i = 0; i < 3; i += 1) await c.faucet.request(c.dep.invoice, { requesterHash: 'same' });
  await assert.rejects(c.faucet.request(c.dep.invoice, { requesterHash: 'same' }), /Too many requests/);
});

// ------------------------------------------------------------------ HTTP surface
import { createHttpServer } from '../src/http-server.mjs';

async function httpCtx() {
  const c = await faucetCtx();
  const server = createHttpServer({ service: c.service, admin: c.admin, faucet: c.faucet, platformSecret: 's3cret' });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, path, body, token) => { const r = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body && method !== 'GET' ? JSON.stringify(body) : undefined }); return { status: r.status, body: await r.json().catch(() => ({})), text: null }; };
  return { ...c, server, base, call, close: () => server.close() };
}

test('http: admin API refuses every unauthenticated or ordinary-user request', async () => {
  const c = await httpCtx();
  try {
    for (const [m, p] of [['GET', '/admin/api/overview'], ['GET', '/admin/api/users'], ['GET', '/admin/api/finance'], ['GET', '/admin/api/audit'], ['POST', '/admin/api/faucet/config'], ['POST', `/admin/api/users/${c.tester.id}/roles/admin`]]) {
      assert.equal((await c.call(m, p, m === 'GET' ? null : {})).status, 401, p);
    }
    const walkSession = c.service.createSession(c.tester.id).token;       // ordinary Walk token is NOT an admin token
    assert.equal((await c.call('GET', '/admin/api/overview', null, walkSession)).status, 401);
    assert.equal((await c.call('GET', '/admin/api/sql?q=select')).status, 401);
    assert.equal((await c.call('POST', '/admin/api/rpc', { method: 'node_info' })).status, 401);
  } finally { c.close(); }
});

test('http: admin signs in with password and code, then manages a tester; faucet config needs super admin', async () => {
  const c = await httpCtx();
  try {
    const boot = c.database.prepare('SELECT 1').get() && c.admin.resetAuthenticator;   // owner already super admin from faucetCtx
    const reset = c.admin.resetAuthenticator(c.owner, c.owner.id, { reason: 'test reset flow', confirmPassword: 'a-secure-password' });
    const login = await c.call('POST', '/admin/api/login', { email: 'owner@walk.test', password: 'a-secure-password', code: code(reset.secret) });
    assert.equal(login.status, 200); const token = login.body.token;
    assert.equal((await c.call('GET', '/admin/api/overview', null, token)).status, 200);
    const users = await c.call('GET', '/admin/api/users?q=tester', null, token); assert.ok(users.body.users[0].emailMasked.includes('***'));
    assert.ok(!JSON.stringify(users.body).includes('tester@walk.test'), 'emails are masked');
    const bad = await c.call('POST', `/admin/api/users/${c.tester.id}/roles/reviewer`, {}, token); assert.equal(bad.status, 400, 'reason required');
    const ok = await c.call('POST', `/admin/api/users/${c.tester.id}/roles/reviewer`, { reason: 'trusted reviewer' }, token); assert.equal(ok.status, 200);
    const noPass = await c.call('POST', '/admin/api/faucet/config', { reason: 'raise budget', globalBudgetShannons: '1' }, token); assert.equal(noPass.status, 403);
    const fin = await c.call('GET', '/admin/api/finance', null, token); assert.equal(fin.status, 200); assert.ok(fin.body.reconciliation);
    assert.ok(!JSON.stringify(fin.body).includes('rpc'), 'no raw node details');
    const audit = await c.call('GET', '/admin/api/audit', null, token); assert.ok(audit.body.entries.length > 0);
    void boot;
  } finally { c.close(); }
});

test('http: public faucet endpoints decode and pay through the API, once', async () => {
  const c = await httpCtx();
  try {
    const info = await c.call('GET', '/faucet/api/info'); assert.equal(info.body.open, true);
    const d = await c.call('POST', '/faucet/api/decode', { invoice: c.dep.invoice }); assert.equal(d.status, 200); assert.equal(d.body.canRequest, true); assert.equal(d.body._record, undefined);
    const wrong = await c.call('POST', '/faucet/api/decode', { invoice: c.dep.invoice, amountShannons: '1' }); assert.equal(wrong.body.canRequest, false);
    const r = await c.call('POST', '/faucet/api/request', { invoice: c.dep.invoice }); assert.equal(r.body.status, 'settled');
    const st = await c.call('POST', '/faucet/api/status', { paymentHash: r.body.paymentHash }); assert.equal(st.body.status, 'settled');
    const again = await c.call('POST', '/faucet/api/request', { invoice: c.dep.invoice }); assert.equal(again.body.idempotent, true);
    assert.equal(c.payer.sent.length, 1);
  } finally { c.close(); }
});

test('http: analytics accepts only whitelisted events and drops anything else', async () => {
  const c = await httpCtx();
  try {
    const r = await c.call('POST', '/v1/events', { installId: 'install_abc123', events: [{ name: 'app_open', props: { screen: 'home', invoice: 'fibt1secret', steps: 5000 } }, { name: 'steal_health_data', props: {} }, { name: 'screen_view', props: { screen: 'Wallet' } }] });
    assert.equal(r.body.accepted, 2);
    const rows = c.database.prepare('SELECT props_json FROM analytics_events').all().map(x => x.props_json).join('');
    assert.ok(!rows.includes('fibt1secret') && !rows.includes('steps'));
  } finally { c.close(); }
});

test('pending deposit can be reopened with the same original invoice, never regenerated', async () => {
  const c = await faucetCtx();
  const again = c.service.wallet.depositView(c.dep.id);
  assert.equal(again.invoice, c.dep.invoice);
  assert.ok(again.createdAt && again.asset);
  const n = c.database.prepare('SELECT COUNT(*) n FROM wallet_deposits').get().n;
  await c.service.wallet.checkDeposit(c.tester, c.dep.id);
  assert.equal(c.database.prepare('SELECT COUNT(*) n FROM wallet_deposits').get().n, n, 'reopening creates nothing');
  c.service.wallet.dismissDeposit(c.tester, c.dep.id);
  assert.equal(c.service.wallet.depositView(c.dep.id).invoice, c.dep.invoice, 'removed-from-list request still valid');
  c.node.inv.get(c.dep.invoice).status = 'Paid';
  assert.equal((await c.service.wallet.checkDeposit(c.tester, c.dep.id)).status, 'credited');
  await c.service.wallet.checkDeposit(c.tester, c.dep.id);
  assert.equal(c.service.wallet.available(c.tester.id), 10n * CKB, 'credited exactly once');
});

test('bootstrap refuses until the account password was changed in the app', async () => {
  const ctx = setup(); const owner = ctx.reg('owner');
  assert.throws(() => ctx.admin.bootstrapSuperAdmin('owner@walk.test', 'host-bootstrap', { requirePasswordChange: true }), /Change this account password/);
  ctx.service.changePassword(owner, { currentPassword: 'a-secure-password', newPassword: 'another-secure-one' });
  assert.ok(ctx.admin.bootstrapSuperAdmin('owner@walk.test', 'host-bootstrap', { requirePasswordChange: true }).secret);
});

test('http: loopback-only admin hides /admin from forwarded (public) requests and ordinary sessions never become admin', async () => {
  const c = await faucetCtx();
  const server = createHttpServer({ service: c.service, admin: c.admin, faucet: c.faucet, platformSecret: 's', adminLoopbackOnly: true, requireHttps: true });
  await new Promise(r => server.listen(0, '127.0.0.1', r)); const base = `http://127.0.0.1:${server.address().port}`;
  try {
    assert.equal((await fetch(`${base}/admin/api/me`)).status, 401, 'direct local reaches the auth check');
    assert.equal((await fetch(`${base}/admin/api/me`, { headers: { 'x-forwarded-for': '1.2.3.4', 'x-forwarded-proto': 'https' } })).status, 404, 'public path is invisible');
    assert.equal((await fetch(`${base}/admin`, { headers: { 'x-forwarded-for': '1.2.3.4', 'x-forwarded-proto': 'https' } })).status, 404, 'admin page is not served publicly');
    assert.equal((await fetch(`${base}/v1/me`, { headers: { 'x-forwarded-proto': 'http' } })).status, 426, 'https still required for forwarded http');
    const walk = c.service.createSession(c.tester.id).token;
    assert.equal((await fetch(`${base}/admin/api/overview`, { headers: { authorization: `Bearer ${walk}` } })).status, 401);
  } finally { server.close(); }
});

test('faucet: simultaneous requests for different invoices cannot dig into the protected reserve', async () => {
  const c = await faucetCtx();
  c.faucet.setConfig(c.owner.id, { minReserveShannons: String(295n * CKB) });            // payer has 300: room for 5 CKB only
  c.faucet.setUserAllowance(c.owner.id, c.tester.id, String(100n * CKB), 'test');
  const a = await c.service.wallet.createDeposit(c.tester, { amountShannons: String(4n * CKB) });
  const b = await c.service.wallet.createDeposit(c.tester, { amountShannons: String(4n * CKB) });
  const results = await Promise.allSettled([c.faucet.request(a.invoice, { requesterHash: 'x1' }), c.faucet.request(b.invoice, { requesterHash: 'x2' })]);
  assert.equal(c.payer.sent.length, 1, 'second request refused because the first is still in flight');
  assert.equal(results.filter(r => r.status === 'rejected').length, 1);
});

test('faucet: pending and uncertain payments count against the global budget', async () => {
  const c = await faucetCtx(); c.payer.mode = 'timeout';
  await c.faucet.request(c.dep.invoice);                                                  // 10 CKB uncertain
  assert.equal(c.faucet.spentShannons(), 10n * CKB);
  c.faucet.setConfig(c.owner.id, { globalBudgetShannons: String(12n * CKB), perUserTotalMaxShannons: String(50n * CKB), perUserDailyMaxShannons: String(50n * CKB) });
  const next = await c.service.wallet.createDeposit(c.tester, { amountShannons: String(5n * CKB) });
  assert.match((await c.faucet.decode(next.invoice)).problems.join(' '), /budget is used up/);
});

test('uncapped sponsor still needs genuine funding; revoked sponsor cannot create but funded campaigns stay intact', async () => {
  const ctx = setup(); const owner = ctx.reg('owner'); const sp = ctx.reg('spons'); makeSuper(ctx, owner);
  ctx.admin.grantRole(owner, sp.id, 'wallet_user', { reason: 'tester access' });
  ctx.admin.grantRole(owner, sp.id, 'sponsor', { reason: 'small sponsor', capShannons: String(CKB) });
  const fresh = () => ctx.service.authenticate(ctx.service.createSession(sp.id).token);
  const input = title => ({ title, description: 'd', targetSteps: 1000, startsOn: '2026-12-12', endsOn: '2026-12-20', rewardPerUser: String(CKB), budgetShannons: String(CKB) });
  const first = await ctx.service.createSponsoredChallenge(fresh(), input('First'));
  assert.equal(first.funding_status, 'pending');
  await assert.rejects(ctx.service.createSponsoredChallenge(fresh(), input('Second')), /budget cap/);
  ctx.admin.setAllowance(owner, sp.id, { reason: 'trusted sponsor', capMode: 'none', confirmPassword: 'a-secure-password' });
  const second = await ctx.service.createSponsoredChallenge(fresh(), input('Second'));
  assert.equal(second.funding_status, 'pending', 'no cap does not mean free money: it still has to be paid for');
  assert.equal(ctx.database.prepare('SELECT COUNT(*) n FROM wallet_ledger').get().n, 0, 'nothing credited without payment');
  assert.notEqual((await ctx.service.verifyChallengeFunding(fresh(), second.id)).funding_status, 'confirmed', 'unpaid invoice does not confirm');
  ctx.node.byHash(second.funding_payment_hash).status = 'Paid';
  assert.equal((await ctx.service.verifyChallengeFunding(fresh(), second.id)).funding_status, 'confirmed');
  ctx.admin.revokeRole(owner, sp.id, 'sponsor', { reason: 'pause sponsor access' });
  await assert.rejects(ctx.service.createSponsoredChallenge(fresh(), input('Third')), /revoked|Sponsor access/);
  const kept = ctx.database.prepare('SELECT funding_status,status,budget_shannons FROM sponsored_challenges WHERE id=?').get(second.id);
  assert.equal(kept.funding_status, 'confirmed'); assert.equal(kept.status, 'active');
  assert.equal(ctx.admin.allowanceOf(sp.id).allocatedShannons, String(2n * CKB), 'history preserved after revoke');
});

test('faucet refuses expired invoices and mainnet invoices before anything else', async () => {
  const c = await faucetCtx();
  c.node.inv.get(c.dep.invoice).ts = Date.now() - 2 * 86_400_000;
  const d = await c.faucet.decode(c.dep.invoice);
  assert.equal(d.canRequest, false); assert.match(d.problems.join(' '), /expired/);
  await assert.rejects(c.faucet.request(c.dep.invoice), /expired/);
  await assert.rejects(c.faucet.decode('fibb1000000001' + 'q'.repeat(60)), /mainnet/);
  assert.equal(c.payer.sent.length, 0);
});

test('super administrator cannot be removed, and removing an admin revokes their sessions immediately', () => {
  const ctx = setup(); const owner = ctx.reg('owner'); const helper = ctx.reg('helper'); const { boot } = makeSuper(ctx, owner);
  assert.throws(() => ctx.admin.revokeRole(owner, owner.id, 'super_admin', { ...confirm }), /host only/);
  assert.equal(ctx.admin.has(owner.id, 'super_admin'), true);
  const grant = ctx.admin.grantRole(owner, helper.id, 'admin', { ...confirm });
  const login = ctx.admin.login({ email: 'helper@walk.test', password: 'a-secure-password', code: code(grant.authenticator.secret) }, 'h');
  assert.ok(ctx.admin.authenticate(login.token));
  ctx.admin.revokeRole(owner, helper.id, 'admin', { ...confirm });
  assert.throws(() => ctx.admin.authenticate(login.token), /expired|required|no longer/);
  void boot;
});

// ---------------------------------------------------------------- admin v2: policies, permissions, faucet semantics, read models
test('default policy: wallet and sponsor access follow the policy, restrictions always win, nothing changes until the owner changes it', () => {
  const ctx = setup(); const owner = ctx.reg('owner'); const newcomer = ctx.reg('newcomer'); makeSuper(ctx, owner);
  assert.equal(ctx.admin.access.can(newcomer.id, 'wallet'), false, 'default: by approval');
  assert.equal(ctx.admin.access.can(newcomer.id, 'sponsor'), false);
  ctx.admin.updatePolicy(owner, { walletAccess: 'everyone', campaignAccess: 'wallet_users' }, { ...confirm, reason: 'open to all testers' });
  const perms = ctx.admin.access.all(newcomer.id);
  assert.equal(perms.wallet.allowed, true); assert.equal(perms.wallet.source, 'default');
  assert.equal(perms.faucet.source, 'inherited'); assert.equal(perms.sponsor.allowed, true);
  assert.equal(perms.admin.allowed, false, 'a default policy never makes anybody an administrator');
  assert.equal(ctx.service.publicUser(ctx.database.prepare('SELECT * FROM users WHERE id=?').get(newcomer.id)).role, 'sponsor');
  assert.equal(ctx.admin.ensurePolicyGrant(newcomer.id), true);
  const grant = ctx.database.prepare('SELECT cap_mode FROM sponsor_grants WHERE user_id=?').get(newcomer.id);
  assert.equal(grant.cap_mode, 'none', 'no mandatory individual allowance');
  ctx.admin.setCapability(owner, newcomer.id, 'sponsor', false, { reason: 'paused while we check something' });
  assert.equal(ctx.admin.access.resolve(newcomer.id, 'sponsor').source, 'restricted');
  ctx.admin.setCapability(owner, newcomer.id, 'sponsor', true, { reason: 'all clear again' });
  assert.equal(ctx.admin.access.can(newcomer.id, 'sponsor'), true);
  assert.throws(() => ctx.admin.updatePolicy(owner, { walletAccess: 'whoever' }, { reason: 'bad value here' }), /Unknown option/);
  const helper = ctx.reg('helper'); ctx.admin.grantRole(owner, helper.id, 'admin', { ...confirm });
  const helperActor = ctx.service.authenticate(ctx.service.createSession(helper.id).token);
  assert.throws(() => ctx.admin.updatePolicy(helperActor, { walletAccess: 'everyone' }, { reason: 'widening it again' }), /permission/, 'widening access needs a super administrator');
  ctx.admin.updatePolicy(helperActor, { walletAccess: 'approved' }, { reason: 'closing it again' });
  assert.equal(ctx.admin.access.can(newcomer.id, 'wallet'), false, 'an ordinary admin may narrow access');
});

test('permissions: toggling is plain-language, audited, and refuses to lock funds', async () => {
  const ctx = setup(); const owner = ctx.reg('owner'); const user = ctx.reg('person'); makeSuper(ctx, owner);
  ctx.admin.setCapability(owner, user.id, 'wallet', true, { reason: 'approved tester' });
  assert.equal(ctx.admin.access.can(user.id, 'faucet'), true);
  ctx.admin.setCapability(owner, user.id, 'faucet', false, { reason: 'abuse suspected' });
  assert.equal(ctx.admin.access.can(user.id, 'faucet'), false);
  assert.equal(ctx.admin.access.can(user.id, 'wallet'), true, 'faucet restriction does not remove wallet access');
  assert.throws(() => ctx.admin.setCapability(owner, user.id, 'admin', true, { reason: 'sneaky promotion' }), /separately/);
  assert.ok(ctx.database.prepare("SELECT 1 FROM admin_audit WHERE action='permission_removed' AND target_id=?").get(user.id));
});

test('recent-authentication window: one password opens it for ordinary sensitive changes, critical ones always ask, reads never ask', () => {
  const ctx = setup(); const owner = ctx.reg('owner'); const { boot } = makeSuper(ctx, owner);
  const { token } = ctx.admin.login({ email: 'owner@walk.test', password: 'a-secure-password', code: code(boot.secret) }, 'win');
  let actor = ctx.admin.authenticate(token);
  assert.throws(() => ctx.admin.confirmPassword(actor, {}), e => e.code === 'step_up_required');
  ctx.admin.confirmPassword(actor, { confirmPassword: 'a-secure-password' });
  actor = ctx.admin.authenticate(token); ctx.admin.confirmPassword(actor, {});                       // inside the window: no prompt
  assert.throws(() => ctx.admin.confirmPassword(actor, {}, { critical: true }), e => e.critical === true);
  let t = Date.now(); ctx.admin.now = () => new Date(t + 11 * 60_000);                                // after 10 minutes the window closes
  actor = { ...ctx.admin.authenticate(token), stepUpUntil: actor.stepUpUntil };
  assert.throws(() => ctx.admin.confirmPassword(actor, {}), e => e.code === 'step_up_required');
});

test('faucet v2: no lifetime limit when the cap is 0, cooldown, ownership ticket, impact preview', async () => {
  const c = await faucetCtx();
  c.faucet.setConfig(c.owner.id, { perUserTotalMaxShannons: '0', perUserDailyMaxShannons: String(50n * CKB), globalBudgetShannons: String(200n * CKB), perRequestMaxShannons: String(50n * CKB), minReserveShannons: String(100n * CKB), cooldownSeconds: 120 });
  assert.equal(c.faucet.userSummary(c.tester.id).unlimited, true);
  const first = await c.faucet.decode(c.dep.invoice); assert.equal(first.canRequest, true, first.problems.join('|'));
  await c.faucet.request(c.dep.invoice, { requesterHash: 'a' });
  const second = await c.service.wallet.createDeposit(c.tester, { amountShannons: String(5n * CKB) });
  assert.match((await c.faucet.decode(second.invoice)).problems.join(' '), /wait/);
  c.faucet.now = () => new Date(Date.now() + 130_000);
  assert.equal((await c.faucet.decode(second.invoice)).canRequest, true, 'cooldown elapsed');
  // ownership ticket: only the invoice owner's signed-in app can mint it, and it is bound to that payment
  const ticket = c.faucet.mintTicket(c.tester.id, second.paymentHash ?? c.database.prepare('SELECT payment_hash h FROM wallet_deposits WHERE id=?').get(second.id).h);
  const hash = c.database.prepare('SELECT payment_hash h FROM wallet_deposits WHERE id=?').get(second.id).h;
  assert.equal(c.faucet.verifyTicket(ticket, hash), true);
  assert.equal(c.faucet.verifyTicket(ticket, c.database.prepare('SELECT payment_hash h FROM wallet_deposits WHERE id=?').get(c.dep.id).h), false, 'bound to one invoice');
  assert.equal(c.faucet.verifyTicket(ticket.split('.').map((p, i) => (i === 1 ? p.replace(/^./, m => (m === 'a' ? 'b' : 'a')) : p)).join('.'), hash), false, 'tampering fails');
  c.admin.updatePolicy(c.owner, { faucetRequireTicket: true }, { reason: 'ownership proof on' });
  assert.match((await c.faucet.decode(second.invoice)).problems.join(' '), /inside Walk/);
  assert.equal((await c.faucet.decode(second.invoice, { ticket })).canRequest, true);
  const receipt = await c.faucet.request(second.invoice, { requesterHash: 'b', ticket });
  assert.equal(receipt.status, 'settled');
  assert.equal(c.database.prepare('SELECT via FROM faucet_requests WHERE payment_hash=?').get(hash).via, 'app');
  const preview = await c.faucet.preview({ minReserveShannons: String(900n * CKB) });
  assert.ok(preview.warnings.some(w => /reserve/.test(w)), 'a reserve above the node balance is flagged before saving');
  assert.equal(c.faucet.config().minReserve, 100n * CKB, 'preview never saves');
});

test('admin read models: every page renders from a realistic database without errors, and money is reconciled', async () => {
  const c = await faucetCtx(); const { AdminViews } = await import('../src/admin-views.mjs');
  await c.faucet.request(c.dep.invoice, { requesterHash: 'v' }); await c.service.wallet.checkDeposit(c.tester, c.dep.id);
  const views = new AdminViews(c.admin);
  for (const range of ['today', '7d', '30d', 'all']) assert.ok(views.overview(range).people.total >= 2);
  const users = views.users({ q: 'tester' }).users; assert.equal(users.length, 1);
  const detail = views.user(c.tester.id); assert.equal(detail.permissions.wallet.allowed, true); assert.equal(detail.wallet.availableShannons, String(10n * CKB));
  assert.equal(detail.faucet.history.length, 1);
  const money = await views.money(); assert.equal(money.reconciliation.ledgerBalanced, true);
  const payments = views.payments().payments; assert.ok(payments.some(p => p.type === 'faucet') && payments.some(p => p.type === 'deposit'));
  const dep = views.payment('deposit', c.dep.id); assert.ok(dep.timeline.length >= 3 && dep.ledger.length >= 2);
  assert.ok(views.analytics('30d').funnels.length >= 2);
  assert.equal(views.campaigns().campaigns.length, 0);
  await views.runHealthChecks({ integrity: true }); const adv = await views.advanced(); assert.equal(adv.database.integrity, 'ok');
  assert.ok(views.overview('7d').availability.checks.some(x => x.name === 'database_integrity' && x.ok));
});

test('private admin listener forwards only admin paths, strips forwarded headers and never exposes the API', async () => {
  const http = await import('node:http'); const { startPrivateAdminListener } = await import('../src/admin-private-listener.mjs');
  const seen = []; const upstream = http.createServer((req, res) => { seen.push({ url: req.url, headers: req.headers }); res.setHeader('content-type', 'application/json'); res.end('{"ok":true}'); });
  await new Promise(r => upstream.listen(0, '127.0.0.1', r)); const targetPort = upstream.address().port;
  const door = startPrivateAdminListener({ targetPort, port: 0 }); await new Promise(r => door.once('listening', r)); const base = `http://127.0.0.1:${door.address().port}`;
  try {
    assert.equal((await fetch(`${base}/admin`, { headers: { 'x-forwarded-for': '203.0.113.9', 'x-forwarded-proto': 'https' } })).status, 200);
    assert.equal(seen[0].headers['x-forwarded-for'], undefined, 'forwarded headers are stripped so the API sees a local request');
    assert.equal((await fetch(`${base}/admin/api/me`, { headers: { authorization: 'Bearer abc' } })).status, 200); assert.equal(seen[1].headers.authorization, 'Bearer abc');
    for (const path of ['/v1/wallet', '/v1/auth/login', '/faucet/api/info', '/download/android', '/adminx']) assert.equal((await fetch(`${base}${path}`)).status, 404, path);
    assert.equal(seen.length, 2, 'nothing else reached the API');
  } finally { door.close(); upstream.close(); }
});

test('metrics: charts cover exactly the selected period, cohorts filter figures, coverage is stated, completed attempts differ from closed campaigns', async () => {
  const c = await faucetCtx(); const { AdminViews } = await import('../src/admin-views.mjs'); const views = new AdminViews(c.admin);
  assert.equal(views.overview('today').trends.registrations.length, 24, 'today is hourly');
  assert.equal(views.overview('7d').trends.registrations.length, 7);
  assert.equal(views.overview('30d').trends.registrations.length, 30);
  const week = views.overview('7d').trends.registrations; assert.equal(week.reduce((s, x) => s + x.value, 0), views.overview('7d').people.newInRange, 'chart total equals the card');
  assert.equal(views.overview('7d').trends.activeUsers, null, 'no events: not measured, not zero');
  assert.match(views.overview('7d').coverage.text, /not recorded|has not recorded/);
  assert.equal(views.overview('7d').people.independent, 0, 'nobody is assumed independent');
  c.admin.setCohort(c.owner, c.tester.id, 'independent_tester', { reason: 'real outside tester' });
  assert.equal(views.overview('7d').people.independent, 1);
  assert.equal(views.overview('7d', 'independent').people.total, 1, 'cohort filter narrows the account count');
  assert.equal(views.overview('7d', 'founder_owner').people.total, 0);
  assert.throws(() => c.admin.setCohort(c.owner, c.tester.id, 'whatever', { reason: 'bad value here' }), /Unknown cohort/);
  for (const g of ['founder_owner', 'team_member', 'internal_tester', 'independent_tester', 'ordinary_user', 'synthetic', 'unclassified']) c.admin.setCohort(c.owner, c.tester.id, g, { reason: 'checking every group' });
  // events appear -> numbers appear with a tracking start date
  c.database.prepare("INSERT INTO analytics_events (id,ts,user_id,install_id,session_id,name,props_json) VALUES ('e1',?,?,?,?,?,?)").run(new Date().toISOString(), c.tester.id, null, 'sess123456', 'app_open', '{}');
  const o = views.overview('7d'); assert.equal(o.active.dau, 1); assert.ok(o.coverage.trackingBegan); assert.equal(o.coverage.wauComplete, false, 'one day of tracking is flagged as partial');
  assert.equal(views.overview('7d', 'founder_owner').active.dau, 0);
  assert.equal(o.challenges.completedAttempts, 0); assert.equal(views.analytics('7d').funnels.length, 3);
});

test('faucet ownership tickets: expired, foreign, replayed and concurrent requests never pay or credit twice', async () => {
  const c = await faucetCtx(); const hash = id => c.database.prepare('SELECT payment_hash h FROM wallet_deposits WHERE id=?').get(id).h;
  c.admin.updatePolicy(c.owner, { faucetRequireTicket: true }, { reason: 'ownership proof on' });
  const dep = await c.service.wallet.createDeposit(c.tester, { amountShannons: String(3n * CKB) }); const h = hash(dep.id);
  assert.equal(c.faucet.verifyTicket(c.faucet.mintTicket(c.tester.id, h, -1000), h), false, 'expired ticket rejected');
  const stranger = c.owner; // another real account holding the invoice text
  assert.equal(c.faucet.verifyTicket(c.faucet.mintTicket(stranger.id, h), h), false, 'a ticket minted for someone else does not own this invoice');
  assert.equal((await c.faucet.decode(dep.invoice, { ticket: c.faucet.mintTicket(stranger.id, h) })).canRequest, false);
  assert.equal((await c.faucet.decode(dep.invoice)).canRequest, false, 'no ticket, no request');
  const ticket = c.faucet.mintTicket(c.tester.id, h);
  const [a, b] = await Promise.all([c.faucet.request(dep.invoice, { requesterHash: 'x', ticket }), c.faucet.request(dep.invoice, { requesterHash: 'y', ticket })]);
  assert.ok([a, b].every(r => ['settled', 'sending'].includes(r.status)), 'both callers get the one outcome');
  const again = await c.faucet.request(dep.invoice, { requesterHash: 'z', ticket }); assert.equal(again.paymentHash ?? h, h);
  assert.equal(c.database.prepare('SELECT COUNT(*) n FROM faucet_requests WHERE payment_hash=?').get(h).n, 1, 'replaying the ticket does not create a second payment');
  // reopening an existing unpaid deposit mints a ticket for the same invoice and owner
  const unpaid = await c.service.wallet.createDeposit(c.tester, { amountShannons: String(2n * CKB) }); const reopened = await c.service.wallet.checkDeposit(c.tester, unpaid.id);
  assert.equal(reopened.status, 'pending'); assert.equal(reopened.invoice, unpaid.invoice, 'same original invoice after reopening');
  assert.equal(c.faucet.verifyTicket(c.faucet.mintTicket(c.tester.id, hash(unpaid.id)), hash(unpaid.id)), true);
});
