import { createHmac, timingSafeEqual } from 'node:crypto';

import { fromHex } from './fiber-client.mjs';
import { transaction } from './database.mjs';
import { id } from './security.mjs';
import { paymentPhase } from './payment-state.mjs';

const HASH = /^0x[0-9a-fA-F]{64}$/;
const bad = message => Object.assign(new Error(message), { status: 400 });
const conflict = message => Object.assign(new Error(message), { status: 409 });
const tooMany = message => Object.assign(new Error(message), { status: 429 });
const CKB = 100_000_000n;
const text = value => (value === null || value === undefined ? null : value.toString());

/** Walk Fiber Faucet engine.
 *  - Pays ONLY invoices that Walk itself created (wallet deposits, campaign funding) and that its own Fiber node still reports Open.
 *  - Pays from a designated faucet node (`payer`), never from user balances or campaign escrow; the ledger is not touched here: the
 *    receiving side credits through the existing Fiber-confirmed deposit/funding paths.
 *  - A payment whose outcome is unknown is marked `uncertain` and is only ever reconciled by lookup, never sent again. */
export class WalkFaucet {
  constructor({ service, payer, nodeId = 'faucet-node', now = () => new Date(), pollMs = 1500, pollAttempts = 12, killSwitch = false, ticketSecret = 'walk-faucet-ticket' }) {
    this.ticketSecret = ticketSecret; this.service = service; this.db = service.db; this.payer = payer; this.nodeId = nodeId; this.now = now;
    this.pollMs = pollMs; this.pollAttempts = pollAttempts; this.killSwitch = killSwitch; this.hits = new Map(); this.inFlight = new Set();
  }
  iso() { return this.now().toISOString(); }
  config() {
    const c = this.db.prepare('SELECT * FROM faucet_config WHERE id=1').get();
    return { enabled: Boolean(c.enabled) && !this.killSwitch, paused: Boolean(c.paused), globalBudget: BigInt(c.global_budget_shannons), perRequestMax: BigInt(c.per_request_max_shannons), perUserTotalMax: BigInt(c.per_user_total_max_shannons), perUserDailyMax: BigInt(c.per_user_daily_max_shannons), minReserve: BigInt(c.min_reserve_shannons), cooldownSeconds: Number(c.cooldown_seconds ?? 0), killSwitch: this.killSwitch, updatedAt: c.updated_at };
  }
  setConfig(actorId, input) {
    const cur = this.db.prepare('SELECT * FROM faucet_config WHERE id=1').get();
    const num = (key, column) => { if (input[key] === undefined) return cur[column]; if (!/^\d+$/.test(String(input[key]))) throw bad(`${key} must be a whole number of shannons.`); return String(input[key]); };
    this.db.prepare('UPDATE faucet_config SET enabled=?,paused=?,global_budget_shannons=?,per_request_max_shannons=?,per_user_total_max_shannons=?,per_user_daily_max_shannons=?,min_reserve_shannons=?,cooldown_seconds=?,updated_at=?,updated_by=? WHERE id=1')
      .run(input.enabled === undefined ? cur.enabled : (input.enabled ? 1 : 0), input.paused === undefined ? cur.paused : (input.paused ? 1 : 0), num('globalBudgetShannons', 'global_budget_shannons'), num('perRequestMaxShannons', 'per_request_max_shannons'),
        num('perUserTotalMaxShannons', 'per_user_total_max_shannons'), num('perUserDailyMaxShannons', 'per_user_daily_max_shannons'), num('minReserveShannons', 'min_reserve_shannons'), input.cooldownSeconds === undefined ? (cur.cooldown_seconds ?? 0) : Math.max(0, Math.min(86400, Math.floor(Number(input.cooldownSeconds)) || 0)), this.iso(), actorId);
    return this.config();
  }
  pause(actorId, paused) { this.db.prepare('UPDATE faucet_config SET paused=?,updated_at=?,updated_by=? WHERE id=1').run(paused ? 1 : 0, this.iso(), actorId); return this.config(); }

