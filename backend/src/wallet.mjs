import { id } from './security.mjs';
import { claimableMilestones } from './campaign-rules.mjs';
import { fromHex } from './fiber-client.mjs';
import { transaction } from './database.mjs';
import { paymentPhase } from './payment-state.mjs';

/**
 * Walk Wallet: a CUSTODIAL testnet ledger. Walk holds the funds (testnet CKB in a channel on a Walk-operated Fiber node)
 * and the user holds a claim on them. Disabled unless the host turns it on. See WALLET_ARCHITECTURE.md.
 *
 * Rules enforced here:
 *  - exact integer shannons; a balance is the SUM of immutable entries (there is no balance field to edit);
 *  - every transaction's entries sum to zero; every transaction has a unique idempotency key;
 *  - an internal credit never carries a Fiber payment hash; only real Fiber payments do;
 *  - funds are reserved BEFORE any outgoing payment and released only when it is certain nothing was sent.
 */
const MAX_AMOUNT = 1_000_000_000_000n; // 10,000 CKB, far below Number.MAX_SAFE_INTEGER shannons
const MAX_WITHDRAWAL = 10_000_000_000n; // 100 CKB per withdrawal while custodial on testnet

const httpError = (status, message) => { const error = new Error(message); error.status = status; return error; };
const bad = message => httpError(400, message);
const forbidden = message => httpError(403, message);
const conflict = message => httpError(409, message);
const notFound = message => httpError(404, message);

export const CUSTODY_DISCLOSURE = 'Custodial testnet wallet. Walk holds the funds and the keys; you hold a claim on them. Balances are test tokens with no real-world value, backed by testnet CKB on a Walk-operated Fiber node. Credits from challenges are ledger entries, not Fiber payments. Withdrawals pay a Fiber testnet invoice that you provide.';

const CLAIM_GRACE_DAYS = 3;
export class WalkWallet {
  constructor(service, { enabled = false } = {}) {
    this.service = service;
    this.enabled = enabled;
    this.sending = false;
  }

  get db() { return this.service.db; }
  get fiber() { return this.service.fiber; }
  now() { return this.service.now(); }
  iso() { return this.service.iso(); }

  /** The wallet needs BOTH the server switch and an explicit per-account allowlist entry. Checked server-side on every call. */
  /** Effective wallet access: the policy engine when attached (approvals + default policy - restrictions), else the legacy allow-list. */
  hasAccess(userId) { const admin = this.service.admin; return admin ? admin.access.can(userId, 'wallet') : Boolean(this.db.prepare('SELECT 1 FROM wallet_access WHERE user_id=?').get(userId)); }
  isAllowed(userId) { return this.enabled && this.hasAccess(userId); }

  assertEnabled(user) {
    if (!this.enabled) throw forbidden('The Walk Wallet is not enabled on this server.');
    if (!user || !this.hasAccess(user.id)) throw forbidden('The Walk Wallet is limited to authorised demonstration accounts.');
  }

  /** Operator only (CLI). There is deliberately no HTTP route that grants access. */
  grantAccess(userId, grantedBy, note) {
    this.db.prepare('INSERT OR IGNORE INTO wallet_access (user_id,granted_by,note,created_at) VALUES (?,?,?,?)').run(userId, grantedBy, note ?? null, this.iso());
    this.service.audit(null, 'wallet.access_granted', 'user', userId, { grantedBy });
  }

  revokeAccess(userId, revokedBy) {
    this.db.prepare('DELETE FROM wallet_access WHERE user_id=?').run(userId);
    this.service.audit(null, 'wallet.access_revoked', 'user', userId, { revokedBy });
  }

  // ---- ledger primitives ----
  /** Posts one balanced transaction once. Returns false if the idempotency key was already applied. Must run inside a transaction. */
  post(key, kind, ref, entries) {
    const sum = entries.reduce((total, entry) => total + BigInt(entry.delta), 0n);
    if (sum !== 0n) throw new Error('Unbalanced ledger transaction.');
    for (const entry of entries) {
      if (!Number.isSafeInteger(Number(entry.delta)) || BigInt(entry.delta) === 0n) throw new Error('Invalid ledger amount.');
    }
    const txnId = id('wtx');
    try {
      this.db.prepare('INSERT INTO wallet_txns (id,idempotency_key,kind,ref,created_at) VALUES (?,?,?,?,?)').run(txnId, key, kind, ref ?? null, this.iso());
    } catch (error) {
      if (String(error.message).includes('UNIQUE')) return false;
      throw error;
    }
    for (const entry of entries) {
      this.db.prepare('INSERT INTO wallet_ledger (id,txn_id,account,delta_shannons,created_at) VALUES (?,?,?,?,?)').run(id('wle'), txnId, entry.account, Number(entry.delta), this.iso());
    }
    // Invariant: no user or campaign account may ever go negative. Throwing here rolls back the whole transaction.
    for (const entry of entries) {
      if (!entry.account.startsWith('external:') && this.balance(entry.account) < 0n) throw conflict('Insufficient funds.');
    }
    return true;
  }

  balance(account) {
    return BigInt(this.db.prepare('SELECT COALESCE(SUM(delta_shannons),0) b FROM wallet_ledger WHERE account=?').get(account).b);
  }

  available(userId) { return this.balance(`user:${userId}:available`); }

  // ---- deposits (real Fiber settlement) ----
  async createDeposit(user, input) {
    this.assertEnabled(user);
    const amount = this.parseAmount(input.amountShannons, 'amount');
    const open = this.db.prepare("SELECT COUNT(*) c FROM wallet_deposits WHERE user_id=? AND status='pending' AND expires_at>?").get(user.id, this.iso()).c;
    if (open >= 3) throw conflict('You already have 3 open deposit requests. Pay or wait for one to expire.');
    const invoice = await this.fiber.createFundingInvoice({ amountShannons: amount.toString(), description: 'Walk Wallet deposit (testnet)' });
    const hash = invoice?.invoice?.data?.payment_hash;
    if (!/^0x[0-9a-fA-F]{64}$/.test(String(hash)) || invoice.invoice.currency !== 'Fibt' || fromHex(invoice.invoice.amount) !== amount.toString() || !invoice.invoice_address) {
      throw new Error('Fiber returned an invalid deposit invoice.');
    }
    const depositId = id('wdp');
    this.db.prepare('INSERT INTO wallet_deposits (id,user_id,amount_shannons,payment_hash,invoice,status,created_at,expires_at) VALUES (?,?,?,?,?,?,?,?)')
      .run(depositId, user.id, Number(amount), hash, invoice.invoice_address, 'pending', this.iso(), new Date(this.now().getTime() + 86_400_000).toISOString());
    this.service.audit(user.id, 'wallet.deposit_requested', 'wallet_deposit', depositId, { amount: amount.toString() });
    return this.depositView(depositId);
  }

  depositView(depositId) {
    const row = this.db.prepare('SELECT * FROM wallet_deposits WHERE id=?').get(depositId);
    return { id: row.id, amountShannons: String(row.amount_shannons), asset: 'CKB (testnet)', status: this.effectiveDepositStatus(row), invoice: row.status === 'pending' ? row.invoice : undefined, createdAt: row.created_at, removedFromList: Boolean(row.dismissed_at), returnOfOriginalReward: Boolean(row.origin_claim_id), expiresAt: row.expires_at, creditedAt: row.credited_at ?? null, txnId: row.status === 'credited' ? (this.db.prepare('SELECT id FROM wallet_txns WHERE idempotency_key=?').get(`deposit:${row.payment_hash}`)?.id ?? null) : null, network: 'CKB testnet (Fiber, currency Fibt)' };
  }

