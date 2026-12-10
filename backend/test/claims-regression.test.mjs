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
  assert.deepEqual([challengeRow(rig).r, challengeRow(rig).p], [REWARD, '0'], 'the participant’s reserved entitlement survives a definite payment failure, so they can claim again');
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
  assert.equal(challengeRow(rig).r, REWARD, 'only the place reserved at join; nothing newly reserved by the refused claim');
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

/** A funded campaign with `joiners` walkers who each have approved evidence of `steps[i]` steps. Walkers join in index order. */
async function poolRig({ windowMinutes = 60, steps, joinOrder, rewardPerUser = '20000000', budget = '100000000', maxPeople, milestones, cumulative = true, ended = false }) {
  const database = openDatabase(':memory:'); const fiber = new Fiber();
  const clock = { now: new Date('2026-12-08T12:00:00.000Z') };
  const service = new WalkService({ walletEnabled: true, database, fiber, attestation: { async verify() { throw new Error('unavailable'); } }, rewardNetwork: 'testnet', networkVerifier: async () => true, now: () => clock.now });
  const tag = `pr${Math.random().toString(36).slice(2, 8)}`;
  const sponsorSession = register(service, `${tag}_sp`);
  grantTestnetSponsor(database, sponsorSession.user.email, new Date('2026-12-08T12:00:00.000Z'));
  const sponsor = service.authenticate(sponsorSession.token);
  const walkers = [];
  for (let i = 0; i < steps.length; i += 1) { const w = service.authenticate(register(service, `${tag}_w${i}`).token); service.wallet.grantAccess(w.id, 'test'); walkers.push(w); }
  const input = { title: 'Pool', description: '', targetSteps: 200, startsOn: '2026-12-08', endsOn: '2026-12-08', ...(windowMinutes ? { windowMinutes } : {}), budgetShannons: budget };
  if (milestones) Object.assign(input, { milestones, cumulative, maxRewardedParticipants: maxPeople });
  else Object.assign(input, { rewardPerUser, ...(maxPeople ? { maxRewardedParticipants: maxPeople } : {}) });
  const sprint = await service.createSponsoredChallenge(sponsor, input);
  await service.verifyChallengeFunding(sponsor, sprint.id);
  service.demoPolicy = { mode: 'human-review-v1', challengeIds: new Set([sprint.id]), participantIds: new Set(walkers.map(w => w.id)), reviewerIds: new Set([sponsor.id]) };
  const order = joinOrder ?? walkers.map((_, i) => i);
  const joined = []; const refused = [];
  for (const i of order) { try { service.joinChallenge(walkers[i], sprint.id); joined.push(i); } catch (error) { refused.push({ i, message: error.message }); } }
  clock.now = new Date('2026-12-08T14:00:00.000Z');
  const approve = (i, extra = {}) => {
    const w = walkers[i];
    const nonce = service.issueTestnetDemoActivityNonce(w, sprint.id).nonce;
    const ev = service.submitTestnetDemoActivity(w, sprint.id, { nonce, timezone: 'Africa/Lagos', deviceId: `pool-${tag}-${i}`, records: extra.records ?? [rec(`${tag}-${i}`, `2026-12-08T13:${String(2 + i * 4).padStart(2, '0')}:00+01:00`, `2026-12-08T13:${String(4 + i * 4).padStart(2, '0')}:00+01:00`, steps[i])] });
    service.reviewTestnetDemoActivity(sponsor, ev.id, { decision: 'approve', reviewedOnDevice: true, acknowledgedFlags: true });
  };
  return { database, service, sprint, walkers, sponsor, clock, joined, refused, approve, tag };
}
const place = (rig, i) => rig.database.prepare('SELECT * FROM reward_places WHERE challenge_id=? AND user_id=?').get(rig.sprint.id, rig.walkers[i].id);
const chRow = rig => rig.database.prepare('SELECT reserved_shannons r, paid_shannons p, budget_shannons b FROM sponsored_challenges WHERE id=?').get(rig.sprint.id);

