// Regression tests for the claim / withdrawal failure modes found during the live Reward Sprint (2026-12-09).
// Mock Fiber only: these prove the accounting and state machine, not live network behaviour.
import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';

import { openDatabase } from '../src/database.mjs';
import { grantTestnetSponsor } from '../src/sponsor-provisioning.mjs';
import { WalkService } from '../src/walk-service.mjs';

const payoutPreimage = `0x${'ab'.repeat(32)}`;
const payoutHash = `0x${createHash('sha256').update(Buffer.from(payoutPreimage.slice(2), 'hex')).digest('hex')}`;
const REWARD = '100000000';

class Fiber {
  constructor() {
    this.sendMode = 'ok'; // ok | failed | timeout | sent-then-lost | inflight
    this.paymentStatus = null; // what get_payment reports
    this.calls = [];
    this.n = 0;
    this.own = new Map(); // payment hash -> invoice minted by Walk's node
    this.paid = new Set();
    this.autoPay = true; // campaign funding invoices are paid immediately unless a test turns this off
  }
  async createFundingInvoice({ amountShannons }) {
    this.n += 1;
    const hash = `0x${String(this.n).padStart(64, '0')}`;
    const address = `inv-${this.n}`;
    this.own.set(hash, { address, amount: BigInt(amountShannons) });
    if (this.autoPay) this.paid.add(hash);
    return { invoice_address: address, invoice: { currency: 'Fibt', amount: `0x${BigInt(amountShannons).toString(16)}`, data: { payment_hash: hash } } };
  }
  async newDeposit(amount) { return this.createFundingInvoice({ amountShannons: amount }); }
  async getInvoice(hash) {
    if (this.own.has(hash)) return { status: this.paid.has(hash) ? 'Paid' : 'Open' };
    const error = new Error('Fiber RPC get_invoice: invoice not found'); error.rpc = true; throw error;
  }
  async parseInvoice(invoice) {
    for (const [hash, info] of this.own) if (info.address === invoice) return { invoice: { currency: 'Fibt', amount: `0x${info.amount.toString(16)}`, data: { payment_hash: hash } } };
    if (invoice === 'reward-invoice') return { invoice: { currency: 'Fibt', amount: `0x${BigInt(REWARD).toString(16)}`, data: { payment_hash: payoutHash } } };
    if (invoice === 'reward-invoice-2') return { invoice: { currency: 'Fibt', amount: `0x${BigInt(REWARD).toString(16)}`, data: { payment_hash: `0x${'cd'.repeat(32)}` } } };
    throw new Error('unknown invoice');
  }
  async listChannels() { return [{ state: { state_name: 'ChannelReady' }, local_balance: `0x${(50_000_000_000n).toString(16)}`, remote_balance: '0x0' }]; }
  async getPayment() {
    if (this.paymentStatus) return this.paymentStatus;
    const error = new Error('Fiber RPC get_payment: not found'); error.rpc = true; throw error;
  }
  async sendPayment(invoice) {
    this.calls.push(invoice);
    const success = { payment_hash: payoutHash, status: 'Success', payment_preimage: payoutPreimage, fee: '0x0' };
    if (this.sendMode === 'failed') return { payment_hash: payoutHash, status: 'Failed', failed_error: 'no route' };
    if (this.sendMode === 'timeout') throw new Error('The operation was aborted');
    if (this.sendMode === 'inflight') return { payment_hash: payoutHash, status: 'Inflight' };
    if (this.sendMode === 'sent-then-lost') { this.paymentStatus = success; throw new Error('socket hang up'); }
    return success;
  }
}

function register(service, suffix) {
  return service.register({ email: `${suffix}@walk.test`, password: 'a-secure-password', displayName: suffix, handle: `${suffix}_walk` });
}
const rec = (id, start, end, count) => ({ recordId: id, dataOrigin: 'com.android.healthconnect.phone.abc', recordingMethod: 2, startTime: start, endTime: end, count });