  effectiveDepositStatus(row) { return row.status === 'pending' && row.expires_at <= this.iso() ? 'expired' : row.status; }

  /** Hides an unused deposit request from the wallet. The invoice stays monitored: if it is paid before it expires the funds are still
   *  credited (see dashboard), and nothing is deleted. Return-of-reward invoices cannot be dismissed. */
  dismissDeposit(user, depositId) {
    this.assertEnabled(user);
    const row = this.db.prepare('SELECT * FROM wallet_deposits WHERE id=? AND user_id=?').get(depositId, user.id);
    if (!row) throw notFound('Deposit not found.');
    if (row.origin_claim_id) throw conflict('This is a prepared reward return and cannot be dismissed.');
    if (row.status !== 'pending') throw conflict('Only an unpaid deposit request can be dismissed.');
    if (!row.dismissed_at) {
      this.db.prepare('UPDATE wallet_deposits SET dismissed_at=? WHERE id=? AND dismissed_at IS NULL').run(this.iso(), depositId);
      this.service.audit(user.id, 'wallet.deposit_dismissed', 'wallet_deposit', depositId, { paymentHash: row.payment_hash });
    }
    return { id: depositId, dismissed: true, note: 'Removed from your wallet. If this invoice is still paid before it expires, the funds are credited and shown in your history.' };
  }

  /** Credits a deposit only when the Fiber node reports the invoice Paid, once. Safe to call repeatedly. */
  async checkDeposit(user, depositId) {
    this.assertEnabled(user);
    const row = this.db.prepare('SELECT * FROM wallet_deposits WHERE id=? AND user_id=?').get(depositId, user.id);
    if (!row) throw notFound('Deposit not found.');
    if (row.status === 'pending') {
      let invoice;
      try { invoice = await this.fiber.getInvoice(row.payment_hash); } catch { return this.depositView(depositId); }
      if (invoice.status === 'Paid') {
        transaction(this.db, () => {
          const fresh = this.db.prepare('SELECT status FROM wallet_deposits WHERE id=?').get(depositId);
          if (fresh.status !== 'pending') return;
          this.post(`deposit:${row.payment_hash}`, 'deposit', depositId, [{ account: 'external:fiber', delta: -BigInt(row.amount_shannons) }, { account: `user:${user.id}:available`, delta: BigInt(row.amount_shannons) }]);
          this.db.prepare("UPDATE wallet_deposits SET status='credited',credited_at=? WHERE id=?").run(this.iso(), depositId);
          this.service.audit(user.id, 'wallet.deposit_credited', 'wallet_deposit', depositId, { paymentHash: row.payment_hash });
        });
      } else if (invoice.status === 'Expired' || invoice.status === 'Cancelled') {
        this.db.prepare("UPDATE wallet_deposits SET status='expired' WHERE id=? AND status='pending'").run(depositId);
      }
    }
    return this.depositView(depositId);
  }

  /** Background reconciliation: credits deposits whose invoice was paid even if the owner never reopens the app, and expires dead ones.
   *  Idempotent (same ledger key as checkDeposit). Never invents money: only a Paid invoice on Walk's own node credits. */
  async reconcilePendingDeposits(limit = 100) {
    const rows = this.db.prepare("SELECT id,user_id FROM wallet_deposits WHERE status='pending' ORDER BY created_at LIMIT ?").all(limit); let credited = 0; let failures = 0;
    for (const row of rows) { if (failures >= 3) break; /* the node looks unavailable: stop this round instead of hammering it */ try { const before = this.db.prepare('SELECT status FROM wallet_deposits WHERE id=?').get(row.id).status; await this.checkDeposit({ id: row.user_id, role: 'user' }, row.id); if (before === 'pending' && this.db.prepare('SELECT status FROM wallet_deposits WHERE id=?').get(row.id).status === 'credited') credited += 1; } catch { failures += 1; /* restricted user or node unavailable: try again next round */ } }
    return { checked: rows.length, credited };
  }

  // ---- campaign funding from the wallet ----
  /** Moves wallet funds into the campaign's escrow and activates it, in one transaction, or changes nothing. */
  async fundCampaignFromWallet(user, challengeId, input = {}) {
    this.assertEnabled(user);
    if (input.confirm !== true) throw bad('Confirm the funding amount to continue.');
    await this.assertSafe();
    const challenge = this.service.getChallenge(challengeId);
    if (challenge.sponsor_id !== user.id) throw forbidden('Only the campaign sponsor can fund it.');
    if (challenge.funding_status === 'confirmed') throw conflict('This campaign is already funded.');
    const budget = BigInt(challenge.budget_shannons);
    transaction(this.db, () => {
      if (this.available(user.id) < budget) throw conflict('Your Walk Wallet balance is too low to fund this campaign.');
      const posted = this.post(`fund:${challengeId}`, 'campaign_fund', challengeId, [{ account: `user:${user.id}:available`, delta: -budget }, { account: `campaign:${challengeId}:escrow`, delta: budget }]);
      if (!posted) throw conflict('This campaign funding was already processed.');
      this.db.prepare("UPDATE sponsored_challenges SET funding_status='confirmed',status='active',funding_invoice='walk-wallet',funding_payment_hash=? WHERE id=? AND funding_status='pending'")
        .run(`ledger:${challengeId}`, challengeId);
      this.service.audit(user.id, 'wallet.campaign_funded', 'challenge', challengeId, { amount: budget.toString(), source: 'walk-wallet' });
    });
    return this.service.getChallenge(challengeId);
  }

  /** Called when an externally funded campaign's invoice is confirmed Paid: mirror the real Fiber receipt into the ledger as escrow. */
  mirrorExternalFunding(challenge) {
    if (!this.enabled) return;
    const budget = BigInt(challenge.budget_shannons);
    transaction(this.db, () => this.post(`fund-ext:${challenge.id}`, 'campaign_fund_external', challenge.id, [{ account: 'external:fiber', delta: -budget }, { account: `campaign:${challenge.id}:escrow`, delta: budget }]));
  }

  /** Called when a claim is paid to an external wallet over Fiber: escrow leaves the ledger. */
  mirrorExternalPayout(claim) {
    if (!this.enabled) return;
    const amount = BigInt(claim.amount_shannons);
    if (this.balance(`campaign:${claim.challenge_id}:escrow`) < amount) return; // legacy campaign that predates the ledger
    transaction(this.db, () => this.post(`ext-payout:${claim.id}`, 'reward_paid_external', claim.id, [{ account: `campaign:${claim.challenge_id}:escrow`, delta: -amount }, { account: 'external:fiber', delta: amount }]));
  }