test('FAIRNESS (guaranteed places): the first five to JOIN hold the places; claim speed, approval order and late joiners cannot change who is paid', async () => {
  const rig = await poolRig({ steps: Array(10).fill(250).map((n, i) => n + i * 7), joinOrder: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9] });
  assert.deepEqual(rig.joined, [0, 1, 2, 3, 4], 'places go to the first five joiners');
  assert.equal(rig.refused.length, 5); assert.ok(rig.refused.every(r => /places for this campaign are taken/.test(r.message)));
  assert.equal(chRow(rig).r, (5n * 20000000n).toString(), 'five full entitlements are reserved up front');
  // Evidence approved in REVERSE order of joining, and claims made in reverse order: the outcome must not depend on either.
  for (const i of [4, 3, 2, 1, 0]) rig.approve(i);
  // A late, never-joined walker cannot take anything, even if they claim first.
  await assert.rejects(() => rig.service.wallet.claimToWallet(rig.walkers[7], rig.sprint.id), /participation|reserved|No reward place/i);
  const results = await Promise.allSettled([4, 3, 2, 1, 0].map(i => rig.service.wallet.claimToWallet(rig.walkers[i], rig.sprint.id)));
  assert.ok(results.every(r => r.status === 'fulfilled'), 'every place-holder is paid: ' + results.map(r => r.reason?.message).join('|'));
  for (const i of [0, 1, 2, 3, 4]) assert.equal(rig.service.wallet.available(rig.walkers[i].id), 20000000n, `walker ${i} received exactly their reward`);
  for (const i of [5, 6, 7, 8, 9]) assert.equal(rig.service.wallet.available(rig.walkers[i].id), 0n, `walker ${i} (no place) received nothing`);
  assert.deepEqual([chRow(rig).r, chRow(rig).p], ['0', '100000000']);
  assert.equal(rig.service.wallet.balance(`campaign:${rig.sprint.id}:escrow`), 0n);
  assert.equal(ledgerSum(rig), 0n);
  // Re-joining is idempotent and a place holder cannot claim twice.
  rig.service.joinChallenge(rig.walkers[0], rig.sprint.id);
  assert.equal(rig.database.prepare('SELECT COUNT(*) c FROM reward_places').get().c, 5);
  await assert.rejects(() => rig.service.wallet.claimToWallet(rig.walkers[0], rig.sprint.id), /already claimed/i);
});

test('FAIRNESS: simultaneous joins for the last place give it to exactly one person', async () => {
  const rig = await poolRig({ steps: [250, 260, 270], budget: '40000000', maxPeople: 2, joinOrder: [] });
  rig.service.joinChallenge(rig.walkers[0], rig.sprint.id);
  const outcomes = await Promise.allSettled([1, 2].map(async i => rig.service.joinChallenge(rig.walkers[i], rig.sprint.id)));
  assert.equal(outcomes.filter(o => o.status === 'fulfilled').length, 1, 'one of the two simultaneous joiners gets the last place');
  assert.equal(rig.database.prepare('SELECT COUNT(*) c FROM reward_places').get().c, 2);
  assert.equal(chRow(rig).r, '40000000');
});

test('CAPACITY: an explicit limit below what the budget could fund is the number of guaranteed places; the rest of the budget stays refundable', async () => {
  const rig = await poolRig({ steps: [250, 260, 270, 280, 290], maxPeople: 3 });
  assert.equal(rig.service.getChallenge(rig.sprint.id).max_rewarded, 3);
  assert.deepEqual(rig.joined, [0, 1, 2]); assert.equal(rig.refused.length, 2);
  for (const i of [0, 1, 2]) { rig.approve(i); await rig.service.wallet.claimToWallet(rig.walkers[i], rig.sprint.id); }
  assert.equal(rig.service.wallet.balance(`campaign:${rig.sprint.id}:escrow`), 100000000n - 3n * 20000000n, 'unclaimed funds stay in escrow');
  assert.equal(chRow(rig).r, '0', 'no reservation left once everyone has claimed');
  assert.equal(ledgerSum(rig), 0n);
  await assert.rejects(() => poolRig({ steps: [250], maxPeople: 6 }), /needs a budget of at least 120000000/);
});