  rateLimit(requesterHash, kind, limit, windowMs) {
    const key = `${kind}|${requesterHash}`; const cutoff = this.now().getTime() - windowMs;
    const recent = (this.hits.get(key) ?? []).filter(t => t > cutoff);
    if (recent.length >= limit) throw tooMany('Too many requests. Please wait a few minutes and try again.');
    recent.push(this.now().getTime()); this.hits.set(key, recent);
  }

  // ------------------------------------------------------------------ accounting
  spentShannons() { return BigInt(this.db.prepare("SELECT COALESCE(SUM(CAST(amount_shannons AS INTEGER)),0) s FROM faucet_requests WHERE status IN ('sending','settled','uncertain')").get().s); }
  userSpent(userId, sinceIso = null) { return BigInt(this.db.prepare(`SELECT COALESCE(SUM(CAST(amount_shannons AS INTEGER)),0) s FROM faucet_requests WHERE user_id=? AND status IN ('sending','settled','uncertain') ${sinceIso ? 'AND created_at>=?' : ''}`).get(...(sinceIso ? [userId, sinceIso] : [userId])).s); }
  /** 0 means no lifetime limit. */
  userCap(userId) { const o = this.db.prepare('SELECT total_cap_shannons c FROM faucet_allowances WHERE user_id=?').get(userId); return o ? BigInt(o.c) : this.config().perUserTotalMax; }
  userSummary(userId) { const cap = this.userCap(userId); const used = this.userSpent(userId); const day = this.dailyRemaining(userId); return { unlimited: cap === 0n, totalCapShannons: cap.toString(), usedShannons: used.toString(), remainingShannons: cap === 0n ? null : (cap > used ? cap - used : 0n).toString(), dailyRemainingShannons: day === null ? null : day.toString(), overridden: Boolean(this.db.prepare('SELECT 1 FROM faucet_allowances WHERE user_id=?').get(userId)) }; }
  dailyRemaining(userId) { const max = this.config().perUserDailyMax; if (max === 0n) return null; const used = this.userSpent(userId, new Date(this.now().getTime() - 86_400_000).toISOString()); return max > used ? max - used : 0n; }
  lastRequestAt(userId) { return this.db.prepare("SELECT MAX(created_at) t FROM faucet_requests WHERE user_id=? AND status IN ('sending','settled','uncertain')").get(userId).t; }
  setUserAllowance(actorId, userId, capShannons, note) {
    if (!/^\d+$/.test(String(capShannons))) throw bad('The faucet allowance must be a whole number of shannons.');
    this.db.prepare('INSERT INTO faucet_allowances (user_id,total_cap_shannons,note,set_by,updated_at) VALUES (?,?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET total_cap_shannons=excluded.total_cap_shannons,note=excluded.note,set_by=excluded.set_by,updated_at=excluded.updated_at')
      .run(userId, String(capShannons), String(note ?? '').slice(0, 200), actorId, this.iso());
    return this.userSummary(userId);
  }
  async payerLiquidity() {
    try {
      const channels = await this.payer.listChannels(); const state = c => c.state?.state_name ?? c.state;
      return channels.filter(c => state(c) === 'ChannelReady').reduce((sum, c) => sum + BigInt(c.local_balance), 0n);
    } catch { return null; }
  }
  async snapshot() {
    const config = this.config(); const spent = this.spentShannons(); const liquidity = await this.payerLiquidity();
    const count = status => this.db.prepare('SELECT COUNT(*) c FROM faucet_requests WHERE status=?').get(status).c;
    return { enabled: config.enabled, paused: config.paused, killSwitch: config.killSwitch, globalBudgetShannons: config.globalBudget.toString(), spentShannons: spent.toString(), remainingBudgetShannons: (config.globalBudget > spent ? config.globalBudget - spent : 0n).toString(),
      perRequestMaxShannons: config.perRequestMax.toString(), perUserTotalMaxShannons: config.perUserTotalMax.toString(), perUserDailyMaxShannons: config.perUserDailyMax.toString(), minReserveShannons: config.minReserve.toString(),
      payerLiquidityShannons: text(liquidity), usableLiquidityShannons: liquidity === null ? null : text(liquidity > config.minReserve ? liquidity - config.minReserve : 0n), cooldownSeconds: config.cooldownSeconds, pendingShannons: this.unsettledShannons().toString(), recipients: this.db.prepare("SELECT COUNT(DISTINCT user_id) c FROM faucet_requests WHERE status='settled'").get().c, requests: { settled: count('settled'), failed: count('failed'), sending: count('sending'), uncertain: count('uncertain') }, uncertainRequests: count('uncertain') };
  }