  // ---- claim into the wallet (internal credit, no Fiber payment) ----
  async claimToWallet(user, challengeId) {
    this.assertEnabled(user);
    // A milestone campaign is claimed milestone by milestone. Anyone asking to claim it to the wallet (older app versions included) gets exactly that.
    if (this.service.getChallenge(challengeId).milestone_mode) {
      const done = await this.claimMilestones(user, challengeId);
      return { claimId: done.claimId ?? null, destination: 'walk-wallet', amountShannons: done.amountShannons, milestonesClaimed: done.milestonesClaimed, receipt: 'Credited to your Walk Wallet. This is an internal ledger entry, not a Fiber payment.' };
    }
    const challenge = await this.service.assertClaimEligibility(user, challengeId);
    await this.assertSafe();
    const reward = BigInt(challenge.reward_per_user);
    const claimId = id('clm');
    transaction(this.db, () => {
      this.service.supersedeFailedClaim(user.id, challengeId);
      const fresh = this.service.getChallenge(challengeId);
      const reservedMode = fresh.allocation_mode === 'reserved-at-join';
      if (reservedMode) {
        // The place and amount were reserved when this person joined: claiming collects it, and nobody else can take it by claiming faster.
        if (!this.db.prepare('SELECT 1 FROM reward_places WHERE challenge_id=? AND user_id=?').get(challengeId, user.id)) throw conflict('No reward place is reserved for you in this campaign.');
      } else {
        if (BigInt(fresh.budget_shannons) - BigInt(fresh.reserved_shannons) - BigInt(fresh.paid_shannons) < reward) throw conflict('Challenge reward budget is exhausted.');
        this.service.assertRewardPlaceAvailable(fresh);
      }
      if (this.balance(`campaign:${challengeId}:escrow`) < reward) throw conflict('This campaign’s funds are held outside the Walk Wallet ledger, so it cannot be credited to a wallet. Use an external invoice.');
      try {
        this.db.prepare(`INSERT INTO reward_claims (id,challenge_id,user_id,amount_shannons,payout_invoice,payout_payment_hash,status,send_attempted,fiber_payment_hash,failure_reason,created_at,paid_at)
          VALUES (?,?,?,?,?,?,'paid',0,NULL,NULL,?,?)`).run(claimId, challengeId, user.id, reward.toString(), 'walk-wallet-credit', `ledger:${claimId}`, this.iso(), this.iso());
      } catch (error) {
        if (String(error.message).includes('UNIQUE')) throw conflict('Reward was already claimed.');
        throw error;
      }
      if (reservedMode) {
        this.db.prepare('UPDATE sponsored_challenges SET reserved_shannons=?,paid_shannons=? WHERE id=?').run((BigInt(fresh.reserved_shannons) - reward).toString(), (BigInt(fresh.paid_shannons) + reward).toString(), challengeId);
        this.db.prepare('UPDATE reward_places SET claimed_shannons=? WHERE challenge_id=? AND user_id=?').run(reward.toString(), challengeId, user.id);
      } else {
        this.db.prepare('UPDATE sponsored_challenges SET paid_shannons=? WHERE id=?').run((BigInt(fresh.paid_shannons) + reward).toString(), challengeId);
      }
      this.post(`claim:${challengeId}:${user.id}`, 'reward_credit', claimId, [{ account: `campaign:${challengeId}:escrow`, delta: -reward }, { account: `user:${user.id}:available`, delta: reward }]);
      this.service.audit(user.id, 'wallet.reward_credited', 'claim', claimId, { challengeId, amount: reward.toString() });
    });
    return { claimId, destination: 'walk-wallet', amountShannons: reward.toString(), receipt: 'Credited to your Walk Wallet. This is an internal ledger entry, not a Fiber payment.' };
  }

  /**
   * Claims every milestone the participant has verifiably reached and not yet claimed (cumulative), or the single highest one once the campaign
   * has ended or its top milestone is reached (highest-only). Each milestone pays once per person; capacity counts distinct rewarded people.
   */
  async claimMilestones(user, challengeId) {
    this.assertEnabled(user);
    const challenge = this.service.getChallenge(challengeId);
    if (!challenge.milestone_mode) throw conflict('This campaign does not pay by milestone.');
    if (challenge.funding_status !== 'confirmed' || challenge.status !== 'active') throw conflict('Challenge is not funded and active.');
    if (!this.db.prepare('SELECT 1 FROM challenge_participations WHERE challenge_id=? AND user_id=?').get(challengeId, user.id)) throw conflict('Challenge participation is required.');
    await this.assertSafe();
    const steps = Number(this.service.activityStepsForChallenge(user.id, challenge));
    const milestones = this.db.prepare('SELECT idx,target_steps,reward_shannons FROM campaign_milestones WHERE challenge_id=? ORDER BY idx').all(challengeId)
      .map(row => ({ target: row.target_steps, reward: BigInt(row.reward_shannons) }));
    const cumulative = challenge.milestone_mode === 'cumulative';
    const ended = this.service.now().toISOString().slice(0, 10) > challenge.ends_on;
    const claimId = id('clm');
    let paid = 0n; let count = 0;
    transaction(this.db, () => {
      const fresh = this.service.getChallenge(challengeId);
      const already = this.db.prepare('SELECT idx FROM milestone_claims WHERE challenge_id=? AND user_id=?').all(challengeId, user.id).map(r => r.idx);
      let due = claimableMilestones({ milestones, cumulative, steps, claimed: already });
      if (!cumulative && !ended && due.length && due[0].index !== milestones.length - 1) {
        throw conflict('This campaign pays only your highest milestone, so you can claim once the campaign ends or you reach the top milestone.');
      }
      if (!due.length) throw conflict(already.length ? 'You have already claimed everything you have reached.' : 'No milestone reached yet.');
      const reservedMode = fresh.allocation_mode === 'reserved-at-join';
      const place = reservedMode ? this.db.prepare('SELECT * FROM reward_places WHERE challenge_id=? AND user_id=?').get(challengeId, user.id) : null;
      const total = due.reduce((sum, m) => sum + m.reward, 0n);
      if (reservedMode) {
        if (!place) throw conflict('No reward place is reserved for you in this campaign.');
        if (total > BigInt(place.reserved_shannons) - BigInt(place.claimed_shannons) - BigInt(place.released_shannons)) throw conflict('Your reserved entitlement does not cover this claim.');
      } else {
        if (!already.length) {
          const people = this.db.prepare('SELECT COUNT(DISTINCT user_id) c FROM milestone_claims WHERE challenge_id=?').get(challengeId).c;
          if (fresh.max_rewarded != null && people >= fresh.max_rewarded) throw conflict('All reward places for this campaign have been taken.');
        }
        if (BigInt(fresh.budget_shannons) - BigInt(fresh.reserved_shannons) - BigInt(fresh.paid_shannons) < total) throw conflict('Challenge reward budget is exhausted.');
      }
      if (this.balance(`campaign:${challengeId}:escrow`) < total) throw conflict('This campaign’s funds are held outside the Walk Wallet ledger, so it cannot be credited to a wallet.');
      for (const m of due) {
        try { this.db.prepare('INSERT INTO milestone_claims (id,challenge_id,idx,user_id,amount_shannons,created_at) VALUES (?,?,?,?,?,?)').run(id('msc'), challengeId, m.index, user.id, m.reward.toString(), this.iso()); }
        catch (error) { if (String(error.message).includes('UNIQUE')) throw conflict('That milestone was already claimed.'); throw error; }
      }
      if (reservedMode) {
        // Highest-only: the one payable tier is now settled, so the rest of the reserved maximum is released immediately. Cumulative keeps it for later milestones.
        const release = cumulative ? 0n : BigInt(place.reserved_shannons) - BigInt(place.claimed_shannons) - BigInt(place.released_shannons) - total;
        this.db.prepare('UPDATE sponsored_challenges SET reserved_shannons=?,paid_shannons=? WHERE id=?').run((BigInt(fresh.reserved_shannons) - total - release).toString(), (BigInt(fresh.paid_shannons) + total).toString(), challengeId);
        this.db.prepare('UPDATE reward_places SET claimed_shannons=?,released_shannons=? WHERE challenge_id=? AND user_id=?').run((BigInt(place.claimed_shannons) + total).toString(), (BigInt(place.released_shannons) + release).toString(), challengeId, user.id);
      } else {
        this.db.prepare('UPDATE sponsored_challenges SET paid_shannons=? WHERE id=?').run((BigInt(fresh.paid_shannons) + total).toString(), challengeId);
      }
      this.post(`milestones:${challengeId}:${user.id}:${due.map(m => m.index).join('-')}`, 'reward_credit', claimId, [{ account: `campaign:${challengeId}:escrow`, delta: -total }, { account: `user:${user.id}:available`, delta: total }]);
      this.service.audit(user.id, 'wallet.milestones_credited', 'claim', claimId, { challengeId, milestones: due.map(m => m.index), amount: total.toString() });
      paid = total; count = due.length;
    });
    return { claimId, destination: 'walk-wallet', milestonesClaimed: count, amountShannons: paid.toString(), receipt: 'Credited to your Walk Wallet. This is an internal ledger entry, not a Fiber payment.' };
  }