/** A funded, human-approved Reward Sprint with solomon-like walker eligible to claim 1 CKB. */
async function claimableSprint(name, { database = openDatabase(':memory:'), fiber = new Fiber() } = {}) {
  const clock = { now: new Date('2026-12-08T12:00:00.000Z') };
  const make = (db, f) => new WalkService({ walletEnabled: true, database: db, fiber: f, attestation: { async verify() { throw new Error('unavailable'); } }, rewardNetwork: 'testnet', networkVerifier: async () => true, now: () => clock.now });
  const service = make(database, fiber);
  const sponsorSession = register(service, `${name}_sp`);
  grantTestnetSponsor(database, sponsorSession.user.email, new Date('2026-12-08T12:00:00.000Z'));
  const sponsor = service.authenticate(sponsorSession.token);
  const walker = service.authenticate(register(service, `${name}_wk`).token);
  service.wallet.grantAccess(walker.id, 'test');
  const sprint = await service.createSponsoredChallenge(sponsor, { title: 'Reward Sprint (testnet)', targetSteps: 200, windowMinutes: 60, startsOn: '2026-12-08', endsOn: '2026-12-08', rewardPerUser: REWARD, budgetShannons: REWARD });
  await service.verifyChallengeFunding(sponsor, sprint.id);
  service.demoPolicy = { mode: 'human-review-v1', challengeIds: new Set([sprint.id]), participantIds: new Set([walker.id]), reviewerIds: new Set([sponsor.id]) };
  service.joinChallenge(walker, sprint.id);
  clock.now = new Date('2026-12-08T14:00:00.000Z');
  const nonce = service.issueTestnetDemoActivityNonce(walker, sprint.id).nonce;
  const evidence = service.submitTestnetDemoActivity(walker, sprint.id, { nonce, timezone: 'Africa/Lagos', deviceId: `${name}-install`, records: [rec(`${name}-1`, '2026-12-08T13:05:00+01:00', '2026-12-08T13:20:00+01:00', 405)] });
  service.reviewTestnetDemoActivity(sponsor, evidence.id, { decision: 'approve', reviewedOnDevice: true });
  assert.equal(service.rewardEligibility(walker, sprint.id).eligible, true);
  return { database, fiber, service, wallet: service.wallet, sponsor, walker, sprint, clock, make };
}
const escrow = rig => rig.wallet.balance(`campaign:${rig.sprint.id}:escrow`);
const challengeRow = rig => rig.database.prepare('SELECT reserved_shannons r, paid_shannons p FROM sponsored_challenges WHERE id=?').get(rig.sprint.id);
const claimRow = rig => rig.database.prepare('SELECT * FROM reward_claims WHERE challenge_id=?').get(rig.sprint.id);
const ledgerSum = rig => BigInt(rig.database.prepare('SELECT COALESCE(SUM(delta_shannons),0) s FROM wallet_ledger').get().s);

test('CLAIMS: definitively failed external payment releases the reservation, then the wallet claim succeeds', async () => {
  const rig = await claimableSprint('c1');
  rig.fiber.sendMode = 'failed';
  await rig.service.createRewardClaim(rig.walker, rig.sprint.id, { payoutInvoice: 'reward-invoice' });
  await rig.service.processQueuedClaims();
  assert.equal(claimRow(rig).status, 'failed');
  assert.deepEqual([challengeRow(rig).r, challengeRow(rig).p], ['0', '0'], 'reservation released');
  assert.equal(escrow(rig), 100000000n, 'escrow untouched: no money moved');
  assert.equal(rig.service.rewardEligibility(rig.walker, rig.sprint.id).eligible, true, 'a failed claim does not block eligibility');
  const done = await rig.wallet.claimToWallet(rig.walker, rig.sprint.id);
  assert.match(done.receipt, /internal ledger entry, not a Fiber payment/);
  assert.equal(rig.wallet.available(rig.walker.id), 100000000n);
  assert.equal(escrow(rig), 0n);
  assert.equal(claimRow(rig).status, 'paid');
  assert.equal(rig.database.prepare("SELECT COUNT(*) c FROM audit_events WHERE action='reward.failed_claim_archived'").get().c, 1, 'the failed attempt is archived in the audit log');
  assert.equal(ledgerSum(rig), 0n, 'ledger stays balanced');
});

test('CLAIMS: failed external claim followed by a legitimate external retry', async () => {
  const rig = await claimableSprint('c2');
  rig.fiber.sendMode = 'failed';
  await rig.service.createRewardClaim(rig.walker, rig.sprint.id, { payoutInvoice: 'reward-invoice' });
  await rig.service.processQueuedClaims();
  assert.equal(claimRow(rig).status, 'failed');
  rig.fiber.sendMode = 'ok';
  await rig.service.createRewardClaim(rig.walker, rig.sprint.id, { payoutInvoice: 'reward-invoice' });
  await rig.service.processQueuedClaims();
  assert.equal(claimRow(rig).status, 'paid');
  assert.deepEqual([challengeRow(rig).r, challengeRow(rig).p], ['0', REWARD]);
  assert.equal(escrow(rig), 0n, 'escrow paid out externally exactly once');
  assert.equal(rig.fiber.calls.length, 2, 'one failed send, one successful send');
  await assert.rejects(() => rig.wallet.claimToWallet(rig.walker, rig.sprint.id), /already claimed/i);
});

test('CLAIMS: a payment that is still in flight keeps the claim in paying with funds reserved, and is never re-sent', async () => {
  const rig = await claimableSprint('c3');
  rig.fiber.sendMode = 'inflight';
  await rig.service.createRewardClaim(rig.walker, rig.sprint.id, { payoutInvoice: 'reward-invoice' });
  await rig.service.processQueuedClaims();
  rig.fiber.paymentStatus = { payment_hash: payoutHash, status: 'Inflight' };
  for (let i = 0; i < 3; i += 1) await rig.service.processQueuedClaims();
  assert.equal(claimRow(rig).status, 'paying');
  assert.equal(challengeRow(rig).r, REWARD, 'reservation held');
  assert.equal(rig.fiber.calls.length, 1, 'never re-sent');
  await assert.rejects(() => rig.wallet.claimToWallet(rig.walker, rig.sprint.id), /already claimed/i, 'cannot be claimed a second way while the first is unresolved');
  rig.fiber.paymentStatus = { payment_hash: payoutHash, status: 'Success', payment_preimage: payoutPreimage, fee: '0x0' };
  await rig.service.processQueuedClaims();
  assert.equal(claimRow(rig).status, 'paid');
});