  // ------------------------------------------------------------------ invoice checks
  parseFields(parsed) {
    const invoice = parsed?.invoice; if (!invoice) throw bad('We could not read that invoice. Check that you copied all of it.');
    const hash = invoice.data?.payment_hash; if (!HASH.test(String(hash))) throw bad('That invoice has no valid payment hash.');
    const amount = invoice.amount ? BigInt(fromHex(invoice.amount)) : 0n;
    const timestamp = invoice.data?.timestamp ? Number(fromHex(invoice.data.timestamp)) : 0;
    const expiryAttr = (invoice.data?.attrs ?? []).find(a => a.expiry_time); const expiry = expiryAttr ? Number(fromHex(expiryAttr.expiry_time)) : 3600;
    return { currency: invoice.currency, amount, hash, expiresAt: timestamp ? new Date(timestamp + expiry * 1000).toISOString() : null, destination: invoice.data?.attrs?.find(a => a.payee_public_key)?.payee_public_key ?? null };
  }
  /** Reads an invoice and says whether the faucet may pay it, with every reason in plain words. Never moves money. */
  async decode(invoiceText, { requesterHash = 'anon', requestedAmount = null, ticket = null } = {}) {
    this.rateLimit(requesterHash, 'decode', 20, 60_000);
    const invoice = String(invoiceText ?? '').trim();
    if (invoice.length < 20 || invoice.length > 4000 || /\s/.test(invoice)) throw bad('Paste the full Fiber invoice (it starts with fibt).');
    if (/^fibb/i.test(invoice)) throw bad('That is a mainnet Fiber invoice. This faucet only pays testnet invoices (they start with fibt).');
    if (!/^fibt/i.test(invoice)) throw bad('That does not look like a Fiber invoice. Testnet invoices start with fibt.');
    let parsed; try { parsed = await this.service.fiber.parseInvoice(invoice); } catch { throw bad('We could not read that invoice. Check that you copied all of it.'); }
    const f = this.parseFields(parsed);
    const problems = []; let record = null; let decodedLiquidity = null; const ticketOk = this.verifyTicket(ticket, f.hash);
    const config = this.config();
    if (f.currency !== 'Fibt' || this.service.rewardNetwork !== 'testnet') problems.push('The faucet pays CKB testnet invoices only (currency Fibt).');
    if (f.amount <= 0n) problems.push('The invoice has no amount. Generate one in Walk with a fixed amount.');
    if (requestedAmount !== null && requestedAmount !== undefined && String(requestedAmount) !== '' && BigInt(requestedAmount) !== f.amount) problems.push('The amount you entered does not match the invoice. The invoice amount is what would be paid.');
    if (f.expiresAt && f.expiresAt <= new Date(this.now().getTime() + 120_000).toISOString()) problems.push('This invoice has expired or is about to. Generate a new one in Walk.');
    const own = await this.service.isOwnNodeInvoice(f.hash).catch(() => false);
    if (!own) problems.push('This invoice was not created by Walk, so the faucet will not pay it. Generate a deposit invoice inside Walk.');
    let status = null; if (own) { try { status = (await this.service.fiber.getInvoice(f.hash)).status; } catch { problems.push('Walk could not check this invoice right now. Try again shortly.'); } }
    if (status && status !== 'Open') problems.push(status === 'Paid' ? 'This invoice has already been paid.' : `This invoice is ${String(status).toLowerCase()} and cannot be paid.`);
    const deposit = this.db.prepare("SELECT id,user_id,amount_shannons,status,expires_at,origin_claim_id FROM wallet_deposits WHERE payment_hash=?").get(f.hash);
    const campaign = deposit ? null : this.db.prepare('SELECT id,sponsor_id user_id,budget_shannons amount,funding_status,status FROM sponsored_challenges WHERE funding_payment_hash=?').get(f.hash);
    if (deposit) {
      record = { kind: 'wallet_deposit', refId: deposit.id, userId: deposit.user_id, amount: BigInt(deposit.amount_shannons) };
      if (deposit.origin_claim_id) problems.push('This is a reward-return invoice, not a deposit. The faucet does not pay it.');
      if (deposit.status !== 'pending') problems.push('This deposit request is no longer open.');
      if (!this.service.admin?.access.can(deposit.user_id, 'faucet')) problems.push('This account is not approved for the testnet wallet.');
    } else if (campaign) {
      record = { kind: 'campaign_funding', refId: campaign.id, userId: campaign.user_id, amount: BigInt(campaign.amount) };
      if (campaign.funding_status !== 'pending') problems.push('This campaign is already funded or closed.');
      if (!this.service.admin?.access.can(campaign.user_id, 'sponsor') || !this.service.admin?.access.can(campaign.user_id, 'faucet')) problems.push('This account is not an approved sponsor.');
    } else if (own) problems.push('Walk has no deposit or campaign request for this invoice.');
    if (record && record.amount !== f.amount) problems.push('The invoice amount does not match the Walk request. The faucet will not pay it.');
    if (record) {
      const spent = this.spentShannons(); const userUsed = this.userSpent(record.userId); const dayUsed = this.userSpent(record.userId, new Date(this.now().getTime() - 86_400_000).toISOString()); const cap = this.userCap(record.userId);
      if (this.killSwitch) problems.push('The faucet is switched off by the operator.');
      else if (!config.enabled) problems.push('The faucet is not open yet.');
      else if (config.paused) problems.push('The faucet is paused. Please try again later.');
      if (config.perRequestMax > 0n && f.amount > config.perRequestMax) problems.push(`The maximum per request is ${Number(config.perRequestMax / CKB)} CKB.`);
      if (config.perUserDailyMax > 0n && dayUsed + f.amount > config.perUserDailyMax) problems.push('This account has reached its daily faucet limit. Try again tomorrow.');
      if (cap > 0n && userUsed + f.amount > cap) problems.push('This account has used its testnet CKB allowance.');
      const last = this.lastRequestAt(record.userId);
      if (config.cooldownSeconds > 0 && last && new Date(last).getTime() + config.cooldownSeconds * 1000 > this.now().getTime()) problems.push(`Please wait ${Math.ceil((new Date(last).getTime() + config.cooldownSeconds * 1000 - this.now().getTime()) / 1000)} seconds before the next request.`);
      if (this.service.admin?.access.settings().faucetRequireTicket && !ticketOk) problems.push('To keep everyone\'s testnet allowance safe, open the faucet from inside Walk: Wallet, then Deposit, then Get testnet CKB. If you do not see that button, update Walk to the latest version from the download page first.');
      if (spent + f.amount > config.globalBudget) problems.push('The faucet budget is used up for now.');
      const liquidity = await this.payerLiquidity(); decodedLiquidity = liquidity;
      if (liquidity === null) problems.push('The faucet could not check its balance right now. Try again shortly.');
      else if (liquidity < f.amount + config.minReserve) problems.push('The faucet is temporarily out of liquidity.');
    }
    const existingRow = this.db.prepare('SELECT status,attempts FROM faucet_requests WHERE payment_hash=?').get(f.hash);
    // A definite failure (nothing was sent) may be retried a few times; every other state blocks a second payment.
    const existing = existingRow && !(existingRow.status === 'failed' && existingRow.attempts < 3) ? existingRow : null;
    const summary = record ? this.userSummary(record.userId) : null;
    return { invoiceKind: record?.kind ?? null, amountShannons: f.amount.toString(), currency: f.currency, network: 'CKB testnet (Fiber)', asset: 'CKB (testnet)', expiresAt: f.expiresAt, paymentHash: f.hash, destinationOk: own,
      existingRequest: existing?.status ?? null, allowance: summary ? { remainingShannons: summary.remainingShannons, totalShannons: summary.totalCapShannons, unlimited: summary.unlimited, dailyRemainingShannons: summary.dailyRemainingShannons } : null, faucetRemainingShannons: (config.globalBudget > this.spentShannons() ? config.globalBudget - this.spentShannons() : 0n).toString(),
      viaApp: ticketOk, _liquidity: decodedLiquidity, canRequest: problems.length === 0 && !existing, problems: existing ? [`A faucet request for this invoice already exists (${existing.status}).`, ...problems] : problems, _record: record };
  }
  publicDecode(decoded) { const { _record, _liquidity, ...rest } = decoded; return rest; }
  /** Payments sent or in doubt whose effect may not yet show in the node's channel balance. */
  unsettledShannons() { return BigInt(this.db.prepare("SELECT COALESCE(SUM(CAST(amount_shannons AS INTEGER)),0) s FROM faucet_requests WHERE status IN ('sending','uncertain')").get().s); }