  /**
   * Closes a campaign after its end (and claim deadline, if one was set): every reservation that was not claimed is released, so the sponsor can reclaim it.
   * Claimed amounts are never touched. Refuses while an external payout is still queued or paying (outcome not yet certain).
   */
  async closeCampaign(user, challengeId) {
    this.assertEnabled(user);
    const challenge = this.service.getChallenge(challengeId);
    if (challenge.sponsor_id !== user.id) throw forbidden('Only the campaign sponsor can close it.');
    if (challenge.allocation_mode !== 'reserved-at-join') throw conflict('Only campaigns with reserved reward places can be closed this way.');
    if (challenge.closed_at) throw conflict('This campaign is already closed.');
    const today = this.service.now().toISOString().slice(0, 10);
    const lastDay = challenge.claim_deadline && challenge.claim_deadline > challenge.ends_on ? challenge.claim_deadline : challenge.ends_on;
    if (today <= lastDay) throw conflict(`Participants can still earn or claim until ${lastDay}. Close the campaign after that.`);
    if (this.db.prepare("SELECT 1 FROM reward_claims WHERE challenge_id=? AND status IN ('queued','paying')").get(challengeId)) throw conflict('A payout is still in progress, so the outcome is not certain yet.');
    // A sponsor cannot sit on a review to reclaim someone's reward: while evidence is undecided, nothing is released.
    if (this.db.prepare("SELECT 1 FROM testnet_demo_activity_evidence WHERE challenge_id=? AND status='pending'").get(challengeId)) throw conflict('Some activity evidence is still waiting for your review. Approve or reject it first; until then those rewards stay reserved.');
    // Effective claim deadline per approved participant = the later of the campaign's claim deadline (end of that UTC day) and 72 hours after their latest approval.
    // Nobody's entitlement is released before then, whether the approval came late or just before the deadline.
    let holdUntil = 0;
    for (const place of this.db.prepare('SELECT user_id,reserved_shannons,claimed_shannons,released_shannons FROM reward_places WHERE challenge_id=?').all(challengeId)) {
      if (BigInt(place.reserved_shannons) - BigInt(place.claimed_shannons) - BigInt(place.released_shannons) <= 0n) continue;
      const effective = this.service.claimUntilMs(challenge, place.user_id);
      if (effective && this.service.now().getTime() <= effective) holdUntil = Math.max(holdUntil, effective);
    }
    if (holdUntil) throw conflict(`Approved participants can claim until ${new Date(holdUntil).toISOString().slice(0, 16).replace('T', ' ')} UTC (the later of the claim deadline and 72 hours after approval). Participants can claim until then; close the campaign after that.`);
    let released = 0n;
    transaction(this.db, () => {
      const fresh = this.service.getChallenge(challengeId);
      for (const place of this.db.prepare('SELECT * FROM reward_places WHERE challenge_id=?').all(challengeId)) {
        const left = BigInt(place.reserved_shannons) - BigInt(place.claimed_shannons) - BigInt(place.released_shannons);
        if (left <= 0n) continue;
        this.db.prepare('UPDATE reward_places SET released_shannons=? WHERE challenge_id=? AND user_id=?').run((BigInt(place.released_shannons) + left).toString(), challengeId, place.user_id);
        released += left;
      }
      this.db.prepare('UPDATE sponsored_challenges SET reserved_shannons=?,closed_at=? WHERE id=?').run((BigInt(fresh.reserved_shannons) - released).toString(), this.iso(), challengeId);
      this.service.audit(user.id, 'wallet.campaign_closed', 'challenge', challengeId, { released: released.toString() });
    });
    return { closed: true, releasedReservationShannons: released.toString() };
  }

  /** Unused campaign funds return to the sponsor's wallet after the campaign ends or is cancelled. */
  async refundUnusedCampaignFunds(user, challengeId) {
    this.assertEnabled(user);
    await this.assertSafe();
    const challenge = this.service.getChallenge(challengeId);
    if (challenge.sponsor_id !== user.id) throw forbidden('Only the campaign sponsor can reclaim unused funds.');
    const today = this.iso().slice(0, 10);
    if (challenge.status === 'active' && today <= challenge.ends_on) throw conflict('Unused funds can be reclaimed after the campaign ends.');
    const unused = this.balance(`campaign:${challengeId}:escrow`) - BigInt(challenge.reserved_shannons);
    if (unused <= 0n) throw conflict('There are no unused funds to return.');
    transaction(this.db, () => {
      this.post(`refund:${challengeId}`, 'campaign_refund', challengeId, [{ account: `campaign:${challengeId}:escrow`, delta: -unused }, { account: `user:${user.id}:available`, delta: unused }]);
      this.db.prepare("UPDATE sponsored_challenges SET status='completed' WHERE id=?").run(challengeId);
      this.service.audit(user.id, 'wallet.campaign_refund', 'challenge', challengeId, { amount: unused.toString() });
    });
    return { returnedShannons: unused.toString() };
  }

  // ---- solvency gate ----
  /** Refuses unsafe money movement when the ledger is unbalanced, a balance is negative, or the node does not hold the liabilities. */
  async assertSafe({ outbound = 0n, requireNode = false } = {}) {
    const state = await this.reconcile();
    if (!state.ledgerBalanced || state.negativeAccounts.length) throw conflict('Wallet accounting is inconsistent. Money movement is paused until it is reconciled.');
    if (state.covered === false) throw conflict('Walk’s backing funds do not cover wallet balances. Money movement is paused until it is reconciled.');
    if (requireNode && state.covered === null) throw conflict('The Fiber node cannot be reached, so the wallet cannot confirm its backing. Try again shortly.');
    if (outbound > 0n && state.outboundAvailableShannons !== null && BigInt(state.outboundAvailableShannons) < outbound) throw conflict('Walk does not have enough outbound Fiber liquidity for this withdrawal right now.');
    return state;
  }