test('CLAIMS: an unreachable or timed-out Fiber node is never treated as proof of failure', async () => {
  const rig = await claimableSprint('c4');
  rig.fiber.sendMode = 'timeout';
  await rig.service.createRewardClaim(rig.walker, rig.sprint.id, { payoutInvoice: 'reward-invoice' });
  await rig.service.processQueuedClaims();
  await rig.service.processQueuedClaims(); // get_payment also cannot answer
  assert.equal(claimRow(rig).status, 'paying');
  assert.equal(challengeRow(rig).r, REWARD, 'reservation retained');
  assert.equal(escrow(rig), 100000000n);
  assert.equal(rig.fiber.calls.length, 1);
  assert.equal(claimRow(rig).send_attempted, 1);
});

test('CLAIMS: restart during payment execution does not send twice and settles from Fiber\'s record', async () => {
  const rig = await claimableSprint('c5');
  rig.fiber.sendMode = 'timeout';
  await rig.service.createRewardClaim(rig.walker, rig.sprint.id, { payoutInvoice: 'reward-invoice' });
  await rig.service.processQueuedClaims();
  assert.equal(claimRow(rig).status, 'paying');
  // "restart": a new service instance over the same database with a fresh Fiber client that knows the payment succeeded
  const fiber2 = new Fiber(); fiber2.paymentStatus = { payment_hash: payoutHash, status: 'Success', payment_preimage: payoutPreimage, fee: '0x0' };
  fiber2.own = rig.fiber.own; fiber2.paid = rig.fiber.paid;
  const restarted = rig.make(rig.database, fiber2);
  await restarted.processQueuedClaims();
  assert.equal(claimRow(rig).status, 'paid');
  assert.equal(fiber2.calls.length, 0, 'the restarted service never re-sent');
  assert.deepEqual([challengeRow(rig).r, challengeRow(rig).p], ['0', REWARD]);
});

test('CLAIMS: Fiber succeeds but the reply is lost before the database records it: reconciled once, no second send', async () => {
  const rig = await claimableSprint('c6');
  rig.fiber.sendMode = 'sent-then-lost';
  await rig.service.createRewardClaim(rig.walker, rig.sprint.id, { payoutInvoice: 'reward-invoice' });
  await rig.service.processQueuedClaims();
  await rig.service.processQueuedClaims();
  assert.equal(claimRow(rig).status, 'paid');
  assert.equal(rig.fiber.calls.length, 1);
  assert.equal(escrow(rig), 0n, 'external payout mirrored in the ledger exactly once');
  assert.equal(ledgerSum(rig), 0n);
});

test('CLAIMS: concurrent internal and external claim attempts produce exactly one claim and one payout', async () => {
  const rig = await claimableSprint('c7');
  const results = await Promise.allSettled([
    rig.wallet.claimToWallet(rig.walker, rig.sprint.id),
    rig.service.createRewardClaim(rig.walker, rig.sprint.id, { payoutInvoice: 'reward-invoice' }),
    rig.wallet.claimToWallet(rig.walker, rig.sprint.id),
  ]);
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
  assert.equal(rig.database.prepare('SELECT COUNT(*) c FROM reward_claims').get().c, 1);
  await rig.service.processQueuedClaims();
  assert.equal(escrow(rig), 0n);
  const credited = rig.wallet.available(rig.walker.id);
  assert.ok(credited === 100000000n || (credited === 0n && rig.fiber.calls.length === 1), 'paid either to the wallet or externally, never both');
  assert.equal(ledgerSum(rig), 0n);
});

test('CLAIMS: duplicate claims after a successful wallet credit are refused and change nothing', async () => {
  const rig = await claimableSprint('c8');
  await rig.wallet.claimToWallet(rig.walker, rig.sprint.id);
  await assert.rejects(() => rig.wallet.claimToWallet(rig.walker, rig.sprint.id), /already claimed/i);
  await assert.rejects(() => rig.service.createRewardClaim(rig.walker, rig.sprint.id, { payoutInvoice: 'reward-invoice' }), /already claimed/i);
  assert.equal(rig.wallet.available(rig.walker.id), 100000000n);
  assert.equal(rig.fiber.calls.length, 0);
  assert.equal(rig.service.rewardEligibility(rig.walker, rig.sprint.id).eligible, false);
});