  // ------------------------------------------------------------------ the one operation that moves testnet funds
  async request(invoiceText, { requesterHash = 'anon', requestedAmount = null, ticket = null } = {}) {
    this.rateLimit(requesterHash, 'request', Number(process.env.WALK_FAUCET_REQUEST_LIMIT) || 3, 10 * 60_000);
    const decoded = await this.decode(invoiceText, { requesterHash: `${requesterHash}-r`, requestedAmount, ticket });
    const via = decoded.viaApp ? 'app' : 'pasted';
    const { _record: record, paymentHash, _liquidity: liquidity } = decoded;
    // Idempotency: a request for this invoice already exists -> report it; never send again.
    const existing = this.db.prepare('SELECT * FROM faucet_requests WHERE payment_hash=?').get(paymentHash);
    if (existing && !(existing.status === 'failed' && existing.attempts < 3)) return { ...this.receipt(existing), idempotent: true };
    if (!decoded.canRequest || !record) throw bad(decoded.problems[0] ?? 'This invoice cannot be paid by the faucet.');
    if (this.inFlight.has(paymentHash)) throw conflict('This invoice is already being paid.');
    this.inFlight.add(paymentHash);
    try {
      let requestId = existing?.id ?? id('fct');
      try {
        transaction(this.db, () => {   // re-check limits and reserve atomically so two concurrent requests cannot both pass
          const row = this.db.prepare('SELECT status,attempts FROM faucet_requests WHERE payment_hash=?').get(paymentHash);
          if (row && !(row.status === 'failed' && row.attempts < 3)) throw conflict('A faucet request for this invoice already exists.');
          const config = this.config();
          if (this.spentShannons() + BigInt(decoded.amountShannons) > config.globalBudget) throw conflict('The faucet budget is used up for now.');
          // The protected reserve must survive simultaneous requests: count payments still in flight against the liquidity we read.
          if (liquidity === null || liquidity - this.unsettledShannons() < BigInt(decoded.amountShannons) + config.minReserve) throw conflict('The faucet is temporarily out of liquidity.');
          const cap = this.userCap(record.userId);
          if (cap > 0n && this.userSpent(record.userId) + BigInt(decoded.amountShannons) > cap) throw conflict('This account has used its testnet CKB allowance.');
          if (row) this.db.prepare("UPDATE faucet_requests SET status='sending',attempts=attempts+1,detail=NULL,updated_at=? WHERE id=?").run(this.iso(), requestId);
          else this.db.prepare("INSERT INTO faucet_requests (id,user_id,ref_kind,ref_id,payment_hash,amount_shannons,status,attempts,requester_hash,created_at,updated_at) VALUES (?,?,?,?,?,?,'sending',1,?,?,?)")
            .run(requestId, record.userId, record.kind, record.refId, paymentHash, decoded.amountShannons, requesterHash, this.iso(), this.iso());
          this.db.prepare('UPDATE faucet_requests SET via=? WHERE id=?').run(via, requestId);
        });
      } catch (error) { if (/UNIQUE/i.test(error.message)) throw conflict('A faucet request for this invoice already exists.'); throw error; }
      this.service.audit(record.userId, 'faucet.requested', 'faucet_request', requestId, { amount: decoded.amountShannons, kind: record.kind, paymentHash });
      let outcome = 'uncertain', detail = null;
      try {
        const sent = await this.payer.sendPayment(String(invoiceText).trim());
        outcome = this.classify(sent?.status); detail = sent?.status ?? null;
      } catch (error) {
        // A definite refusal from the node (RPC error object) means nothing was sent. A transport failure/timeout is UNKNOWN and must never be retried blindly.
        outcome = error.rpc ? 'failed' : 'uncertain'; detail = String(error.message).slice(0, 200);
      }
      if (outcome === 'uncertain') outcome = await this.poll(paymentHash);
      this.finish(requestId, outcome, detail);
      this.service.audit(record.userId, `faucet.${outcome}`, 'faucet_request', requestId, { paymentHash });
      return this.receipt(this.db.prepare('SELECT * FROM faucet_requests WHERE id=?').get(requestId));
    } finally { this.inFlight.delete(paymentHash); }
  }
  classify(status) { return status === 'Success' ? 'settled' : status === 'Failed' ? 'failed' : 'uncertain'; }
  async poll(paymentHash) {
    for (let i = 0; i < this.pollAttempts; i += 1) {
      await new Promise(resolve => setTimeout(resolve, this.pollMs));
      try { const payment = await this.payer.getPayment(paymentHash); const outcome = this.classify(payment?.status); if (outcome !== 'uncertain') return outcome; } catch { /* keep waiting; lookup only */ }
    }
    return 'uncertain';
  }
  finish(requestId, status, detail) {
    this.db.prepare('UPDATE faucet_requests SET status=?,detail=?,updated_at=?,settled_at=? WHERE id=?').run(status, detail, this.iso(), status === 'settled' ? this.iso() : null, requestId);
  }
  receipt(row) {
    return { requestId: row.id, status: row.status, amountShannons: row.amount_shannons, paymentHash: row.payment_hash, payment: paymentPhase(row.status === 'settled' ? 'settled' : row.status, row.created_at), kind: row.ref_kind, createdAt: row.created_at, settledAt: row.settled_at ?? null,
      message: row.status === 'settled' ? 'Sent over Fiber. Your Walk Wallet is credited once Walk sees the payment, usually within seconds.' : row.status === 'uncertain' ? 'The payment is still being confirmed. It will not be sent twice. Check back shortly.' : row.status === 'failed' ? 'The payment did not go through. No funds were sent. You can request again.' : 'Sending…' };
  }
  /** Looks up payments whose outcome was unknown. Lookup only: it can settle or fail a row, never send. A "failed" row is only trusted when the node says Failed. */
  async reconcile() {
    const rows = this.db.prepare("SELECT * FROM faucet_requests WHERE status IN ('uncertain','sending')").all(); let settled = 0, failed = 0, still = 0;
    for (const row of rows) {
      try { const payment = await this.payer.getPayment(row.payment_hash); const outcome = this.classify(payment?.status); if (outcome === 'uncertain') { still += 1; continue; } this.finish(row.id, outcome, payment?.status); outcome === 'settled' ? settled += 1 : failed += 1; }
      catch { still += 1; }
    }
    return { checked: rows.length, settled, failed, stillUncertain: still };
  }
  /** Ownership proof: Walk (signed in) mints a short-lived ticket for one deposit; the faucet page receives it in the URL fragment. */
  mintTicket(userId, paymentHash, ttlMs = 30 * 60_000) {
    const exp = this.now().getTime() + ttlMs; const body = `${userId}.${paymentHash}.${exp}`;
    return `${exp}.${createHmac('sha256', this.ticketSecret).update(body).digest('hex').slice(0, 32)}.${Buffer.from(userId).toString('base64url')}`;
  }
  verifyTicket(ticket, paymentHash) {
    if (!ticket || typeof ticket !== 'string') return false;
    const [exp, mac, who] = ticket.split('.'); if (!exp || !mac || !who) return false;
    const userId = Buffer.from(who, 'base64url').toString(); if (Number(exp) < this.now().getTime()) return false;
    const expected = createHmac('sha256', this.ticketSecret).update(`${userId}.${paymentHash}.${exp}`).digest('hex').slice(0, 32);
    try { if (!timingSafeEqual(Buffer.from(mac), Buffer.from(expected))) return false; } catch { return false; }
    const owner = this.db.prepare('SELECT user_id FROM wallet_deposits WHERE payment_hash=? UNION SELECT sponsor_id FROM sponsored_challenges WHERE funding_payment_hash=?').get(paymentHash, paymentHash);
    return Boolean(owner && Object.values(owner)[0] === userId);
  }
  history(userId, limit = 20) { return this.db.prepare('SELECT id,ref_kind,amount_shannons,status,via,created_at,settled_at FROM faucet_requests WHERE user_id=? ORDER BY created_at DESC LIMIT ?').all(userId, limit).map(r => ({ id: r.id, kind: r.ref_kind, amountShannons: r.amount_shannons, status: r.status, via: r.via, createdAt: r.created_at, settledAt: r.settled_at })); }
  /** What a proposed configuration would mean, before it is saved. Never writes. */
  async preview(patch) {
    const cur = this.config(); const num = (k, v) => (patch[k] === undefined ? v : BigInt(String(patch[k])));
    const next = { globalBudget: num('globalBudgetShannons', cur.globalBudget), perRequestMax: num('perRequestMaxShannons', cur.perRequestMax), perUserDailyMax: num('perUserDailyMaxShannons', cur.perUserDailyMax), perUserTotalMax: num('perUserTotalMaxShannons', cur.perUserTotalMax), minReserve: num('minReserveShannons', cur.minReserve) };
    const spent = this.spentShannons(); const liquidity = await this.payerLiquidity(); const warnings = [];
    const usable = liquidity === null ? null : (liquidity > next.minReserve ? liquidity - next.minReserve : 0n);
    const remaining = next.globalBudget > spent ? next.globalBudget - spent : 0n;
    if (liquidity === null) warnings.push('The sending node could not be read, so liquidity is unknown.');
    else { if (next.minReserve >= liquidity) warnings.push('The protected reserve is at or above the node balance: the faucet could not send anything.'); if (remaining > usable) warnings.push('The remaining budget is larger than the usable liquidity, so the faucet will stop at the liquidity limit before the budget runs out.'); }
    if (next.perRequestMax > 0n && next.globalBudget > 0n && next.perRequestMax > next.globalBudget) warnings.push('The per-request maximum is larger than the whole budget.');
    return { liquidityShannons: text(liquidity), usableLiquidityShannons: text(usable), spentShannons: spent.toString(), remainingBudgetShannons: remaining.toString(), requestsAtMax: next.perRequestMax > 0n ? (remaining / next.perRequestMax).toString() : null, effectiveSpendableShannons: usable === null ? null : (remaining < usable ? remaining : usable).toString(), warnings, next: Object.fromEntries(Object.entries(next).map(([k, v]) => [k, v.toString()])) };
  }
  /** Public status for the receipt page. */
  status(paymentHash) {
    if (!HASH.test(String(paymentHash))) throw bad('Invalid payment hash.');
    const row = this.db.prepare('SELECT * FROM faucet_requests WHERE payment_hash=?').get(paymentHash);
    return row ? this.receipt(row) : { status: 'none' };
  }
}