  // ---- withdrawals (real Fiber payment to an invoice the user provides) ----
  /** Decodes an invoice for the review step. Reads only: nothing is reserved or sent. */
  async previewWithdrawal(user, input) {
    this.assertEnabled(user);
    const parsed = await this.fiber.parseInvoice(String(input.invoice ?? '')).catch(() => { throw bad('We could not read that invoice. Check that you copied all of it, or scan its QR code again.'); });
    const invoice = parsed?.invoice;
    if (!invoice) throw bad('We could not read that invoice.');
    if (invoice.currency !== 'Fibt') throw bad('This wallet only pays CKB testnet invoices (they start with fibt). That invoice is for another network.');
    const amount = invoice.amount ? BigInt(fromHex(invoice.amount)) : 0n;
    if (amount <= 0n) throw bad('That invoice has no amount. Ask for an invoice with the exact amount you want to receive.');
    const timestamp = invoice.data?.timestamp ? Number(fromHex(invoice.data.timestamp)) : 0;
    const expiryAttr = (invoice.data?.attrs ?? []).find(a => a.expiry_time);
    const expiry = expiryAttr ? Number(fromHex(expiryAttr.expiry_time)) : 3600;
    const expiresAt = timestamp ? new Date(timestamp + expiry * 1000).toISOString() : null;
    const hash = invoice.data?.payment_hash;
    const used = Boolean(this.db.prepare('SELECT 1 FROM wallet_withdrawals WHERE payment_hash=?').get(hash));
    const available = this.available(user.id);
    const problems = [];
    if (amount > MAX_WITHDRAWAL) problems.push('Withdrawals are limited to 100 CKB while the wallet is a testnet service.');
    if (expiresAt && expiresAt <= this.iso()) problems.push('This invoice has expired. Ask for a new one.');
    if (used) problems.push('This invoice was already used for a withdrawal.');
    if (await this.service.isOwnNodeInvoice(hash)) problems.push('This invoice was created by Walk itself (for example a deposit request), so it cannot receive a withdrawal. Create an invoice in your own wallet.');
    if (amount > available) problems.push('Your available balance is lower than this invoice.');
    return { amountShannons: amount.toString(), network: 'CKB testnet (Fiber, currency Fibt)', destination: invoice.data?.attrs?.find(a => a.payee_public_key)?.payee_public_key ?? null, expiresAt, description: invoice.data?.attrs?.find(a => a.description)?.description ?? null,
      feeShannons: '0', feeNote: 'Walk pays the routing fee. It is not taken from your balance.', availableShannons: available.toString(), balanceAfterShannons: (available - amount).toString(), canWithdraw: problems.length === 0, problems };
  }

  async requestWithdrawal(user, input) {
    this.assertEnabled(user);
    if (input.confirm !== true) throw bad('Review and confirm the withdrawal.');
    const parsed = await this.fiber.parseInvoice(String(input.invoice ?? '')).catch(() => { throw bad('That is not a valid Fiber invoice.'); });
    const invoice = parsed?.invoice;
    if (!invoice || invoice.currency !== 'Fibt') throw bad('Withdrawals use CKB testnet (Fibt) invoices only.');
    const amount = invoice.amount ? BigInt(fromHex(invoice.amount)) : 0n;
    if (amount <= 0n) throw bad('The invoice must state an amount.');
    if (amount > MAX_WITHDRAWAL) throw bad('Withdrawals are limited to 100 CKB while the wallet is a custodial testnet service.');
    const hash = invoice.data?.payment_hash;
    if (!/^0x[0-9a-fA-F]{64}$/.test(String(hash))) throw bad('The invoice has no valid payment hash.');
    if (await this.service.isOwnNodeInvoice(hash)) throw bad('That invoice was created by Walk itself, so Walk cannot pay it. Create an invoice in your own wallet.');
    const timestamp = invoice.data?.timestamp ? Number(fromHex(invoice.data.timestamp)) : 0;
    const expiryAttr = (invoice.data?.attrs ?? []).find(a => a.expiry_time);
    const expiry = expiryAttr ? Number(fromHex(expiryAttr.expiry_time)) : 3600;
    if (timestamp && timestamp + expiry * 1000 <= this.now().getTime()) throw bad('That invoice has expired. Create a new one in your wallet.');
    await this.assertSafe({ outbound: amount, requireNode: true });
    const withdrawalId = id('wwd');
    transaction(this.db, () => {
      if (this.available(user.id) < amount) throw conflict('Your available balance is too low for this withdrawal.');
      try {
        this.db.prepare("INSERT INTO wallet_withdrawals (id,user_id,amount_shannons,invoice,payment_hash,status,send_attempted,created_at) VALUES (?,?,?,?,?,'requested',0,?)")
          .run(withdrawalId, user.id, Number(amount), String(input.invoice), hash, this.iso());
      } catch (error) {
        if (String(error.message).includes('UNIQUE')) throw conflict('This invoice was already used for a withdrawal.');
        throw error;
      }
      this.post(`withdraw-reserve:${withdrawalId}`, 'withdrawal_reserve', withdrawalId, [{ account: `user:${user.id}:available`, delta: -amount }, { account: `user:${user.id}:withdrawing`, delta: amount }]);
      this.service.audit(user.id, 'wallet.withdrawal_requested', 'wallet_withdrawal', withdrawalId, { amount: amount.toString(), paymentHash: hash });
    });
    await this.processWithdrawals();
    return this.withdrawalView(withdrawalId);
  }

  /** Read-only for the owner. Looks the payment up (never sends again) so the screen can move from Confirming to Completed. */
  async withdrawalStatus(user, withdrawalId) {
    const row = this.db.prepare('SELECT user_id FROM wallet_withdrawals WHERE id=?').get(withdrawalId);
    if (!row || row.user_id !== user.id) throw notFound('Withdrawal not found.');
    await this.processWithdrawals();
    return this.withdrawalView(withdrawalId);
  }

  withdrawalView(withdrawalId) {
    const row = this.db.prepare('SELECT * FROM wallet_withdrawals WHERE id=?').get(withdrawalId);
    return { id: row.id, amountShannons: String(row.amount_shannons), feeShannons: String(row.fee_shannons), status: row.status, paymentHash: row.status === 'paid' ? row.fiber_payment_hash : null, failureReason: row.failure_reason ?? null, createdAt: row.created_at, settledAt: row.settled_at ?? null,
      payment: paymentPhase(row.status, row.created_at), note: undefined };
  }

  /** Safe to call at startup and on a timer: a payment that was already attempted is only ever looked up, never re-sent. */
  async processWithdrawals() {
    if (this.sending) return;
    this.sending = true;
    try {
      const rows = this.db.prepare("SELECT * FROM wallet_withdrawals WHERE status IN ('requested','sending','uncertain') ORDER BY created_at LIMIT 10").all();
      for (const row of rows) {
        // One failing row (for example a database error right after Fiber settled) must not stall the others. The row keeps its
        // 'sending'/'uncertain' status and is re-examined, by lookup only, on the next pass.
        try { await this.processWithdrawal(row); }
        catch (error) { this.lastProcessingError = { id: row.id, message: String(error?.message ?? error), at: this.iso() }; }
      }
    } finally { this.sending = false; }
  }