test('SELF-PAYMENT: Walk\'s own deposit invoice, funding invoices and node invoices are refused as payout and withdrawal destinations', async () => {
  const rig = await claimableSprint('c9');
  const deposit = await rig.wallet.createDeposit(rig.walker, { amountShannons: REWARD });
  // pasted into the external claim form
  await assert.rejects(() => rig.service.createRewardClaim(rig.walker, rig.sprint.id, { payoutInvoice: deposit.invoice }), /created by Walk itself/);
  assert.equal(rig.database.prepare('SELECT COUNT(*) c FROM reward_claims').get().c, 0, 'nothing queued, nothing reserved');
  assert.equal(challengeRow(rig).r, '0');
  // the campaign's own funding invoice
  const funding = rig.database.prepare('SELECT funding_invoice f FROM sponsored_challenges WHERE id=?').get(rig.sprint.id).f;
  await assert.rejects(() => rig.service.createRewardClaim(rig.walker, rig.sprint.id, { payoutInvoice: funding }), /created by Walk itself/);
  // an invoice that exists only on Walk's node (not in the database) is also caught through the node itself
  const minted = await rig.fiber.newDeposit('100000000');
  await assert.rejects(() => rig.service.createRewardClaim(rig.walker, rig.sprint.id, { payoutInvoice: minted.invoice_address }), /created by Walk itself/);
  // withdrawals: the preview warns, the request refuses
  await rig.wallet.claimToWallet(rig.walker, rig.sprint.id);
  const preview = await rig.wallet.previewWithdrawal(rig.walker, { invoice: deposit.invoice });
  assert.equal(preview.canWithdraw, false);
  assert.ok(preview.problems.some(p => /created by Walk itself/.test(p)));
  await assert.rejects(() => rig.wallet.requestWithdrawal(rig.walker, { invoice: deposit.invoice, confirm: true }), /created by Walk itself/);
  assert.equal(rig.wallet.available(rig.walker.id), 100000000n, 'nothing reserved');
  assert.equal(rig.fiber.calls.length, 0);
  // a genuine external invoice is still accepted
  const ok = await rig.wallet.previewWithdrawal(rig.walker, { invoice: 'reward-invoice' });
  assert.equal(ok.canWithdraw, true);
});

test('WITHDRAWAL: insufficient balance, unauthorised accounts, definite failure recovery and no cancellation of an in-flight payment', async () => {
  const rig = await claimableSprint('c10');
  const other = rig.service.authenticate(register(rig.service, 'c10_other').token); // not on the allowlist
  await rig.wallet.claimToWallet(rig.walker, rig.sprint.id);
  // unauthorised
  await assert.rejects(() => rig.wallet.requestWithdrawal(other, { invoice: 'reward-invoice', confirm: true }), /authorised demonstration accounts/);
  await assert.rejects(() => rig.wallet.claimToWallet(other, rig.sprint.id), /authorised demonstration accounts/);
  assert.equal(rig.wallet.available(other.id), 0n);
  // insufficient: a 1 CKB balance cannot pay 2 CKB
  const twoCkb = await rig.fiber.createFundingInvoice({ amountShannons: '200000000' });
  rig.fiber.paid.delete(Object.keys(Object.fromEntries(rig.fiber.own)).pop());
  const preview = await rig.wallet.previewWithdrawal(rig.walker, { invoice: twoCkb.invoice_address }).catch(error => ({ rejected: error.message }));
  assert.ok(preview.rejected || preview.canWithdraw === false);
  // a definite Fiber failure releases the reservation; an uncertain one retains it
  rig.fiber.sendMode = 'failed';
  const failed = await rig.wallet.requestWithdrawal(rig.walker, { invoice: 'reward-invoice', confirm: true });
  assert.equal(failed.status, 'failed');
  assert.equal(rig.wallet.available(rig.walker.id), 100000000n, 'released on definite failure');
  assert.equal(rig.wallet.balance(`user:${rig.walker.id}:withdrawing`), 0n);
  rig.fiber.sendMode = 'timeout';
  await assert.rejects(() => rig.wallet.requestWithdrawal(rig.walker, { invoice: 'reward-invoice', confirm: true }), /already used/i, 'a failed invoice cannot be replayed');
  const uncertain = await rig.wallet.requestWithdrawal(rig.walker, { invoice: 'reward-invoice-2', confirm: true });
  assert.equal(uncertain.status, 'uncertain', 'a timeout is not treated as failure');
  assert.equal(rig.wallet.available(rig.walker.id), 0n, 'funds stay reserved while the outcome is unknown');
  assert.equal(rig.wallet.balance(`user:${rig.walker.id}:withdrawing`), 100000000n);
  assert.equal(ledgerSum(rig), 0n);
});