test('MILESTONES (cumulative, guaranteed): the full maximum is reserved at join, earlier claims never endanger later tiers, and nobody can consume another person’s entitlement', async () => {
  const milestones = [{ title: 'Warm-up', targetSteps: 100, rewardShannons: '5000000' }, { title: 'Steady', targetSteps: 200, rewardShannons: '10000000' }, { title: 'Strong', targetSteps: 300, rewardShannons: '15000000' }];
  const rig = await poolRig({ steps: [250, 120, 400, 150], milestones, maxPeople: 3, cumulative: true });
  assert.deepEqual(rig.joined, [0, 1, 2]); assert.equal(rig.refused.length, 1, 'the fourth person cannot take a place');
  const row0 = place(rig, 0);
  assert.equal(row0.reserved_shannons, '30000000', 'each person has their maximum possible 0.3 CKB reserved');
  assert.equal(chRow(rig).r, '90000000');
  for (const i of [0, 1, 2]) rig.approve(i);
  const [a1, a2] = await Promise.allSettled([rig.service.wallet.claimMilestones(rig.walkers[0], rig.sprint.id), rig.service.wallet.claimMilestones(rig.walkers[0], rig.sprint.id)]);
  assert.equal([a1, a2].filter(r => r.status === 'fulfilled').length, 1, 'a racing double claim pays once');
  await rig.service.wallet.claimMilestones(rig.walkers[1], rig.sprint.id);
  await rig.service.wallet.claimMilestones(rig.walkers[2], rig.sprint.id);
  assert.equal(rig.service.wallet.available(rig.walkers[0].id), 15000000n, 'Warm-up + Steady for 250 steps');
  assert.equal(rig.service.wallet.available(rig.walkers[1].id), 5000000n);
  assert.equal(rig.service.wallet.available(rig.walkers[2].id), 30000000n, 'all three tiers for 400 steps');
  // Entitlement bookkeeping per participant: reserved, claimed, remaining potential.
  const p0 = place(rig, 0), p1 = place(rig, 1), p2 = place(rig, 2);
  assert.deepEqual([p0.claimed_shannons, p1.claimed_shannons, p2.claimed_shannons], ['15000000', '5000000', '30000000']);
  assert.equal(chRow(rig).r, (90000000n - 50000000n).toString(), 'what is still reserved is exactly the remaining potential (15 + 25 + 0 CKB-hundredths)');
  assert.equal(chRow(rig).p, '50000000');
  await assert.rejects(() => rig.service.wallet.claimMilestones(rig.walkers[1], rig.sprint.id), /already claimed|No milestone/);
  await assert.rejects(() => rig.service.wallet.claimMilestones(rig.walkers[3], rig.sprint.id), /participation|reserved/i);
  assert.equal(ledgerSum(rig), 0n);
  rig.service.wallet.grantAccess(rig.sponsor.id, 'test');
  // Close after the end: unclaimed potential is released, claimed amounts untouched, then the sponsor can reclaim exactly the unused remainder.
  await assert.rejects(() => rig.service.wallet.closeCampaign(rig.sponsor, rig.sprint.id), /can still earn or claim/);
  rig.clock.now = new Date('2026-12-09T09:00:00.000Z');
  await assert.rejects(() => rig.service.wallet.closeCampaign(rig.sponsor, rig.sprint.id), /can claim until/, 'approvals earn 72 hours to claim');
  rig.clock.now = new Date('2026-12-12T09:00:00.000Z');
  const closed = await rig.service.wallet.closeCampaign(rig.sponsor, rig.sprint.id);
  assert.equal(closed.releasedReservationShannons, '40000000');
  assert.equal(chRow(rig).r, '0');
  const refund = await rig.service.wallet.refundUnusedCampaignFunds(rig.sponsor, rig.sprint.id);
  assert.equal(refund.returnedShannons, (100000000n - 50000000n).toString(), 'sponsor gets back budget minus what participants actually earned');
  assert.equal(rig.service.wallet.balance(`campaign:${rig.sprint.id}:escrow`), 0n);
  assert.equal(ledgerSum(rig), 0n);
  await assert.rejects(() => rig.service.wallet.closeCampaign(rig.sponsor, rig.sprint.id), /already closed/);
});