  async processWithdrawal(row) {
    let payment;
    if (row.status === 'requested') {
      // Persist the attempt BEFORE calling Fiber: after a crash the row is 'sending' and is looked up, never sent again.
      const changed = this.db.prepare("UPDATE wallet_withdrawals SET status='sending',send_attempted=1 WHERE id=? AND status='requested' AND send_attempted=0").run(row.id);
      if (changed.changes !== 1) return;
      try { payment = await this.fiber.sendPayment(row.invoice); }
      catch (error) {
        // Release only on a DEFINITE failure: Fiber says Failed, or Fiber answered with an RPC error both times (no payment exists).
        // A timeout or transport error may hide a payment that is in flight, so the reservation stays.
        let known = null; let lookupError = null;
        try { known = await this.fiber.getPayment(row.payment_hash); } catch (caught) { lookupError = caught; }
        if (known?.status === 'Failed') return this.finishWithdrawal(row, false, 'The payment failed.');
        if (known?.status === 'Success') payment = known;
        else if (!known && error?.rpc && lookupError?.rpc) return this.finishWithdrawal(row, false, 'Fiber rejected this payment before sending it.');
        else { this.db.prepare("UPDATE wallet_withdrawals SET status='uncertain' WHERE id=?").run(row.id); return; }
      }
    } else {
      try { payment = await this.fiber.getPayment(row.payment_hash); } catch { return; }
    }
    if (payment.status === 'Failed') return this.finishWithdrawal(row, false, 'The payment failed.');
    if (payment.status !== 'Success') { this.db.prepare("UPDATE wallet_withdrawals SET status='uncertain' WHERE id=? AND status<>'paid'").run(row.id); return; }
    if (String(payment.payment_hash ?? row.payment_hash).toLowerCase() !== row.payment_hash.toLowerCase()) { this.db.prepare("UPDATE wallet_withdrawals SET status='uncertain',failure_reason='Receipt did not match the invoice.' WHERE id=?").run(row.id); return; }
    this.finishWithdrawal(row, true, null, payment.payment_hash, payment.fee);
  }

  finishWithdrawal(row, success, reason, fiberHash, fee) {
    const amount = BigInt(row.amount_shannons);
    // Routing fees are paid by Walk out of its operational liquidity (disclosed); they never reduce the user's balance.
    const feeShannons = success && fee ? BigInt(fromHex(fee)) : 0n;
    transaction(this.db, () => {
      const current = this.db.prepare('SELECT status FROM wallet_withdrawals WHERE id=?').get(row.id);
      if (current.status === 'paid' || current.status === 'failed') return;
      if (success) {
        this.post(`withdraw-paid:${row.id}`, 'withdrawal_paid', row.id, [{ account: `user:${row.user_id}:withdrawing`, delta: -amount }, { account: 'external:fiber', delta: amount }]);
        this.db.prepare("UPDATE wallet_withdrawals SET status='paid',fiber_payment_hash=?,fee_shannons=?,failure_reason=NULL,settled_at=? WHERE id=?").run(fiberHash, Number(feeShannons), this.iso(), row.id);
        this.service.audit(row.user_id, 'wallet.withdrawal_paid', 'wallet_withdrawal', row.id, { paymentHash: fiberHash, feeShannons: feeShannons.toString() });
      } else {
        this.post(`withdraw-release:${row.id}`, 'withdrawal_release', row.id, [{ account: `user:${row.user_id}:withdrawing`, delta: -amount }, { account: `user:${row.user_id}:available`, delta: amount }]);
        this.db.prepare("UPDATE wallet_withdrawals SET status='failed',failure_reason=?,settled_at=? WHERE id=?").run(reason, this.iso(), row.id);
        this.service.audit(row.user_id, 'wallet.withdrawal_failed', 'wallet_withdrawal', row.id, { reason });
      }
    });
  }

  // ---- original-reward reconciliation (operator only, via CLI) ----
  /**
   * The original reward was paid over Fiber to a node the owner controls, so it is NOT held by Walk. To make it spendable from the wallet
   * without an unbacked balance, the operator prepares an ordinary deposit invoice linked to the original claim. The balance is credited
   * only when real Fiber funds arrive on the backing node, once, and the original claim and receipt are left exactly as they were.
   */
  async prepareReturnOfPaidReward(claimId, operator) {
    if (!this.enabled) throw forbidden('The Walk Wallet is not enabled on this server.');
    const claim = this.db.prepare('SELECT * FROM reward_claims WHERE id=?').get(claimId);
    if (!claim || claim.status !== 'paid' || !claim.fiber_payment_hash) throw bad('Only a reward already paid over Fiber can be returned.');
    if (!this.hasAccess(claim.user_id)) throw forbidden('The participant is not on the wallet allowlist.');
    if (this.db.prepare('SELECT 1 FROM wallet_deposits WHERE origin_claim_id=?').get(claimId)) throw conflict('A return was already prepared for this claim.');
    const amount = BigInt(claim.amount_shannons);
    const invoice = await this.fiber.createFundingInvoice({ amountShannons: amount.toString(), description: 'Return of original Walk reward to Walk Wallet (testnet)' });
    const hash = invoice?.invoice?.data?.payment_hash;
    if (!/^0x[0-9a-fA-F]{64}$/.test(String(hash)) || fromHex(invoice.invoice.amount) !== amount.toString() || !invoice.invoice_address) throw new Error('Fiber returned an invalid invoice.');
    const depositId = id('wdp');
    this.db.prepare('INSERT INTO wallet_deposits (id,user_id,amount_shannons,payment_hash,invoice,status,created_at,expires_at,origin_claim_id) VALUES (?,?,?,?,?,?,?,?,?)')
      .run(depositId, claim.user_id, Number(amount), hash, invoice.invoice_address, 'pending', this.iso(), new Date(this.now().getTime() + 86_400_000).toISOString(), claimId);
    this.service.audit(null, 'wallet.reward_return_prepared', 'claim', claimId, { operator, depositId, amount: amount.toString(), originalPaymentHash: claim.fiber_payment_hash });
    return { depositId, invoice: invoice.invoice_address, amountShannons: amount.toString(), originalPaymentHash: claim.fiber_payment_hash };
  }