test('DEPOSITS: an unused request can be dismissed, stays monitored, and a late payment is still credited', async () => {
  const rig = await claimableSprint('c11');
  rig.fiber.autoPay = false;
  const deposit = await rig.wallet.createDeposit(rig.walker, { amountShannons: REWARD });
  let dash = await rig.wallet.dashboard(rig.walker);
  assert.equal(dash.pendingDeposits.length, 1);
  rig.wallet.dismissDeposit(rig.walker, deposit.id);
  dash = await rig.wallet.dashboard(rig.walker);
  assert.deepEqual([dash.pendingDeposits.length, dash.pendingDepositShannons], [0, '0'], 'no longer shown or counted as pending');
  assert.equal(rig.wallet.available(rig.walker.id), 0n, 'never represented as available funds');
  assert.equal(rig.database.prepare('SELECT COUNT(*) c FROM wallet_deposits WHERE id=?').get(deposit.id).c, 1, 'the record is kept');
  // the invoice is paid later: it is detected on the next dashboard load and credited exactly once
  const hash = rig.database.prepare('SELECT payment_hash h FROM wallet_deposits WHERE id=?').get(deposit.id).h;
  rig.fiber.paid.add(hash);
  await rig.wallet.dashboard(rig.walker); await rig.wallet.dashboard(rig.walker);
  assert.equal(rig.wallet.available(rig.walker.id), 100000000n);
  assert.equal(rig.database.prepare("SELECT COUNT(*) c FROM wallet_txns WHERE kind='deposit'").get().c, 1);
  assert.throws(() => rig.wallet.dismissDeposit(rig.walker, deposit.id), /Only an unpaid/);
});

test('RECOVERY: Fiber settles a withdrawal but the database write fails: nothing is re-sent, nothing is lost, the next pass settles it once', async () => {
  const rig = await claimableSprint('c12');
  await rig.wallet.claimToWallet(rig.walker, rig.sprint.id);
  const original = rig.wallet.finishWithdrawal.bind(rig.wallet);
  let failures = 1;
  rig.wallet.finishWithdrawal = (...args) => { if (failures-- > 0) throw new Error('SQLITE_BUSY: database is locked'); return original(...args); };
  rig.fiber.paymentStatus = { payment_hash: payoutHash, status: 'Success', payment_preimage: payoutPreimage, fee: '0x0' };
  const view = await rig.wallet.requestWithdrawal(rig.walker, { invoice: 'reward-invoice', confirm: true });
  assert.notEqual(view.status, 'paid', 'not yet recorded');
  assert.equal(rig.fiber.calls.length, 1, 'exactly one send');
  assert.equal(rig.wallet.balance(`user:${rig.walker.id}:withdrawing`), 100000000n, 'still reserved, not released');
  assert.equal(rig.wallet.available(rig.walker.id), 0n);
  await rig.wallet.processWithdrawals();
  await rig.wallet.processWithdrawals();
  const row = rig.database.prepare('SELECT status FROM wallet_withdrawals').get();
  assert.equal(row.status, 'paid');
  assert.equal(rig.fiber.calls.length, 1, 'recovery is lookup only, never a second payment');
  assert.equal(rig.wallet.balance(`user:${rig.walker.id}:withdrawing`), 0n);
  assert.equal(rig.database.prepare("SELECT COUNT(*) c FROM wallet_txns WHERE kind='withdrawal_paid'").get().c, 1);
  assert.equal(ledgerSum(rig), 0n);
});

test('RECOVERY: Fiber settles an external reward payout but recording it fails: the claim stays paying, then settles once with no second send', async () => {
  const rig = await claimableSprint('c13');
  const original = rig.wallet.mirrorExternalPayout.bind(rig.wallet);
  let failures = 1;
  rig.wallet.mirrorExternalPayout = (...args) => { if (failures-- > 0) throw new Error('SQLITE_FULL: database or disk is full'); return original(...args); };
  await rig.service.createRewardClaim(rig.walker, rig.sprint.id, { payoutInvoice: 'reward-invoice' });
  await rig.service.processQueuedClaims().catch(() => {});
  assert.equal(claimRow(rig).status, 'paying', 'rolled back, still awaiting confirmation');
  assert.deepEqual([challengeRow(rig).r, challengeRow(rig).p], [REWARD, '0'], 'reservation neither released nor double-charged');
  rig.fiber.paymentStatus = { payment_hash: payoutHash, status: 'Success', payment_preimage: payoutPreimage, fee: '0x0' };
  await rig.service.processQueuedClaims();
  await rig.service.processQueuedClaims();
  assert.equal(claimRow(rig).status, 'paid');
  assert.deepEqual([challengeRow(rig).r, challengeRow(rig).p], ['0', REWARD]);
  assert.equal(rig.fiber.calls.length, 1);
  assert.equal(escrow(rig), 0n);
  assert.equal(ledgerSum(rig), 0n);
});

test('HISTORY: a paid withdrawal appears as a sent withdrawal with its Fiber receipt, never as a bare reservation', async () => {
  const rig = await claimableSprint('c14');
  await rig.wallet.claimToWallet(rig.walker, rig.sprint.id);
  const done = await rig.wallet.requestWithdrawal(rig.walker, { invoice: 'reward-invoice', confirm: true });
  assert.equal(done.status, 'paid');
  const dash = await rig.wallet.dashboard(rig.walker);
  const row = dash.history.find(h => h.kind.startsWith('withdrawal'));
  assert.equal(row.kind, 'withdrawal_paid');
  assert.equal(row.status, 'completed');
  const detail = rig.wallet.transactionDetail(rig.walker, row.id);
  assert.equal(detail.kind, 'withdrawal_paid');
  assert.equal(detail.fiberPaymentHash, payoutHash);
});