test('MILESTONES (highest only, guaranteed): reserves the top tier, pays one tier, releases the rest, never pays a lower tier and blocks the higher one', async () => {
  const milestones = [{ title: 'Warm-up', targetSteps: 100, rewardShannons: '5000000' }, { title: 'Steady', targetSteps: 200, rewardShannons: '10000000' }, { title: 'Strong', targetSteps: 300, rewardShannons: '15000000' }];
  const rig = await poolRig({ steps: [250, 400], milestones, maxPeople: 2, cumulative: false });
  assert.equal(place(rig, 0).reserved_shannons, '15000000', 'highest-only reserves just the largest single tier');
  for (const i of [0, 1]) rig.approve(i);
  await assert.rejects(() => rig.service.wallet.claimMilestones(rig.walkers[0], rig.sprint.id), /only your highest milestone/, 'a mid tier waits for the end: claiming early cannot forfeit a better tier');
  const top = await rig.service.wallet.claimMilestones(rig.walkers[1], rig.sprint.id);
  assert.deepEqual([top.amountShannons, top.milestonesClaimed], ['15000000', 1]);
  assert.equal(place(rig, 1).released_shannons, '0', 'nothing left to release for the top tier');
  rig.clock.now = new Date('2026-12-09T09:00:00.000Z');
  // the campaign has ended: the mid-tier walker now claims their highest reached tier only
  const mid = await rig.service.wallet.claimMilestones(rig.walkers[0], rig.sprint.id).catch(error => error);
  assert.equal(mid.amountShannons, '10000000');
  assert.equal(place(rig, 0).released_shannons, '5000000', 'the unneeded part of the reserved maximum is released immediately');
  assert.equal(chRow(rig).r, '0'); assert.equal(chRow(rig).p, '25000000');
  assert.equal(ledgerSum(rig), 0n);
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

test('EVIDENCE ACCUMULATION: later evidence adds to earlier approved activity, earlier milestones are not paid twice, and the same records cannot be resubmitted or reused by another account', async () => {
  const milestones = [{ title: 'One', targetSteps: 100, rewardShannons: '5000000' }, { title: 'Two', targetSteps: 200, rewardShannons: '10000000' }, { title: 'Three', targetSteps: 300, rewardShannons: '15000000' }];
  const rig = await poolRig({ steps: [120, 5], milestones, maxPeople: 2, cumulative: true, windowMinutes: null });
  rig.approve(0); // 120 steps approved: milestone One only
  const first = await rig.service.wallet.claimMilestones(rig.walkers[0], rig.sprint.id);
  assert.deepEqual([first.milestonesClaimed, first.amountShannons], [1, '5000000']);
  await assert.rejects(() => rig.service.wallet.claimMilestones(rig.walkers[0], rig.sprint.id), /already claimed|No milestone/, 'nothing new yet');
  // New, different walking later the same day: 120 + 190 = 310 steps in total, with its own record identities.
  rig.approve(0, { records: [rec('acc-new-1', '2026-12-08T13:40:00+01:00', '2026-12-08T13:58:00+01:00', 190)] });
  const second = await rig.service.wallet.claimMilestones(rig.walkers[0], rig.sprint.id);
  assert.deepEqual([second.milestonesClaimed, second.amountShannons], [2, '25000000'], 'Two and Three become payable; One is not paid again');
  assert.equal(rig.service.wallet.available(rig.walkers[0].id), 30000000n);
  assert.equal(place(rig, 0).claimed_shannons, '30000000');
  // The identical earlier records resubmitted by the same account add nothing and never create a second entitlement.
  const before = chRow(rig).p;
  const nonce = rig.service.issueTestnetDemoActivityNonce(rig.walkers[0], rig.sprint.id).nonce;
  const replay = (() => { try { return rig.service.submitTestnetDemoActivity(rig.walkers[0], rig.sprint.id, { nonce, timezone: 'Africa/Lagos', deviceId: 'pool-' + rig.tag + '-0', records: [rec('acc-new-1', '2026-12-08T13:40:00+01:00', '2026-12-08T13:58:00+01:00', 190)] }); } catch (error) { return error; } })();
  assert.equal(replay instanceof Error, true, 'the same record identities by the same account are refused outright: ' + (replay.message ?? 'ACCEPTED'));
  assert.equal(Number(rig.service.activityStepsForChallenge(rig.walkers[0].id, rig.service.getChallenge(rig.sprint.id))), 310, 'accumulated approved steps stay 120 + 190');
  await assert.rejects(() => rig.service.wallet.claimMilestones(rig.walkers[0], rig.sprint.id), /already claimed|No milestone/);
  assert.equal(chRow(rig).p, before, 'replaying evidence creates no extra payout' + (replay instanceof Error ? ' (' + replay.message + ')' : ''));
  // Another account cannot reuse the same activity.
  const w1 = rig.walkers[1];
  const n1 = rig.service.issueTestnetDemoActivityNonce(w1, rig.sprint.id).nonce;
  assert.throws(() => rig.service.submitTestnetDemoActivity(w1, rig.sprint.id, { nonce: n1, timezone: 'Africa/Lagos', deviceId: 'pool-' + rig.tag + '-1', records: [rec('acc-new-1', '2026-12-08T13:40:00+01:00', '2026-12-08T13:58:00+01:00', 190)] }), /another account|already submitted|cannot be used again/i);
  assert.equal(ledgerSum(rig), 0n);
});

test('BUILDER: capacity is derived from the budget when not chosen, for fixed and milestone campaigns, and liability matches the directive example', async () => {
  const mk = async () => {
    const database = openDatabase(':memory:');
    const service = new WalkService({ walletEnabled: true, database, fiber: new Fiber(), attestation: { async verify() { throw new Error('unavailable'); } }, rewardNetwork: 'testnet', networkVerifier: async () => true, now: () => new Date('2026-12-08T12:00:00.000Z') });
    const s = register(service, `bld${Math.random().toString(36).slice(2, 7)}`); grantTestnetSponsor(database, s.user.email, new Date('2026-12-08T12:00:00.000Z'));
    return { service, sponsor: service.authenticate(s.token), database };
  };
  const { service, sponsor } = await mk();
  const fixed = await service.createSponsoredChallenge(sponsor, { title: 'Derived fixed', startsOn: '2026-12-08', endsOn: '2026-12-09', targetSteps: 100, rewardPerUser: '30000000', budgetShannons: '100000000' });
  assert.equal(fixed.max_rewarded, 3, 'floor(1 CKB / 0.3 CKB) guaranteed places');
  assert.equal(fixed.allocation_mode, 'reserved-at-join');
  const second = await mk();
  const ms = [{ targetSteps: 100, rewardShannons: '10000000' }, { targetSteps: 200, rewardShannons: '20000000' }];
  const cum = await second.service.createSponsoredChallenge(second.sponsor, { title: 'Derived ms', startsOn: '2026-12-08', endsOn: '2026-12-09', cumulative: true, milestones: ms, budgetShannons: '100000000' });
  assert.deepEqual([cum.max_rewarded, cum.max_per_participant], [3, '30000000'], 'cumulative: 0.3 CKB each, floor(1 / 0.3) = 3 people');
  const third = await mk();
  const hi = await third.service.createSponsoredChallenge(third.sponsor, { title: 'Derived hi', startsOn: '2026-12-08', endsOn: '2026-12-09', cumulative: false, milestones: ms, budgetShannons: '100000000' });
  assert.deepEqual([hi.max_rewarded, hi.max_per_participant], [5, '20000000'], 'highest-only: 0.2 CKB each, 5 people: switching mode changes the requirement');
  await assert.rejects(() => third.service.createSponsoredChallenge(third.sponsor, { title: 'No fit', startsOn: '2026-12-08', endsOn: '2026-12-09', cumulative: true, milestones: [{ targetSteps: 10, rewardShannons: '200000000' }], budgetShannons: '100000000' }), /does not fund even one|could cost/);
});

test('ALLOWANCE: an unfunded campaign can be cancelled and returns its allowance; stale unfunded ones expire; paid ones are never cancelled', async () => {
  let clock = new Date('2026-12-08T12:00:00.000Z');
  const database = openDatabase(':memory:');
  const fiber = new Fiber(); fiber.autoPay = false;
  const service = new WalkService({ walletEnabled: true, database, fiber, attestation: { async verify() { throw new Error('unavailable'); } }, rewardNetwork: 'testnet', networkVerifier: async () => true, now: () => clock });
  const s = register(service, `alw${Math.random().toString(36).slice(2, 7)}`); grantTestnetSponsor(database, s.user.email, clock);
  const sponsor = service.authenticate(s.token);
  const allocated = () => BigInt(database.prepare('SELECT allocated_shannons a FROM sponsor_grants').get().a);
  const mk = title => service.createSponsoredChallenge(sponsor, { title, startsOn: '2026-12-08', endsOn: '2026-12-15', targetSteps: 100, rewardPerUser: '50000000', budgetShannons: '100000000' });
  const a = await mk('First');
  assert.equal(allocated(), 100000000n);
  await assert.rejects(() => mk('Second'), /cap has been reached/, 'a second 1 CKB campaign fits the 1 CKB default cap only after the first is released');
  const cancelled = await service.cancelUnfundedCampaign(sponsor, a.id);
  assert.equal(cancelled.status, 'cancelled'); assert.equal(allocated(), 0n);
  await assert.rejects(() => service.cancelUnfundedCampaign(sponsor, a.id), /not been funded/, 'cancelling twice cannot release twice');
  assert.equal(allocated(), 0n);
  const b = await mk('Third'); assert.equal(allocated(), 100000000n);
  clock = new Date('2026-12-10T12:00:00.000Z'); // more than a day later: the stale unfunded campaign stops holding allowance
  const c = await mk('Fourth');
  assert.equal(service.getChallenge(b.id).status, 'cancelled'); assert.equal(allocated(), 100000000n);
  fiber.paid.add(c.funding_payment_hash); // the invoice was in fact paid: it must never be cancelled
  await assert.rejects(() => service.cancelUnfundedCampaign(sponsor, c.id), /has been paid/);
  assert.equal(allocated(), 100000000n); assert.equal(service.getChallenge(c.id).status, 'draft');
});

test('DEADLINE FAIRNESS: a sponsor cannot close the campaign or release a reservation while evidence is still waiting for review', async () => {
  const rig = await poolRig({ steps: [120, 5], milestones: [{ targetSteps: 100, rewardShannons: '10000000' }], maxPeople: 2, cumulative: true, windowMinutes: null });
  const w = rig.walkers[0];
  const nonce = rig.service.issueTestnetDemoActivityNonce(w, rig.sprint.id).nonce;
  const ev = rig.service.submitTestnetDemoActivity(w, rig.sprint.id, { nonce, timezone: 'Africa/Lagos', deviceId: 'late-install', records: [rec('late-1', '2026-12-08T13:40:00+01:00', '2026-12-08T13:58:00+01:00', 120)] });
  rig.service.wallet.grantAccess(rig.sponsor.id, 'test');
  rig.clock.now = new Date('2026-12-30T09:00:00.000Z'); // long after the end and the claim deadline
  await assert.rejects(() => rig.service.wallet.closeCampaign(rig.sponsor, rig.sprint.id), /still waiting for your review/);
  assert.equal(rig.database.prepare('SELECT COUNT(*) c FROM reward_places WHERE challenge_id=? AND released_shannons<>?').get(rig.sprint.id, '0').c, 0, 'nothing released');
  rig.service.reviewTestnetDemoActivity(rig.sponsor, ev.id, { decision: 'approve', reviewedOnDevice: true, acknowledgedFlags: true });
  await assert.rejects(() => rig.service.wallet.closeCampaign(rig.sponsor, rig.sprint.id), /can claim until/);
  rig.clock.now = new Date(rig.clock.now.getTime() + 4 * 86400000);
  const closed = await rig.service.wallet.closeCampaign(rig.sponsor, rig.sprint.id);
  assert.equal(closed.closed, true);
});

test('FIXTURES: the isolated test environment seeds every campaign state, keeps the ledger balanced, and refuses the live sponsor path', async () => {
  const { MockFiber } = await import('../test-env/mock-fiber.mjs');
  const { seedFixtures } = await import('../test-env/fixtures.mjs');
  const database = openDatabase(':memory:'); const clock = { value: null }; const fiber = new MockFiber();
  const service = new WalkService({ walletEnabled: true, database, fiber, attestation: { async verify() { throw new Error('unavailable'); } }, rewardNetwork: 'testnet', networkVerifier: async () => true, now: () => clock.value ?? new Date() });
  const out = await seedFixtures({ service, database, clock, fiber });
  assert.ok(out.campaigns.length >= 8);
  assert.ok(out.accounts.every(a => a.email.endsWith('@fixtures.invalid')), 'only synthetic accounts');
  assert.equal(BigInt(database.prepare('SELECT COALESCE(SUM(delta_shannons),0) s FROM wallet_ledger').get().s), 0n, 'double-entry ledger balances');
  const states = database.prepare("SELECT status, funding_status, COUNT(*) c FROM sponsored_challenges GROUP BY status, funding_status").all();
  assert.ok(states.some(r => r.funding_status === 'pending'), 'an unfunded campaign exists'); assert.ok(states.some(r => r.status === 'active'));
  assert.ok(database.prepare('SELECT 1 FROM sponsored_challenges WHERE closed_at IS NOT NULL').get(), 'a closed campaign with refundable remainder exists');
  assert.ok(database.prepare("SELECT 1 FROM testnet_demo_activity_evidence WHERE status='pending'").get() && database.prepare("SELECT 1 FROM testnet_demo_activity_evidence WHERE status='rejected'").get() && database.prepare("SELECT 1 FROM testnet_demo_activity_evidence WHERE status='approved'").get());
  assert.ok(database.prepare('SELECT 1 FROM milestone_claims').get(), 'claimed milestones exist');
});

test('DEADLINE FAIRNESS 2: late approval keeps a 3-day claim grace; submissions stop after the claim deadline; unreserved funds are never locked by a pending review', async () => {
  const rig = await poolRig({ steps: [120, 5], milestones: [{ targetSteps: 100, rewardShannons: '10000000' }], maxPeople: 2, cumulative: true, windowMinutes: null });
  rig.service.wallet.grantAccess(rig.sponsor.id, 'test');
  const w = rig.walkers[0];
  const nonce = rig.service.issueTestnetDemoActivityNonce(w, rig.sprint.id).nonce;
  const ev = rig.service.submitTestnetDemoActivity(w, rig.sprint.id, { nonce, timezone: 'Africa/Lagos', deviceId: 'grace-install', records: [rec('grace-1', '2026-12-08T13:40:00+01:00', '2026-12-08T13:58:00+01:00', 120)] });
  // Review lands 3 days after the end/claim deadline.
  const deadline = rig.service.getChallenge(rig.sprint.id).claim_deadline ?? rig.service.getChallenge(rig.sprint.id).ends_on;
  rig.clock.now = new Date(`${deadline}T00:00:00.000Z`); rig.clock.now = new Date(rig.clock.now.getTime() + 3 * 86400000 + 3600000);
  // Unreserved money is not locked by the pending review: the refund path stays open for everything not reserved.
  const unreservedBefore = rig.database.prepare('SELECT budget_shannons b, reserved_shannons r FROM sponsored_challenges WHERE id=?').get(rig.sprint.id);
  assert.ok(BigInt(unreservedBefore.b) > BigInt(unreservedBefore.r), 'some budget is not reserved and can be reclaimed');
  rig.service.reviewTestnetDemoActivity(rig.sponsor, ev.id, { decision: 'approve', reviewedOnDevice: true, acknowledgedFlags: true });
  await assert.rejects(() => rig.service.wallet.closeCampaign(rig.sponsor, rig.sprint.id), /can claim until/, 'the late-approved participant is protected');
  const claimed = await rig.service.wallet.claimMilestones(w, rig.sprint.id);
  assert.ok(claimed, 'claim succeeds after the deadline because the approval was late');
  rig.clock.now = new Date(rig.clock.now.getTime() + 4 * 86400000);
  const closed = await rig.service.wallet.closeCampaign(rig.sponsor, rig.sprint.id);
  assert.equal(closed.closed, true);
  // New activity after the claim deadline is refused.
  const rig2 = await poolRig({ steps: [120, 5], milestones: [{ targetSteps: 100, rewardShannons: '10000000' }], maxPeople: 2, cumulative: true, windowMinutes: null });
  const d2 = rig2.service.getChallenge(rig2.sprint.id); rig2.clock.now = new Date(new Date(`${d2.claim_deadline ?? d2.ends_on}T12:00:00.000Z`).getTime() + 2 * 86400000);
  const n2 = rig2.service.issueTestnetDemoActivityNonce(rig2.walkers[0], rig2.sprint.id).nonce;
  assert.throws(() => rig2.service.submitTestnetDemoActivity(rig2.walkers[0], rig2.sprint.id, { nonce: n2, timezone: 'Africa/Lagos', deviceId: 'x-install', records: [rec('x-1', '2026-12-08T13:40:00+01:00', '2026-12-08T13:58:00+01:00', 120)] }), /period for submitting activity/);
});

const cfg = { steps: [120, 5], milestones: [{ targetSteps: 100, rewardShannons: '10000000' }], maxPeople: 2, cumulative: true, windowMinutes: null };
const submitFor = (rig, i, tag = 'ov') => { const w = rig.walkers[i]; const nonce = rig.service.issueTestnetDemoActivityNonce(w, rig.sprint.id).nonce;
  return rig.service.submitTestnetDemoActivity(w, rig.sprint.id, { nonce, timezone: 'Africa/Lagos', deviceId: `${tag}-${rig.tag}-${i}`, records: [rec(`${tag}-${rig.tag}-${i}`, `2026-12-08T13:${10 + i * 30}:00+01:00`, `2026-12-08T13:${28 + i * 30}:00+01:00`, 120)] }); };
const at = (rig, iso) => { rig.clock.now = new Date(iso); };

test('CLAIM WINDOW: effective claim deadline is the later of the campaign deadline and 72h after approval, to the millisecond', async () => {
  // Approval lands the day of the deadline: 72h after approval is later than the deadline.
  const a = await poolRig(cfg); a.service.wallet.grantAccess(a.sponsor.id, 'test'); const ev = submitFor(a, 0); at(a, '2026-12-08T22:00:00.000Z');
  a.service.reviewTestnetDemoActivity(a.sponsor, ev.id, { decision: 'approve', reviewedOnDevice: true, acknowledgedFlags: true });
  at(a, '2026-12-11T21:59:59.999Z'); await assert.rejects(() => a.service.wallet.closeCampaign(a.sponsor, a.sprint.id), /can claim until 2026-12-11 22:00 UTC/);
  at(a, '2026-12-11T22:00:00.000Z'); await assert.rejects(() => a.service.wallet.closeCampaign(a.sponsor, a.sprint.id), /can claim until/, 'the final instant is still protected');
  at(a, '2026-12-11T22:00:00.001Z'); assert.equal((await a.service.wallet.closeCampaign(a.sponsor, a.sprint.id)).closed, true);
  // Approval long before a later deadline: the campaign deadline wins (end of that UTC day).
  const b = await poolRig(cfg); b.service.wallet.grantAccess(b.sponsor.id, 'test'); b.database.prepare("UPDATE sponsored_challenges SET claim_deadline='2026-12-20' WHERE id=?").run(b.sprint.id);
  const evb = submitFor(b, 0); at(b, '2026-12-08T22:00:00.000Z');
  b.service.reviewTestnetDemoActivity(b.sponsor, evb.id, { decision: 'approve', reviewedOnDevice: true, acknowledgedFlags: true });
  at(b, '2026-12-20T23:59:59.000Z'); await assert.rejects(() => b.service.wallet.closeCampaign(b.sponsor, b.sprint.id), /can still earn or claim|can claim until/);
  at(b, '2026-12-21T00:00:00.000Z'); assert.equal((await b.service.wallet.closeCampaign(b.sponsor, b.sprint.id)).closed, true);
  // Approval one day before the deadline: 72h after approval extends past the deadline.
  const c = await poolRig(cfg); c.service.wallet.grantAccess(c.sponsor.id, 'test'); c.database.prepare("UPDATE sponsored_challenges SET claim_deadline='2026-12-20' WHERE id=?").run(c.sprint.id);
  const evc = submitFor(c, 0); at(c, '2026-12-19T12:00:00.000Z');
  c.service.reviewTestnetDemoActivity(c.sponsor, evc.id, { decision: 'approve', reviewedOnDevice: true, acknowledgedFlags: true });
  at(c, '2026-12-22T11:59:59.000Z'); await assert.rejects(() => c.service.wallet.closeCampaign(c.sponsor, c.sprint.id), /can claim until 2026-12-22 12:00 UTC/);
  at(c, '2026-12-22T12:00:01.000Z'); assert.equal((await c.service.wallet.closeCampaign(c.sponsor, c.sprint.id)).closed, true);
  assert.equal(BigInt(c.database.prepare('SELECT COALESCE(SUM(delta_shannons),0) s FROM wallet_ledger').get().s), 0n);
});

test('OVERDUE REVIEWS: 72h deadline, overdue state, no automatic decision, funds stay reserved, administrative escalation resolves them', async () => {
  const rig = await poolRig(cfg); rig.service.wallet.grantAccess(rig.sponsor.id, 'test'); const ev = submitFor(rig, 0); const ev2 = submitFor(rig, 1, 'ov2');
  const adminSession = register(rig.service, `${rig.tag}_adm`); const admin = rig.service.authenticate(adminSession.token);
  rig.service.demoPolicy.adminReviewerIds = new Set([admin.id]);
  const state = id => rig.service.demoEvidence(id).reviewState;
  assert.equal(state(ev.id), 'pending');
  rig.service.recordTestnetDemoReviewAction(rig.sponsor, ev2.id, { action: 'request_evidence', note: 'Please add the morning walk' });
  assert.equal(state(ev2.id), 'requires-clarification');
  at(rig, '2026-12-11T13:59:00.000Z'); // 71h59 after submission at 14:00 on the 8th
  assert.equal(state(ev.id), 'pending');
  assert.throws(() => rig.service.reviewTestnetDemoActivity(admin, ev.id, { decision: 'approve', reviewedOnDevice: true, acknowledgedFlags: true }), /still has until/, 'no escalation before the deadline');
  at(rig, '2026-12-11T14:01:00.000Z'); assert.equal(state(ev.id), 'overdue');
  // Nothing happens automatically, and the reservation is untouched.
  at(rig, '2026-12-30T00:00:00.000Z'); assert.equal(rig.database.prepare('SELECT status FROM testnet_demo_activity_evidence WHERE id=?').get(ev.id).status, 'pending', 'never auto-approved or auto-rejected');
  assert.equal(place(rig, 0).released_shannons, '0'); await assert.rejects(() => rig.service.wallet.closeCampaign(rig.sponsor, rig.sprint.id), /waiting for your review/);
  const dash = rig.service.sponsorDashboard(rig.sponsor).challenges.find(c => c.id === rig.sprint.id).reviews; assert.equal(dash.overdue, 2); assert.equal(dash.reviewDeadlineHours, 72);
  const stranger = rig.service.authenticate(register(rig.service, `${rig.tag}_x`).token);
  assert.throws(() => rig.service.reviewTestnetDemoActivity(stranger, ev.id, { decision: 'approve', reviewedOnDevice: true, acknowledgedFlags: true }), /host-authorized/);
  assert.equal(rig.service.listOverdueReviews(admin).length, 2); assert.throws(() => rig.service.listOverdueReviews(rig.sponsor), /Administrative/);
  rig.service.reviewTestnetDemoActivity(admin, ev.id, { decision: 'approve', reviewedOnDevice: true, acknowledgedFlags: true });
  rig.service.reviewTestnetDemoActivity(admin, ev2.id, { decision: 'reject', reviewedOnDevice: true, note: 'Evidence not sufficient after the deadline' });
  assert.equal(state(ev.id), 'resolved-through-escalation'); assert.equal(state(ev2.id), 'resolved-through-escalation');
  const after = rig.service.sponsorDashboard(rig.sponsor).challenges.find(c => c.id === rig.sprint.id).reviews; assert.equal(after['resolved-through-escalation'], 2); assert.equal(after.overdue, 0);
  // The escalated approval still earns the 72-hour claim window.
  await assert.rejects(() => rig.service.wallet.closeCampaign(rig.sponsor, rig.sprint.id), /can claim until 2027-01-02 00:00 UTC/);
  assert.ok(await rig.service.wallet.claimMilestones(rig.walkers[0], rig.sprint.id), 'escalated approval is claimable');
});

test('TERMINOLOGY: maximum per person, earned, claimable, claimed and next milestone are separate, correct figures; personal claim deadline and review timeline are exposed', async () => {
  const mk = cumulative => poolRig({ steps: [120, 5], milestones: [{ targetSteps: 100, rewardShannons: '10000000' }, { targetSteps: 200, rewardShannons: '20000000' }, { targetSteps: 300, rewardShannons: '30000000' }], maxPeople: cumulative ? 1 : 2, cumulative, windowMinutes: null, budget: '100000000' });
  for (const cumulative of [true, false]) {
    const rig = await mk(cumulative); rig.service.wallet.grantAccess(rig.sponsor.id, 'test');
    const w = rig.walkers[0]; const d0 = rig.service.challengeDetail(w, rig.sprint.id);
    assert.equal(d0.max_reward_per_person, cumulative ? '60000000' : '30000000', 'maximum is the sum (cumulative) or the top tier (highest-only), never the budget');
    assert.equal(d0.milestones.totals.maxPerPersonShannons, d0.max_reward_per_person);
    const ev = submitFor(rig, 0); const pending = rig.service.challengeDetail(w, rig.sprint.id);
    assert.equal(pending.my_review.state, 'pending'); assert.equal(pending.my_review.claimUntil, null); assert.ok(pending.my_review.dueAt > pending.my_review.submittedAt);
    assert.equal(pending.milestones.totals.claimableShannons, '0', 'nothing is claimable before approval');
    at(rig, '2026-12-08T22:00:00.000Z');
    rig.service.reviewTestnetDemoActivity(rig.sponsor, ev.id, { decision: 'approve', reviewedOnDevice: true, acknowledgedFlags: true });
    const ok = rig.service.challengeDetail(w, rig.sprint.id); const t = ok.milestones.totals;
    assert.equal(ok.my_review.claimUntil, '2026-12-11T22:00:00.000Z', 'approval at 22:00 on the deadline day gives 72 hours');
    assert.equal(t.earnedShannons, cumulative ? '10000000' : '10000000'); assert.equal(t.next.remainingSteps, 80); assert.equal(t.stillPossibleShannons, cumulative ? '60000000' : '30000000');
    assert.equal(t.claimableShannons, cumulative ? '10000000' : '0', 'highest-only pays at the end or at the top tier');
    if (cumulative) {
      await rig.service.wallet.claimMilestones(w, rig.sprint.id);
      const after = rig.service.challengeDetail(w, rig.sprint.id).milestones.totals;
      assert.equal(after.claimedShannons, '10000000'); assert.equal(after.claimableShannons, '0'); assert.equal(after.stillPossibleShannons, '50000000', 'claiming milestone 1 leaves the later ones available');
      assert.equal(rig.service.challengeDetail(w, rig.sprint.id).milestones.items[1].claimed, false);
    }
  }
});