  // ---- transaction details ----
  transactionDetail(user, txnId) {
    this.assertEnabled(user);
    let txn = this.db.prepare('SELECT * FROM wallet_txns WHERE id=?').get(txnId);
    const mine = txn && this.db.prepare('SELECT SUM(delta_shannons) d FROM wallet_ledger WHERE txn_id=? AND account IN (?,?)').get(txnId, `user:${user.id}:available`, `user:${user.id}:withdrawing`);
    const campaignMine = txn?.ref && this.db.prepare('SELECT 1 FROM sponsored_challenges WHERE id=? AND sponsor_id=?').get(txn.ref, user.id);
    if (!txn || (mine?.d === null && !campaignMine)) throw notFound('Transaction not found.');
    // A paid withdrawal is shown as the payment it became, with its Fiber receipt, not as its internal reservation step.
    if (txn.kind === 'withdrawal_reserve' && this.db.prepare('SELECT status FROM wallet_withdrawals WHERE id=?').get(txn.ref)?.status === 'paid') txn = { ...txn, kind: 'withdrawal_paid' };
    const isRecovered = txn.kind === 'deposit' && Boolean(this.db.prepare('SELECT origin_claim_id o FROM wallet_deposits WHERE id=?').get(txn.ref)?.o);
    const base = { id: txn.id, kind: isRecovered ? 'recovered_reward' : txn.kind, at: txn.created_at, entries: this.db.prepare('SELECT account,delta_shannons FROM wallet_ledger WHERE txn_id=?').all(txnId).filter(e => e.account.includes(user.id) || e.account.startsWith('campaign:')).map(e => ({ account: e.account.replace(user.id, 'you'), deltaShannons: String(e.delta_shannons) })) };
    let fiberPaymentHash = null; let mechanism = 'Internal Walk Wallet ledger entry. Not a Fiber payment and not blockchain settlement.'; let extra = {};
    if (txn.kind === 'deposit') { const d = this.db.prepare('SELECT * FROM wallet_deposits WHERE id=?').get(txn.ref); fiberPaymentHash = d?.payment_hash ?? null; mechanism = this.db.prepare("SELECT 1 FROM faucet_requests WHERE payment_hash=? AND status='settled'").get(d?.payment_hash) ? 'Funds arrived by a genuine Fiber payment from the Walk testnet faucet to an invoice Walk created.' : 'Funds arrived by a genuine Fiber payment to an invoice Walk created.'; if (d?.origin_claim_id) { const c = this.db.prepare('SELECT * FROM reward_claims WHERE id=?').get(d.origin_claim_id); extra = { returnOfOriginalReward: { claimId: c.id, originalPaymentHash: c.fiber_payment_hash, note: 'This deposit returned a reward that had been paid out over Fiber, so the reward is held in the wallet once, not twice.' } }; } }
    if (txn.kind === 'withdrawal_paid' || txn.kind === 'withdrawal_reserve' || txn.kind === 'withdrawal_release') { const w = this.db.prepare('SELECT * FROM wallet_withdrawals WHERE id=?').get(txn.ref); if (txn.kind === 'withdrawal_paid') { fiberPaymentHash = w?.fiber_payment_hash ?? null; mechanism = 'Paid out by a genuine Fiber payment to the invoice you provided.'; extra = { feeShannons: String(w?.fee_shannons ?? 0), feeNote: 'Routing fees are paid by Walk, not deducted from you.' }; } else mechanism = 'Internal reservation. Nothing was sent over Fiber at this step.'; }
    if (txn.kind === 'campaign_fund_external') { const c = this.db.prepare('SELECT funding_payment_hash FROM sponsored_challenges WHERE id=?').get(txn.ref); fiberPaymentHash = c?.funding_payment_hash ?? null; mechanism = this.db.prepare("SELECT 1 FROM faucet_requests WHERE payment_hash=? AND status='settled'").get(c?.funding_payment_hash) ? 'Campaign funded by a genuine Fiber payment from the Walk testnet faucet (a Walk-operated node).' : 'Campaign funded by a genuine Fiber payment from an outside wallet.'; }
    if (txn.kind === 'reward_paid_external') { const c = this.db.prepare('SELECT fiber_payment_hash FROM reward_claims WHERE id=?').get(txn.ref); fiberPaymentHash = c?.fiber_payment_hash ?? null; mechanism = 'Reward paid over Fiber to an external wallet.'; }
    return { ...base, mechanism, fiberPaymentHash, ...extra };
  }

  /** The ledger row for a withdrawal is its reservation. Present it by the withdrawal's real outcome so history never says "reserved" for a finished payment. */
  refineWithdrawalRow(item) {
    if (item.kind !== 'withdrawal_reserve') return item;
    const w = this.db.prepare('SELECT status FROM wallet_withdrawals WHERE id=?').get(item.ref);
    if (!w) return item;
    if (w.status === 'paid') return { ...item, kind: 'withdrawal_paid', status: 'completed' };
    if (w.status === 'failed') return { ...item, status: 'returned' };
    return { ...item, status: 'pending' };
  }