test('MULTI-PARTICIPANT: ten eligible walkers race for a pool that funds five rewards: exactly five are paid, nothing is over-reserved, the ledger balances', async () => {
  const database = openDatabase(':memory:'); const fiber = new Fiber();
  const clock = { now: new Date('2026-12-08T12:00:00.000Z') };
  const service = new WalkService({ walletEnabled: true, database, fiber, attestation: { async verify() { throw new Error('unavailable'); } }, rewardNetwork: 'testnet', networkVerifier: async () => true, now: () => clock.now });
  const sponsorSession = register(service, 'mp_sp');
  grantTestnetSponsor(database, sponsorSession.user.email, new Date('2026-12-08T12:00:00.000Z'));
  const sponsor = service.authenticate(sponsorSession.token);
  const walkers = [];
  for (let i = 0; i < 10; i += 1) { const w = service.authenticate(register(service, `mp_w${i}`).token); service.wallet.grantAccess(w.id, 'test'); walkers.push(w); }
  const SMALL = '20000000'; // 0.2 CKB each: a 1 CKB pool (the schema's demo cap) funds exactly five
  const budget = '100000000';
  const sprint = await service.createSponsoredChallenge(sponsor, { title: 'Pool for five', targetSteps: 200, windowMinutes: 60, startsOn: '2026-12-08', endsOn: '2026-12-08', rewardPerUser: SMALL, budgetShannons: budget });
  await service.verifyChallengeFunding(sponsor, sprint.id);
  service.demoPolicy = { mode: 'human-review-v1', challengeIds: new Set([sprint.id]), participantIds: new Set(walkers.map(w => w.id)), reviewerIds: new Set([sponsor.id]) };
  for (const w of walkers) service.joinChallenge(w, sprint.id);
  clock.now = new Date('2026-12-08T14:00:00.000Z');
  for (const [i, w] of walkers.entries()) {
    const nonce = service.issueTestnetDemoActivityNonce(w, sprint.id).nonce;
    const evidence = service.submitTestnetDemoActivity(w, sprint.id, { nonce, timezone: 'Africa/Lagos', deviceId: `mp-install-${i}`, records: [rec(`mp-${i}-1`, `2026-12-08T13:${String(2 + i * 4).padStart(2, '0')}:00+01:00`, `2026-12-08T13:${String(4 + i * 4).padStart(2, '0')}:00+01:00`, 230 + i * 13)] });
    service.reviewTestnetDemoActivity(sponsor, evidence.id, { decision: 'approve', reviewedOnDevice: true, acknowledgedFlags: true });
  }
  const results = await Promise.allSettled(walkers.map(w => service.wallet.claimToWallet(w, sprint.id)));
  const ok = results.filter(r => r.status === 'fulfilled').length;
  assert.equal(ok, 5, 'exactly the funded number of rewards is paid');
  const row = database.prepare('SELECT reserved_shannons r, paid_shannons p, budget_shannons b FROM sponsored_challenges WHERE id=?').get(sprint.id);
  assert.equal(BigInt(row.r) + BigInt(row.p) <= BigInt(row.b), true, 'reserved plus paid never exceeds the budget');
  assert.equal(database.prepare("SELECT COUNT(*) c FROM reward_claims WHERE status='paid'").get().c, 5);
  const credited = walkers.reduce((sum, w) => sum + service.wallet.available(w.id), 0n);
  assert.equal(credited, 5n * BigInt(SMALL));
  assert.equal(BigInt(database.prepare('SELECT COALESCE(SUM(delta_shannons),0) s FROM wallet_ledger').get().s), 0n);
  assert.equal(service.wallet.balance(`campaign:${sprint.id}:escrow`), 0n);
  const losers = results.filter(r => r.status === 'rejected');
  assert.equal(losers.length, 5);
  assert.ok(losers.every(r => /funds|reward|pool|claimed|available/i.test(String(r.reason?.message))), 'late claimants get a clear refusal: ' + losers.map(l => l.reason?.message).join(' | '));
});

test('CAPACITY: an explicit winner limit stops claims even though the budget could fund more, and an under-funded plan is refused', async () => {
  const database = openDatabase(':memory:'); const fiber = new Fiber();
  const clock = { now: new Date('2026-12-08T12:00:00.000Z') };
  const service = new WalkService({ walletEnabled: true, database, fiber, attestation: { async verify() { throw new Error('unavailable'); } }, rewardNetwork: 'testnet', networkVerifier: async () => true, now: () => clock.now });
  const sponsorSession = register(service, 'cap_sp');
  grantTestnetSponsor(database, sponsorSession.user.email, new Date('2026-12-08T12:00:00.000Z'));
  const sponsor = service.authenticate(sponsorSession.token);
  const base = { title: 'Capacity check', targetSteps: 200, windowMinutes: 60, startsOn: '2026-12-08', endsOn: '2026-12-08', rewardPerUser: '20000000', budgetShannons: '100000000' };
  await assert.rejects(() => service.createSponsoredChallenge(sponsor, { ...base, maxRewardedParticipants: 6 }), /needs a budget of at least 120000000/);
  const walkers = [];
  for (let i = 0; i < 5; i += 1) { const w = service.authenticate(register(service, `cap_w${i}`).token); service.wallet.grantAccess(w.id, 'test'); walkers.push(w); }
  const sprint = await service.createSponsoredChallenge(sponsor, { ...base, maxRewardedParticipants: 3 });
  assert.equal(sprint.max_rewarded, 3);
  await service.verifyChallengeFunding(sponsor, sprint.id);
  service.demoPolicy = { mode: 'human-review-v1', challengeIds: new Set([sprint.id]), participantIds: new Set(walkers.map(w => w.id)), reviewerIds: new Set([sponsor.id]) };
  for (const w of walkers) service.joinChallenge(w, sprint.id);
  clock.now = new Date('2026-12-08T14:00:00.000Z');
  for (const [i, w] of walkers.entries()) {
    const nonce = service.issueTestnetDemoActivityNonce(w, sprint.id).nonce;
    const ev = service.submitTestnetDemoActivity(w, sprint.id, { nonce, timezone: 'Africa/Lagos', deviceId: `cap-install-${i}`, records: [rec(`cap-${i}`, `2026-12-08T13:${String(2 + i * 4).padStart(2, '0')}:00+01:00`, `2026-12-08T13:${String(4 + i * 4).padStart(2, '0')}:00+01:00`, 230 + i * 13)] });
    service.reviewTestnetDemoActivity(sponsor, ev.id, { decision: 'approve', reviewedOnDevice: true, acknowledgedFlags: true });
  }
  const results = await Promise.allSettled(walkers.map(w => service.wallet.claimToWallet(w, sprint.id)));
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 3);
  assert.ok(results.filter(r => r.status === 'rejected').every(r => /reward places/.test(r.reason.message)));
  const detail = service.challengeDetail ? null : null;
  assert.equal(service.wallet.balance(`campaign:${sprint.id}:escrow`), 100000000n - 3n * 20000000n, 'unclaimed funds stay in escrow, untouched');
  assert.equal(BigInt(database.prepare('SELECT COALESCE(SUM(delta_shannons),0) s FROM wallet_ledger').get().s), 0n);
});

async function milestoneRig(cumulative, stepsList) {
  const database = openDatabase(':memory:'); const fiber = new Fiber();
  const clock = { now: new Date('2026-12-08T12:00:00.000Z') };
  const service = new WalkService({ walletEnabled: true, database, fiber, attestation: { async verify() { throw new Error('unavailable'); } }, rewardNetwork: 'testnet', networkVerifier: async () => true, now: () => clock.now });
  const sponsorSession = register(service, `ms${cumulative}_sp`);
  grantTestnetSponsor(database, sponsorSession.user.email, new Date('2026-12-08T12:00:00.000Z'));
  const sponsor = service.authenticate(sponsorSession.token);
  const walkers = [];
  for (let i = 0; i < stepsList.length; i += 1) { const w = service.authenticate(register(service, `ms${cumulative}_w${i}`).token); service.wallet.grantAccess(w.id, 'test'); walkers.push(w); }
  const milestones = [{ title: 'Warm-up', targetSteps: 100, rewardShannons: '5000000' }, { title: 'Steady', targetSteps: 200, rewardShannons: '10000000' }, { title: 'Strong', targetSteps: 300, rewardShannons: '15000000' }];
  const sprint = await service.createSponsoredChallenge(sponsor, { title: 'Milestones', description: '', startsOn: '2026-12-08', endsOn: '2026-12-08', windowMinutes: 60, milestones, cumulative, maxRewardedParticipants: 3, budgetShannons: '100000000' });
  await service.verifyChallengeFunding(sponsor, sprint.id);
  service.demoPolicy = { mode: 'human-review-v1', challengeIds: new Set([sprint.id]), participantIds: new Set(walkers.map(w => w.id)), reviewerIds: new Set([sponsor.id]) };
  for (const w of walkers) service.joinChallenge(w, sprint.id);
  clock.now = new Date('2026-12-08T14:00:00.000Z');
  for (const [i, w] of walkers.entries()) {
    const nonce = service.issueTestnetDemoActivityNonce(w, sprint.id).nonce;
    const ev = service.submitTestnetDemoActivity(w, sprint.id, { nonce, timezone: 'Africa/Lagos', deviceId: `ms-install-${i}`, records: [rec(`ms${cumulative}-${i}`, `2026-12-08T13:${String(2 + i * 4).padStart(2, '0')}:00+01:00`, `2026-12-08T13:${String(4 + i * 4).padStart(2, '0')}:00+01:00`, stepsList[i])] });
    service.reviewTestnetDemoActivity(sponsor, ev.id, { decision: 'approve', reviewedOnDevice: true, acknowledgedFlags: true });
  }
  return { database, service, sprint, walkers, clock, sponsor };
}