  // ---- dashboard and reconciliation ----
  async dashboard(user) {
    if (!this.isAllowed(user.id)) return { enabled: false, custody: CUSTODY_DISCLOSURE, note: this.enabled ? 'The Walk Wallet is a limited testnet experiment for authorised demonstration accounts. Your account is not on the list, and you can still claim rewards to an external Fiber wallet.' : 'The Walk Wallet is not switched on for this server. Rewards can still be claimed to an external Fiber wallet.' };
    const uid = user.id;
    const now = this.iso();
    // Dismissed requests are hidden but still monitored, so a late payment is never lost.
    for (const hidden of this.db.prepare("SELECT id FROM wallet_deposits WHERE user_id=? AND status='pending' AND dismissed_at IS NOT NULL AND expires_at>?").all(uid, now)) await this.checkDeposit(user, hidden.id).catch(() => undefined);
    const pendingDeposits = this.db.prepare("SELECT COALESCE(SUM(amount_shannons),0) s FROM wallet_deposits WHERE user_id=? AND status='pending' AND dismissed_at IS NULL AND expires_at>?").get(uid, now).s;
    const pendingWithdrawals = this.balance(`user:${uid}:withdrawing`);
    const reserved = this.db.prepare('SELECT id FROM sponsored_challenges WHERE sponsor_id=?').all(uid).reduce((sum, row) => sum + this.balance(`campaign:${row.id}:escrow`), 0n);
    const overview = this.service.rewardsOverview(user);
    const toClaim = overview.filter(r => r.state === 'claimable').map(r => ({ challengeId: r.challengeId, title: r.title, model: r.model, amountShannons: r.claimableShannons, canCreditToWallet: r.model !== 'fixed' || r.canCreditToWallet, nextAction: r.nextAction }));
    const claimRows = this.db.prepare("SELECT c.id,c.amount_shannons,c.paid_at,c.fiber_payment_hash,s.title,s.id cid FROM reward_claims c JOIN sponsored_challenges s ON s.id=c.challenge_id WHERE c.user_id=? AND c.status='paid' ORDER BY c.paid_at DESC").all(uid)
      .map(c => ({ kind: c.fiber_payment_hash ? 'reward-paid-to-external-wallet' : 'reward-credited-to-walk-wallet', recovered: Boolean(this.db.prepare('SELECT 1 FROM wallet_deposits WHERE origin_claim_id=? AND status=?').get(c.id, 'credited')), challengeId: c.cid, amountShannons: String(c.amount_shannons), title: c.title, at: c.paid_at, fiberPaymentHash: c.fiber_payment_hash ?? null, receipt: c.fiber_payment_hash ? 'Paid over Fiber to the invoice you provided. It is not held by Walk.' : 'Credited to your Walk Wallet (internal ledger entry, not a Fiber payment).' }));
    // Milestone rewards are always credited to the Walk Wallet; one history line per campaign, so nothing is counted twice.
    const milestoneRows = this.db.prepare('SELECT m.challenge_id cid,s.title,COUNT(*) n,SUM(CAST(m.amount_shannons AS INTEGER)) amount,MAX(m.created_at) at FROM milestone_claims m JOIN sponsored_challenges s ON s.id=m.challenge_id WHERE m.user_id=? GROUP BY m.challenge_id ORDER BY at DESC').all(uid)
      .map(m => ({ kind: 'reward-credited-to-walk-wallet', recovered: false, challengeId: m.cid, amountShannons: String(m.amount), title: m.title, at: m.at, fiberPaymentHash: null, receipt: m.n + (m.n === 1 ? ' milestone' : ' milestones') + ' credited to your Walk Wallet (internal ledger entry, not a Fiber payment).' }));
    const received = [...claimRows, ...milestoneRows].sort((a, b) => String(b.at).localeCompare(String(a.at)));
    const sumOf = rows => rows.reduce((t, c) => t + BigInt(c.amountShannons), 0n);
    const toWalletTotal = sumOf(received.filter(r => !r.fiberPaymentHash)); const viaFiberTotal = sumOf(received.filter(r => r.fiberPaymentHash));
    const titleFor = (kind, ref) => {
      try {
        if (kind === 'reward_credit') return this.service.getChallenge(this.db.prepare('SELECT challenge_id c FROM reward_claims WHERE id=?').get(ref).c).title;
        if (kind === 'campaign_fund' || kind === 'campaign_refund') return this.service.getChallenge(ref).title;
        if (kind.startsWith('withdrawal')) return 'Fiber testnet invoice';
        if (kind === 'deposit') return 'Fiber payment received';
      } catch { /* no description */ }
      return null;
    };
    const history = this.db.prepare(`SELECT t.id,t.kind,t.ref,t.created_at,l.delta_shannons FROM wallet_ledger l JOIN wallet_txns t ON t.id=l.txn_id WHERE l.account=? ORDER BY l.created_at DESC,l.rowid DESC LIMIT 100`).all(`user:${uid}:available`)
      .map(row => ({ id: row.id, kind: row.kind === 'deposit' && this.db.prepare('SELECT origin_claim_id o FROM wallet_deposits WHERE id=?').get(row.ref)?.o ? 'recovered_reward' : row.kind, title: row.kind === 'deposit' && this.db.prepare('SELECT origin_claim_id o FROM wallet_deposits WHERE id=?').get(row.ref)?.o ? 'Original reward returned to wallet' : titleFor(row.kind, row.ref), status: 'completed', ref: row.ref, at: row.created_at, deltaShannons: String(row.delta_shannons) }))
      .map(h => this.refineWithdrawalRow(h));
    const depositsOpen = this.db.prepare("SELECT id,amount_shannons,status,created_at,expires_at,origin_claim_id FROM wallet_deposits WHERE user_id=? AND status='pending' AND dismissed_at IS NULL AND expires_at>? ORDER BY created_at DESC").all(uid, now).map(d => ({ id: d.id, amountShannons: String(d.amount_shannons), createdAt: d.created_at, expiresAt: d.expires_at, returnOfOriginalReward: Boolean(d.origin_claim_id), payment: { phase: 'awaiting_payment', label: 'Waiting for your payment', detail: 'Pay this invoice from your own Fiber wallet. Your balance updates as soon as Walk sees the payment.', final: false } }));
    const pendingWithdrawalList = this.db.prepare("SELECT id,amount_shannons,status,created_at FROM wallet_withdrawals WHERE user_id=? AND status IN ('requested','sending','uncertain') ORDER BY created_at DESC").all(uid).map(w => ({ id: w.id, amountShannons: String(w.amount_shannons), status: w.status === 'uncertain' ? 'uncertain' : 'sending', createdAt: w.created_at, payment: paymentPhase(w.status, w.created_at) }));
    const awaitingFunding = this.db.prepare("SELECT id,title,budget_shannons,created_at FROM sponsored_challenges WHERE sponsor_id=? AND funding_status='pending'").all(uid).filter(c => new Date(c.created_at).getTime() + 86_400_000 > this.now().getTime()).map(c => ({ challengeId: c.id, title: c.title, amountShannons: c.budget_shannons, payment: { phase: 'awaiting_payment', label: 'Waiting for funding', detail: 'Fund this campaign from your wallet to open it. Until then nobody can join.', final: false } }));
    const underReview = overview.filter(r => r.state === 'awaiting_review').map(r => ({ challengeId: r.challengeId, title: r.title, amountShannons: r.next ? String(this.db.prepare('SELECT reward_shannons r FROM campaign_milestones WHERE challenge_id=? AND title=?').get(r.challengeId, r.next.title)?.r ?? r.maxShannons) : r.maxShannons }));
    return {
      pendingWithdrawals: pendingWithdrawalList, awaitingFunding, rewardsUnderReview: underReview,
      enabled: true, custody: CUSTODY_DISCLOSURE, asset: 'CKB', network: 'CKB testnet (Fiber, currency Fibt)',
      availableShannons: this.available(uid).toString(), pendingDepositShannons: String(pendingDeposits), pendingDeposits: depositsOpen, pendingWithdrawalShannons: pendingWithdrawals.toString(),
      reservedCampaignShannons: reserved.toString(), rewardsToClaim: toClaim,
      lifetimeRewardsReceivedShannons: (toWalletTotal + viaFiberTotal).toString(), rewardsToWalletShannons: toWalletTotal.toString(), rewardsViaFiberShannons: viaFiberTotal.toString(), claimableRewardsShannons: toClaim.reduce((t, r) => t + BigInt(r.amountShannons), 0n).toString(), rewards: overview, rewardsReceived: received, history,
      note: 'Available is the only spendable amount. Campaign funds and pending withdrawals are not spendable. Rewards received is history, not a balance.',
    };
  }

  /**
   * Liabilities (spendable balances, pending withdrawals, campaign-committed funds) must be covered by what Walk's node actually holds.
   * "Backing" is every non-closed channel's LOCAL balance; "outbound available" is only the local balance of ChannelReady channels.
   * Remote balance is the peer's money and is never counted. Whatever is left over is Walk's own operational liquidity.
   */
  async reconcile() {
    const sums = this.db.prepare('SELECT account,SUM(delta_shannons) b FROM wallet_ledger GROUP BY account').all();
    let userAvailable = 0n, withdrawing = 0n, escrow = 0n, external = 0n; const negativeAccounts = [];
    for (const row of sums) {
      const value = BigInt(row.b);
      if (!row.account.startsWith('external:') && value < 0n) negativeAccounts.push(row.account);
      if (row.account.endsWith(':available')) userAvailable += value;
      else if (row.account.endsWith(':withdrawing')) withdrawing += value;
      else if (row.account.endsWith(':escrow')) escrow += value;
      else if (row.account === 'external:fiber') external += value;
    }
    const liabilities = userAvailable + withdrawing + escrow;
    const balanced = liabilities + external === 0n;
    let backing = null, outbound = null;
    try {
      const channels = await this.fiber.listChannels();
      const state = c => c.state?.state_name ?? c.state;
      backing = channels.filter(c => state(c) !== 'Closed').reduce((sum, c) => sum + BigInt(c.local_balance), 0n);
      outbound = channels.filter(c => state(c) === 'ChannelReady').reduce((sum, c) => sum + BigInt(c.local_balance), 0n);
    } catch { /* node unreachable */ }
    const text = v => (v === null ? null : v.toString());
    return { liabilitiesShannons: liabilities.toString(), userAvailableShannons: userAvailable.toString(), withdrawingShannons: withdrawing.toString(), campaignEscrowShannons: escrow.toString(),
      ledgerBalanced: balanced, negativeAccounts, totalBackingShannons: text(backing), outboundAvailableShannons: text(outbound), covered: backing === null ? null : backing >= liabilities,
      operationalLiquidityShannons: backing === null ? null : (backing - liabilities).toString() };
  }

  parseAmount(value, name) {
    if (!/^\d+$/.test(String(value ?? ''))) throw bad(`Enter ${name} as whole shannons.`);
    const amount = BigInt(value);
    if (amount <= 0n || amount > MAX_AMOUNT) throw bad(`The ${name} must be between 1 shannon and 10,000 CKB.`);
    return amount;
  }
}