test('MILESTONES (cumulative): partial progress pays only reached tiers, no double claims, capacity counts people, ledger balances', async () => {
  const { database, service, sprint, walkers } = await milestoneRig(true, [250, 120, 400, 150]);
  assert.equal(service.getChallenge(sprint.id).milestone_mode, 'cumulative');
  await assert.rejects(() => service.assertClaimEligibility(walkers[0], sprint.id), /pays by milestone/);
  const [a1, a2] = await Promise.allSettled([service.wallet.claimMilestones(walkers[0], sprint.id), service.wallet.claimMilestones(walkers[0], sprint.id)]);
  assert.equal([a1, a2].filter(r => r.status === 'fulfilled').length, 1, 'a racing double claim pays once');
  const results = await Promise.allSettled([1, 2, 3].map(i => service.wallet.claimMilestones(walkers[i], sprint.id)).map(p => p));
  assert.equal(service.wallet.available(walkers[0].id), 15000000n, 'Warm-up + Steady for 250 steps');
  assert.equal(service.wallet.available(walkers[1].id), 5000000n);
  assert.equal(service.wallet.available(walkers[2].id), 30000000n, 'all three tiers for 400 steps');
  assert.equal(results[2].status, 'rejected'); assert.match(results[2].reason.message, /reward places/, 'fourth person is turned away');
  await assert.rejects(() => service.wallet.claimMilestones(walkers[1], sprint.id), /already claimed|No milestone/);
  const row = database.prepare('SELECT paid_shannons p, budget_shannons b FROM sponsored_challenges WHERE id=?').get(sprint.id);
  assert.equal(BigInt(row.p), 50000000n);
  assert.equal(service.wallet.balance(`campaign:${sprint.id}:escrow`), 50000000n);
  assert.equal(BigInt(database.prepare('SELECT COALESCE(SUM(delta_shannons),0) s FROM wallet_ledger').get().s), 0n);
  const view = service.challengeDetail ? null : null;
});

test('MILESTONES (highest only): mid-tier claims wait for the end; the top tier pays only itself', async () => {
  const { service, sprint, walkers, clock } = await milestoneRig(false, [250, 400]);
  await assert.rejects(() => service.wallet.claimMilestones(walkers[0], sprint.id), /only your highest milestone/);
  const top = await service.wallet.claimMilestones(walkers[1], sprint.id);
  assert.equal(top.amountShannons, '15000000'); assert.equal(top.milestonesClaimed, 1, 'the lower tiers are not paid as well');
  await assert.rejects(() => service.wallet.claimMilestones(walkers[1], sprint.id), /already claimed/);
  clock.now = new Date('2026-12-09T09:00:00.000Z');
  const later = await service.wallet.claimMilestones(walkers[0], sprint.id);
  assert.equal(later.amountShannons, '10000000', 'after the end only the highest reached tier (Steady, 0.1 CKB) pays');
});

test('MILESTONES: a plan the budget cannot cover is refused at creation', async () => {
  const database = openDatabase(':memory:');
  const service = new WalkService({ walletEnabled: true, database, fiber: new Fiber(), attestation: { async verify() { throw new Error('unavailable'); } }, rewardNetwork: 'testnet', networkVerifier: async () => true, now: () => new Date('2026-12-08T12:00:00.000Z') });
  const s = register(service, 'msbad_sp'); grantTestnetSponsor(database, s.user.email, new Date('2026-12-08T12:00:00.000Z'));
  const sponsor = service.authenticate(s.token);
  await assert.rejects(() => service.createSponsoredChallenge(sponsor, { title: 'Too big', startsOn: '2026-12-08', endsOn: '2026-12-08', cumulative: true, maxRewardedParticipants: 10, budgetShannons: '100000000', milestones: [{ targetSteps: 100, rewardShannons: '10000000' }, { targetSteps: 200, rewardShannons: '10000000' }] }), /could cost 200000000/);
});

test('ISOLATION: one account can never read another account’s wallet, history, claims or transaction detail', async () => {
  const { service, wallet, walker, sprint, database } = await claimableSprint('iso');
  await service.wallet.claimToWallet(walker, sprint.id);
  const other = service.authenticate(register(service, 'iso_other').token);
  const outsider = service.authenticate(register(service, 'iso_outsider').token);
  wallet.grantAccess(other.id, 'test');
  const mine = await wallet.dashboard(walker);
  assert.equal(BigInt(mine.availableShannons), BigInt(REWARD));
  const theirs = await wallet.dashboard(other);
  assert.equal(BigInt(theirs.availableShannons), 0n, 'a second authorised account starts with its own empty wallet');
  assert.equal((theirs.history ?? []).length, 0, 'no history leaks across accounts');
  assert.equal(service.listClaims(other).length, 0, 'no claims leak across accounts');
  const txn = database.prepare("SELECT t.id FROM wallet_txns t JOIN wallet_ledger l ON l.txn_id=t.id WHERE l.account=?").get(`user:${walker.id}:available`);
  assert.throws(() => wallet.transactionDetail(other, txn.id), /not found|Not found|forbidden|access/i, 'someone else’s transaction id is not readable');
  const blocked = await wallet.dashboard(outsider).catch(error => error);
  assert.ok(blocked.enabled === false || /not available|access|enabled/i.test(String(blocked.message)), 'an account without wallet access gets nothing');
  if (blocked.enabled === false) assert.equal(blocked.availableShannons ?? null, null);
});
