import { existsSync, readdirSync, statSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { resolve } from 'node:path';

import { metrics } from './analytics.mjs';
import { paymentPhase } from './payment-state.mjs';

const DAY = 86_400_000;
const humanize = action => String(action).replace(/[._]/g, ' ').replace(/^\w/, c => c.toUpperCase());
const bi = v => { try { return BigInt(v ?? 0); } catch { return 0n; } };
const like = q => `%${String(q ?? '').trim().toLowerCase().replace(/[%_]/g, '')}%`;
const notFound = message => Object.assign(new Error(message), { status: 404 });

/** Read models for Walk Admin. Reads only; every figure comes from a table, and event-derived figures are labelled as such. */
export class AdminViews {
  constructor(admin) { this.admin = admin; this.service = admin.service; this.db = admin.db; }
  now() { return this.admin.now(); }
  one(sql, ...p) { return this.db.prepare(sql).get(...p); }
  count(sql, ...p) { return this.one(sql, ...p).c; }
  rangeStart(range) {
    const d = new Date(this.now()); d.setUTCHours(0, 0, 0, 0);
    if (range === 'all') return null;
    if (range === 'today') return d;
    return new Date(d.getTime() - (range === '30d' ? 29 : 6) * DAY);
  }
  series(sql, days) {
    const today = new Date(this.now()); today.setUTCHours(0, 0, 0, 0);
    const rows = new Map(this.db.prepare(sql).all(new Date(today.getTime() - (days - 1) * DAY).toISOString()).map(r => [r.d, r.v]));
    return Array.from({ length: days }, (_, i) => { const date = new Date(today.getTime() - (days - 1 - i) * DAY).toISOString().slice(0, 10); return { date, value: rows.get(date) ?? 0 }; });
  }
  cohortSql(alias = 'u') { return `COALESCE((SELECT cohort FROM user_cohorts c WHERE c.user_id=${alias}.id),'unclassified')`; }
  returningUsers() {
    return this.count("SELECT COUNT(*) c FROM (SELECT COALESCE(user_id,install_id) k FROM analytics_events WHERE name IN ('app_open','screen_view') GROUP BY k HAVING COUNT(DISTINCT substr(ts,1,10))>=2)");
  }

  // ---------------------------------------------------------------- period, cohort and chart helpers
  /** { since, hourly, buckets } for a range. "all" starts at the first account or event. */
  period(range) {
    const now = this.now(); const today = new Date(now); today.setUTCHours(0, 0, 0, 0);
    if (range === 'today') return { range, since: today.toISOString(), hourly: true, buckets: 24, label: 'today (UTC)' };
    if (range === '30d') return { range, since: new Date(today.getTime() - 29 * DAY).toISOString(), hourly: false, buckets: 30, label: 'the last 30 days' };
    if (range === 'all') {
      const first = this.one('SELECT MIN(t) t FROM (SELECT MIN(created_at) t FROM users UNION ALL SELECT MIN(ts) FROM analytics_events)').t ?? today.toISOString();
      const days = Math.min(90, Math.max(7, Math.ceil((today.getTime() - new Date(first).setUTCHours(0, 0, 0, 0)) / DAY) + 1));
      return { range: 'all', since: '0000', hourly: false, buckets: days, label: 'all time', chartSince: new Date(today.getTime() - (days - 1) * DAY).toISOString() };
    }
    return { range: '7d', since: new Date(today.getTime() - 6 * DAY).toISOString(), hourly: false, buckets: 7, label: 'the last 7 days' };
  }
  /** SQL that limits a user-id column to one cohort (or to independent users). */
  cohortClause(cohort, column) {
    if (!cohort) return { sql: '', params: [] };
    const set = cohort === 'independent' ? ['independent_tester', 'ordinary_user'] : [cohort];
    return { sql: ` AND ${column} IN (SELECT u.id FROM users u WHERE ${this.cohortSql('u')} IN (${set.map(() => '?').join(',')}))`, params: set };
  }
  trend(table, column, p, { where = '', params = [], distinctOf = null, cohort = '', userColumn = 'user_id' } = {}) {
    const len = p.hourly ? 13 : 10; const cc = this.cohortClause(cohort, userColumn); const since = p.chartSince ?? p.since;
    const value = distinctOf ? `COUNT(DISTINCT ${distinctOf})` : 'COUNT(*)';
    const rows = this.db.prepare(`SELECT substr(${column},1,${len}) b, ${value} v FROM ${table} WHERE ${column}>=? ${where}${cc.sql} GROUP BY b`).all(since, ...params, ...cc.params);
    const map = new Map(rows.map(r => [r.b, r.v])); const start = new Date(since); const first = p.hourly ? start.getTime() : new Date(start).setUTCHours(0, 0, 0, 0); const out = [];
    for (let i = 0; i < p.buckets; i += 1) { const d = new Date(first + i * (p.hourly ? 3_600_000 : DAY)); const iso = d.toISOString(); const key = iso.slice(0, len); out.push({ key, label: p.hourly ? `${iso.slice(11, 13)}:00` : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }), value: map.get(key) ?? 0 }); }
    return out;
  }
  /** Honest description of what product-event tracking covers. */
  coverage(m) {
    const began = m.trackingBegan ?? null; const days = m.daysTracked ?? 0;
    return { trackingBegan: began, daysTracked: days, text: began ? `Usage tracking began ${began.slice(0, 10)} (${days} day${days === 1 ? '' : 's'} ago) and only app versions that send events are counted. Earlier activity is not reconstructed, so zero can mean "not measured".` : 'Usage tracking has not recorded any event yet, so activity is not measured.', dauOk: Boolean(began), wauComplete: days >= 7, mauComplete: days >= 30 };
  }

  // ---------------------------------------------------------------- overview
  overview(range = '7d', cohort = '') {
    const p = this.period(range); const since = p.since; const m = metrics(this.db, this.now()); const cov = this.coverage(m); const tracked = cov.dauOk;
    const today = this.now().toISOString().slice(0, 10);
    const uc = (col, c = cohort) => this.cohortClause(c, col); const n = (sql, params = [], col = null) => { const cc = col ? uc(col) : { sql: '', params: [] }; return this.count(sql + cc.sql, ...params, ...cc.params); };
    const cohortCounts = Object.fromEntries(this.db.prepare(`SELECT ${this.cohortSql('u')} k, COUNT(*) c FROM users u GROUP BY k`).all().map(r => [r.k, r.c]));
    const sum = (sql, params = [], col = null) => { const cc = col ? uc(col) : { sql: '', params: [] }; const r = this.one(sql + cc.sql, ...params, ...cc.params); return { s: String(r.s ?? 0), c: r.c }; };
    const activeIn = (from, col = 'user_id') => { const cc = uc(col); return this.count(`SELECT COUNT(DISTINCT COALESCE(user_id,install_id)) c FROM analytics_events WHERE name IN ('app_open','screen_view') AND ts>=?${cc.sql}`, from, ...cc.params); };
    const iso = ms => new Date(this.now().getTime() - ms).toISOString();
    // Health Connect: Walk can only see it when steps were shared, evidence was submitted or a device was linked.
    const hcUsers = `SELECT user_id FROM social_daily_steps UNION SELECT user_id FROM testnet_demo_activity_evidence UNION SELECT user_id FROM verified_activity`;
    const completedAttempts = `SELECT challenge_id, user_id, MIN(at) at FROM (SELECT challenge_id,user_id,created_at at FROM reward_claims WHERE status='paid' UNION ALL SELECT challenge_id,user_id,created_at FROM milestone_claims UNION ALL SELECT challenge_id,user_id,COALESCE(reviewed_at,created_at) FROM testnet_demo_activity_evidence WHERE status='approved') GROUP BY challenge_id, user_id`;
    const rewards = sum("SELECT COALESCE(SUM(CAST(amount_shannons AS INTEGER)),0) s, COUNT(*) c FROM reward_claims WHERE status='paid' AND created_at>=?", [since], 'user_id');
    const rewardsAll = sum("SELECT COALESCE(SUM(CAST(amount_shannons AS INTEGER)),0) s, COUNT(*) c FROM reward_claims WHERE status='paid'", [], 'user_id');
    const fundedAll = sum("SELECT COALESCE(SUM(CAST(budget_shannons AS INTEGER)),0) s, COUNT(*) c FROM sponsored_challenges WHERE funding_status='confirmed'", [], 'sponsor_id');
    const fundedIn = sum("SELECT COALESCE(SUM(CAST(budget_shannons AS INTEGER)),0) s, COUNT(*) c FROM sponsored_challenges WHERE funding_status='confirmed' AND created_at>=?", [since], 'sponsor_id');
    const dep = sum("SELECT COALESCE(SUM(CAST(amount_shannons AS INTEGER)),0) s, COUNT(*) c FROM wallet_deposits WHERE status='credited' AND credited_at>=?", [since], 'user_id');
    const wd = sum("SELECT COALESCE(SUM(CAST(amount_shannons AS INTEGER)),0) s, COUNT(*) c FROM wallet_withdrawals WHERE status='paid' AND created_at>=?", [since], 'user_id');
    const fq = sum("SELECT COALESCE(SUM(CAST(amount_shannons AS INTEGER)),0) s, COUNT(*) c FROM faucet_requests WHERE status='settled' AND created_at>=?", [since], 'user_id');
    const internalRewards = this.count("SELECT COUNT(*) c FROM wallet_txns WHERE kind='reward_credit' AND created_at>=?", since);
    const act = tracked ? activeIn(since) : null;
    return {
      range: p.range, label: p.label, cohort, generatedAt: this.now().toISOString(), since: p.since === '0000' ? null : p.since, coverage: cov,
      people: { total: n('SELECT COUNT(*) c FROM users WHERE 1=1', [], 'id'), newInRange: n('SELECT COUNT(*) c FROM users WHERE created_at>=?', [since], 'id'), byCohort: cohortCounts, independent: (cohortCounts.independent_tester ?? 0) + (cohortCounts.ordinary_user ?? 0), unclassified: cohortCounts.unclassified ?? 0 },
      active: { dau: tracked ? activeIn(iso(DAY)) : null, wau: tracked ? activeIn(iso(7 * DAY)) : null, mau: tracked ? activeIn(iso(30 * DAY)) : null, inPeriod: act, returning: tracked ? this.returningUsers() : null },
      health: { synced: this.count(`SELECT COUNT(*) c FROM (${hcUsers})${this.cohortClause(cohort, 'user_id').sql.replace(' AND user_id IN', ' WHERE user_id IN')}`, ...this.cohortClause(cohort, 'user_id').params), deviceLinked: n('SELECT COUNT(DISTINCT user_id) c FROM social_device_links WHERE 1=1', [], 'user_id'), eventsConnected: tracked ? this.count('SELECT COUNT(DISTINCT COALESCE(user_id,install_id)) c FROM analytics_events WHERE name=?', 'health_connect_connected') : null },
      communities: { total: n('SELECT COUNT(*) c FROM communities WHERE 1=1', [], 'owner_id'), newInRange: n('SELECT COUNT(*) c FROM communities WHERE created_at>=?', [since], 'owner_id'), memberships: n('SELECT COUNT(*) c FROM community_memberships WHERE 1=1', [], 'user_id'), newMemberships: n('SELECT COUNT(*) c FROM community_memberships WHERE joined_at>=?', [since], 'user_id') },
      challenges: {
        communityActive: n("SELECT COUNT(*) c FROM free_challenges WHERE status='active' AND starts_on<=? AND ends_on>=?", [today, today], 'creator_id'), communityEnded: n('SELECT COUNT(*) c FROM free_challenges WHERE ends_on<?', [today], 'creator_id'),
        sponsoredActive: n("SELECT COUNT(*) c FROM sponsored_challenges WHERE status='active' AND funding_status='confirmed' AND closed_at IS NULL AND starts_on<=? AND ends_on>=?", [today, today], 'sponsor_id'),
        campaignsClosed: n('SELECT COUNT(*) c FROM sponsored_challenges WHERE closed_at IS NOT NULL OR ends_on<?', [today], 'sponsor_id'),
        participantsJoined: n('SELECT COUNT(*) c FROM challenge_participations WHERE joined_at>=?', [since], 'user_id'),
        completedAttempts: this.count(`SELECT COUNT(*) c FROM (${completedAttempts}) WHERE at>=?${uc('user_id').sql}`, since, ...uc('user_id').params), completedAttemptsAll: this.count(`SELECT COUNT(*) c FROM (${completedAttempts}) WHERE 1=1${uc('user_id').sql}`, ...uc('user_id').params),
      },
      campaigns: { total: n('SELECT COUNT(*) c FROM sponsored_challenges WHERE 1=1', [], 'sponsor_id'), funded: fundedAll.c, fundedShannons: fundedAll.s, fundedInRange: fundedIn.c, fundedInRangeShannons: fundedIn.s, rewardsPaidShannons: rewardsAll.s, rewardsPaidCount: rewardsAll.c, rewardsInRangeShannons: rewards.s, rewardsInRangeCount: rewards.c, pendingReviews: n("SELECT COUNT(*) c FROM testnet_demo_activity_evidence WHERE status='pending'", [], 'user_id') },
      money: { depositsShannons: dep.s, deposits: dep.c, withdrawalsShannons: wd.s, withdrawals: wd.c, faucetShannons: fq.s, faucetDistributions: fq.c, rails: { fiber: 'Deposits, withdrawals, faucet payments and direct reward payments are Fiber payments.', internal: `${internalRewards} reward credit(s) in this period went to a Walk wallet balance: internal ledger accounting, not a Fiber payment.` } },
      feedback: { open: this.count("SELECT COUNT(*) c FROM feedback f LEFT JOIN feedback_triage t ON t.feedback_id=f.id WHERE COALESCE(t.state,'open')='open'"), total: this.count('SELECT COUNT(*) c FROM feedback'), newInRange: this.count('SELECT COUNT(*) c FROM feedback WHERE created_at>=?', since) },
      availability: this.availability(),
      downloads: { requests: this.count('SELECT COUNT(*) c FROM download_requests WHERE ts>=?', since), total: m.acquisition?.downloadRequests ?? 0, note: 'Download requests are link visits, not installs. Walk cannot see installs.' },
      trends: {
        registrations: this.trend('users', 'created_at', p, { cohort, userColumn: 'id' }),
        activeUsers: tracked ? this.trend('analytics_events', 'ts', p, { where: "AND name IN ('app_open','screen_view')", distinctOf: 'COALESCE(user_id,install_id)', cohort }) : null,
        faucet: this.trend('faucet_requests', 'created_at', p, { where: "AND status='settled'", cohort }),
      },
      recent: this.recentActivity(10),
    };
  }
  recentActivity(limit = 15) {
    const a = this.db.prepare('SELECT a.action,a.created_at ts,u.handle who FROM audit_events a LEFT JOIN users u ON u.id=a.actor_id ORDER BY a.created_at DESC LIMIT ?').all(limit).map(r => ({ ts: r.ts, text: humanize(r.action), who: r.who ?? null, kind: 'app' }));
    const b = this.db.prepare('SELECT a.action,a.created_at ts,u.handle who,a.outcome FROM admin_audit a LEFT JOIN users u ON u.id=a.actor_id ORDER BY a.created_at DESC LIMIT ?').all(limit).map(r => ({ ts: r.ts, text: humanize(r.action) + (r.outcome === 'denied' ? ' (denied)' : ''), who: r.who ?? 'host', kind: 'admin' }));
    return [...a, ...b].sort((x, y) => y.ts.localeCompare(x.ts)).slice(0, limit);
  }

  // ---------------------------------------------------------------- users
  lastActivity(userId) {
    return this.one('SELECT MAX(t) t FROM (SELECT MAX(created_at) t FROM sessions WHERE user_id=? UNION ALL SELECT MAX(ts) FROM analytics_events WHERE user_id=? UNION ALL SELECT MAX(reported_at) FROM social_daily_steps WHERE user_id=?)', userId, userId, userId).t;
  }
  users({ q = '', cohort = '', permission = '' } = {}) {
    const rows = this.db.prepare(`SELECT u.*, ${this.cohortSql('u')} cohort FROM users u WHERE lower(u.handle) LIKE ? OR lower(u.display_name) LIKE ? OR lower(u.email) LIKE ? ORDER BY u.created_at DESC LIMIT 300`).all(like(q), like(q), like(q));
    const users = rows.filter(r => !cohort || r.cohort === cohort || (cohort === 'independent' && ['independent_tester', 'ordinary_user'].includes(r.cohort))).map(r => {
      const perms = this.admin.access.all(r.id);
      return { id: r.id, handle: r.handle, displayName: r.display_name, emailMasked: this.admin.mask(r.email), createdAt: r.created_at, lastActivity: this.lastActivity(r.id), cohort: r.cohort, status: Object.values(perms).some(p => p.source === 'restricted') ? 'restricted' : 'active', can: Object.fromEntries(Object.entries(perms).map(([k, v]) => [k, v.allowed])) };
    }).filter(u => !permission || u.can[permission]);
    return { users };
  }
  user(userId) {
    const u = this.one(`SELECT u.*, ${this.cohortSql('u')} cohort FROM users u WHERE u.id=?`, userId);
    if (!u) throw notFound('User not found.');
    const w = this.service.wallet; const perms = this.admin.access.all(userId);
    const camps = this.db.prepare('SELECT id,title,budget_shannons,funding_status,status FROM sponsored_challenges WHERE sponsor_id=? ORDER BY created_at DESC').all(userId);
    const earned = this.one("SELECT COALESCE(SUM(CAST(amount_shannons AS INTEGER)),0) s, COUNT(*) c FROM reward_claims WHERE user_id=? AND status='paid'", userId);
    const faucet = this.admin.faucet;
    return {
      id: u.id, handle: u.handle, displayName: u.display_name, emailMasked: this.admin.mask(u.email), createdAt: u.created_at, lastActivity: this.lastActivity(userId), cohort: u.cohort,
      status: Object.values(perms).some(p => p.source === 'restricted') ? 'restricted' : 'active', permissions: perms, roles: [...this.admin.rolesOf(userId)],
      restrictions: this.db.prepare('SELECT capability,reason,created_at FROM user_restrictions WHERE user_id=? AND lifted_at IS NULL').all(userId),
      communities: this.db.prepare('SELECT c.id,c.name,m.role FROM community_memberships m JOIN communities c ON c.id=m.community_id WHERE m.user_id=?').all(userId),
      friends: this.count("SELECT COUNT(*) c FROM friendships WHERE status='accepted' AND (requester_id=? OR addressee_id=?)", userId, userId),
      challenges: { free: this.count('SELECT COUNT(*) c FROM free_challenge_participants WHERE user_id=?', userId), sponsoredJoined: this.count('SELECT COUNT(*) c FROM challenge_participations WHERE user_id=?', userId) },
      campaigns: camps.map(c => ({ id: c.id, title: c.title, budgetShannons: String(c.budget_shannons), funding: c.funding_status, status: c.status })),
      wallet: perms.wallet.allowed ? this.walletOf(userId) : null,
      rewards: { earnedShannons: String(earned.s), claims: earned.c },
      deposits: this.db.prepare('SELECT id,amount_shannons a,status,created_at,credited_at FROM wallet_deposits WHERE user_id=? ORDER BY created_at DESC LIMIT 10').all(userId).map(d => ({ id: d.id, amountShannons: String(d.a), status: d.status, createdAt: d.created_at, creditedAt: d.credited_at })),
      withdrawals: this.db.prepare('SELECT id,amount_shannons a,status,created_at FROM wallet_withdrawals WHERE user_id=? ORDER BY created_at DESC LIMIT 10').all(userId).map(d => ({ id: d.id, amountShannons: String(d.a), status: d.status, createdAt: d.created_at })),
      faucet: faucet ? { ...faucet.userSummary(userId), history: faucet.history(userId, 10) } : null,
      sponsorGrant: this.one('SELECT cap_mode,budget_cap_shannons,allocated_shannons,revoked_at FROM sponsor_grants WHERE user_id=?', userId) ?? null,
      allowanceHistory: this.db.prepare('SELECT kind,before_cap,after_cap,before_mode,after_mode,reason,created_at FROM sponsor_allowance_events WHERE user_id=? ORDER BY created_at DESC LIMIT 10').all(userId),
    };
  }
  walletOf(userId) {
    const bal = account => this.one('SELECT COALESCE(SUM(CAST(delta_shannons AS INTEGER)),0) s FROM wallet_ledger WHERE account=?', account).s;
    const escrow = this.db.prepare('SELECT id FROM sponsored_challenges WHERE sponsor_id=?').all(userId).reduce((sum, c) => sum + bi(bal(`campaign:${c.id}:escrow`)), 0n);
    return { availableShannons: String(bal(`user:${userId}:available`)), inCampaignsShannons: escrow.toString(), withdrawingShannons: String(bal(`user:${userId}:withdrawing`)) };
  }

  // ---------------------------------------------------------------- campaigns
  campaignRow(s) {
    const today = this.now().toISOString().slice(0, 10);
    const state = s.funding_status === 'pending' ? 'awaiting funding' : s.status === 'cancelled' ? 'cancelled' : s.closed_at ? 'closed' : s.ends_on < today ? 'ended' : s.starts_on > today ? 'upcoming' : 'active';
    return { id: s.id, title: s.title, organizer: s.handle, state, funding: s.funding_status, budgetShannons: String(s.budget_shannons), paidShannons: String(s.paid_shannons ?? 0), rewardPerUserShannons: String(s.reward_per_user), startsOn: s.starts_on, endsOn: s.ends_on, participants: this.count('SELECT COUNT(*) c FROM challenge_participations WHERE challenge_id=?', s.id), pendingReviews: this.count("SELECT COUNT(*) c FROM testnet_demo_activity_evidence WHERE challenge_id=? AND status='pending'", s.id) };
  }
  campaigns({ q = '', status = '' } = {}) {
    const rows = this.db.prepare('SELECT s.*, u.handle FROM sponsored_challenges s JOIN users u ON u.id=s.sponsor_id WHERE lower(s.title) LIKE ? OR lower(u.handle) LIKE ? ORDER BY s.created_at DESC LIMIT 200').all(like(q), like(q));
    return { campaigns: rows.map(s => this.campaignRow(s)).filter(c => !status || c.state === status) };
  }
  campaign(id) {
    const s = this.one('SELECT s.*, u.handle FROM sponsored_challenges s JOIN users u ON u.id=s.sponsor_id WHERE s.id=?', id);
    if (!s) throw notFound('Campaign not found.');
    const escrow = bi(this.one('SELECT COALESCE(SUM(CAST(delta_shannons AS INTEGER)),0) s FROM wallet_ledger WHERE account=?', `campaign:${id}:escrow`).s);
    const reserved = this.one('SELECT COALESCE(SUM(CAST(reserved_shannons AS INTEGER)-CAST(claimed_shannons AS INTEGER)-CAST(released_shannons AS INTEGER)),0) s FROM reward_places WHERE challenge_id=?', id).s;
    const ev = status => this.count('SELECT COUNT(*) c FROM testnet_demo_activity_evidence WHERE challenge_id=? AND status=?', id, status);
    const reward = bi(s.reward_per_user);
    return {
      ...this.campaignRow(s), description: s.description, targetSteps: s.target_steps, claimDeadline: s.claim_deadline, closedAt: s.closed_at, createdAt: s.created_at,
      rewardModel: s.milestone_mode ? 'Milestones' : s.allocation_mode ? `Allocation: ${s.allocation_mode}` : 'Fixed reward per participant',
      capacity: s.max_rewarded ?? (reward > 0n ? String(bi(s.budget_shannons) / reward) : null), reservedShannons: String(reserved), escrowRemainingShannons: escrow.toString(), refundableShannons: s.closed_at ? escrow.toString() : '0',
      milestones: this.db.prepare('SELECT idx,title,target_steps,reward_shannons FROM campaign_milestones WHERE challenge_id=? ORDER BY idx').all(id),
      evidence: { pending: ev('pending'), approved: ev('approved'), rejected: ev('rejected') },
      claims: this.db.prepare('SELECT c.id,u.handle,c.amount_shannons,c.status,c.created_at,c.paid_at,c.fiber_payment_hash FROM reward_claims c JOIN users u ON u.id=c.user_id WHERE c.challenge_id=? ORDER BY c.created_at DESC').all(id).map(c => ({ id: c.id, who: c.handle, amountShannons: String(c.amount_shannons), status: c.status, createdAt: c.created_at, paidAt: c.paid_at, paidVia: c.fiber_payment_hash ? 'Fiber payment' : 'Walk wallet credit' })),
      participantsList: this.db.prepare('SELECT u.handle,p.joined_at FROM challenge_participations p JOIN users u ON u.id=p.user_id WHERE p.challenge_id=? ORDER BY p.joined_at').all(id),
      fundingPaymentHash: s.funding_payment_hash,
    };
  }

  // ---------------------------------------------------------------- money
  async money() {
    const rec = await this.service.wallet.reconcile();
    const sum = sql => String(this.one(sql).s);
    const reserved = this.one('SELECT COALESCE(SUM(CAST(reserved_shannons AS INTEGER)-CAST(claimed_shannons AS INTEGER)-CAST(released_shannons AS INTEGER)),0) s FROM reward_places').s;
    const uncertain = {
      rewards: this.count("SELECT COUNT(*) c FROM reward_claims WHERE send_attempted=1 AND status NOT IN ('paid','failed')"),
      withdrawals: this.count("SELECT COUNT(*) c FROM wallet_withdrawals WHERE send_attempted=1 AND status NOT IN ('paid','failed')"),
      faucet: this.count("SELECT COUNT(*) c FROM faucet_requests WHERE status IN ('uncertain','sending')"),
    };
    const warnings = [];
    if (rec.ledgerBalanced === false) warnings.push('The ledger does not balance. Stop and investigate before any payment.');
    if (rec.covered === false) warnings.push('Fiber backing is below wallet liabilities.');
    if (uncertain.rewards + uncertain.withdrawals + uncertain.faucet) warnings.push('Some payments have an uncertain outcome. They are looked up, never resent.');
    return {
      reconciliation: rec,
      userMoney: { description: 'Held for people in Walk wallets', shannons: String(rec.userAvailableShannons ?? rec.liabilitiesShannons ?? 0) },
      campaignMoney: { escrowShannons: String(rec.campaignEscrowShannons ?? 0), reservedRewardsShannons: String(reserved) },
      flows: {
        depositsShannons: sum("SELECT COALESCE(SUM(CAST(amount_shannons AS INTEGER)),0) s FROM wallet_deposits WHERE status='credited'"),
        withdrawalsShannons: sum("SELECT COALESCE(SUM(CAST(amount_shannons AS INTEGER)),0) s FROM wallet_withdrawals WHERE status='paid'"),
        rewardsPaidShannons: sum("SELECT COALESCE(SUM(CAST(amount_shannons AS INTEGER)),0) s FROM reward_claims WHERE status='paid'"),
        campaignFundingShannons: sum("SELECT COALESCE(SUM(CAST(budget_shannons AS INTEGER)),0) s FROM sponsored_challenges WHERE funding_status='confirmed'"),
        faucetShannons: sum("SELECT COALESCE(SUM(CAST(amount_shannons AS INTEGER)),0) s FROM faucet_requests WHERE status='settled'"),
      },
      uncertain, warnings,
    };
  }
  payments({ kind = '' } = {}) {
    const items = [];
    const push = (type, rows) => rows.forEach(d => items.push({ type, id: d.id, who: d.handle, amountShannons: String(d.a), status: d.status, at: d.at, hash: d.h ?? null }));
    push('deposit', this.db.prepare('SELECT d.id,d.amount_shannons a,d.status,d.created_at at,d.payment_hash h,u.handle FROM wallet_deposits d JOIN users u ON u.id=d.user_id ORDER BY d.created_at DESC LIMIT 100').all());
    push('withdrawal', this.db.prepare('SELECT d.id,d.amount_shannons a,d.status,d.created_at at,d.payment_hash h,u.handle FROM wallet_withdrawals d JOIN users u ON u.id=d.user_id ORDER BY d.created_at DESC LIMIT 100').all());
    push('reward', this.db.prepare('SELECT c.id,c.amount_shannons a,c.status,c.created_at at,c.fiber_payment_hash h,u.handle FROM reward_claims c JOIN users u ON u.id=c.user_id ORDER BY c.created_at DESC LIMIT 100').all());
    push('campaign funding', this.db.prepare('SELECT s.id,s.budget_shannons a,s.funding_status status,s.created_at at,s.funding_payment_hash h,u.handle FROM sponsored_challenges s JOIN users u ON u.id=s.sponsor_id ORDER BY s.created_at DESC LIMIT 100').all());
    push('faucet', this.db.prepare('SELECT f.id,f.amount_shannons a,f.status,f.created_at at,f.payment_hash h,u.handle FROM faucet_requests f JOIN users u ON u.id=f.user_id ORDER BY f.created_at DESC LIMIT 100').all());
    return { payments: items.filter(i => !kind || i.type === kind).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 200) };
  }
  payment(type, id) {
    const table = { deposit: 'wallet_deposits', withdrawal: 'wallet_withdrawals', reward: 'reward_claims', faucet: 'faucet_requests', 'campaign funding': 'sponsored_challenges' }[type];
    if (!table) throw Object.assign(new Error('Unknown payment type.'), { status: 400 });
    const row = this.one(`SELECT * FROM ${table} WHERE id=?`, id);
    if (!row) throw notFound('Payment not found.');
    const hash = row.payment_hash ?? row.funding_payment_hash ?? row.fiber_payment_hash ?? null;
    const ledger = this.db.prepare('SELECT t.kind,t.created_at at,l.account,l.delta_shannons d FROM wallet_txns t JOIN wallet_ledger l ON l.txn_id=t.id WHERE t.ref=? ORDER BY t.created_at,l.id').all(id)
      .map(e => ({ kind: e.kind, at: e.at, account: e.account.replace(/user:usr_[0-9a-f-]+/i, 'a user').replace(/^external:fiber$/, 'Fiber network'), deltaShannons: String(e.d) }));
    const faucet = hash && type !== 'faucet' ? this.one('SELECT id,status,via,created_at,settled_at FROM faucet_requests WHERE payment_hash=?', hash) : null;
    const timeline = []; const add = (at, text) => { if (at) timeline.push({ at, text }); };
    if (type === 'deposit') { add(row.created_at, 'Deposit invoice created by Walk'); if (faucet) { add(faucet.created_at, `Faucet accepted the request (${faucet.via === 'app' ? 'opened from Walk' : 'invoice pasted'})`); add(faucet.settled_at, 'Faucet payment settled over Fiber'); } add(row.credited_at, 'Walk confirmed the Fiber payment and credited the wallet'); if (row.status === 'expired') add(row.expires_at, 'Invoice expired unpaid'); }
    if (type === 'faucet') { add(row.created_at, 'Request accepted'); add(row.settled_at, `Final status: ${row.status}`); }
    if (type === 'withdrawal') { add(row.created_at, 'Withdrawal requested, funds reserved'); add(row.settled_at, `Final status: ${row.status}`); }
    if (type === 'reward') { add(row.created_at, 'Reward claimed'); add(row.paid_at, 'Reward paid'); }
    if (type === 'campaign funding') add(row.created_at, 'Funding invoice created');
    timeline.sort((a, b) => a.at.localeCompare(b.at));
    return { type, id, status: row.status ?? row.funding_status, amountShannons: String(row.amount_shannons ?? row.budget_shannons), paymentHash: hash, faucetRequest: faucet, timeline, ledger, evidence: hash ? 'A Fiber payment hash exists for this record.' : 'No Fiber payment: this is an internal Walk ledger entry only.' };
  }

  // ---------------------------------------------------------------- reviews
  reviews({ status = '' } = {}) {
    const rows = this.db.prepare('SELECT e.id,e.status,e.total_steps,e.created_at,e.reviewed_at,s.title,u.handle who,r.handle reviewer FROM testnet_demo_activity_evidence e JOIN sponsored_challenges s ON s.id=e.challenge_id JOIN users u ON u.id=e.user_id LEFT JOIN users r ON r.id=e.reviewed_by ORDER BY e.created_at DESC LIMIT 200').all();
    return { reviews: rows.filter(r => !status || r.status === status).map(r => ({ id: r.id, status: r.status, campaign: r.title, participant: r.who, reviewer: r.reviewer, steps: r.total_steps, submittedAt: r.created_at, reviewedAt: r.reviewed_at, ageHours: Math.round((this.now().getTime() - new Date(r.created_at).getTime()) / 3_600_000) })), note: 'There is no separate dispute workflow yet: a participant can re-submit rejected evidence.' };
  }

  // ---------------------------------------------------------------- analytics
  analytics(range = '30d', cohort = '') {
    const p = this.period(range); const since = p.since; const m = metrics(this.db, this.now()); const cov = this.coverage(m); const tracked = cov.dauOk;
    const cc = col => this.cohortClause(cohort, col); const cnt = (sql, params = [], col = null) => { const c = col ? cc(col) : { sql: '', params: [] }; return this.count(sql + c.sql, ...params, ...c.params); };
    const evDistinct = name => { if (!tracked) return null; const c = cc('user_id'); return this.count(`SELECT COUNT(DISTINCT COALESCE(user_id,install_id)) c FROM analytics_events WHERE name=? AND ts>=?${c.sql}`, name, since, ...c.params); };
    const evCount = name => { if (!tracked) return null; const c = cc('user_id'); return this.count(`SELECT COUNT(*) c FROM analytics_events WHERE name=? AND ts>=?${c.sql}`, name, since, ...c.params); };
    const step = (label, value, source, note) => ({ label, value, source, note: value === null ? 'Not measured: no events have been collected yet.' : note ?? null });
    const funnel = steps => steps.map((s, i) => ({ ...s, ofPrevious: i > 0 && s.value !== null && steps[i - 1].value ? Math.round((s.value / steps[i - 1].value) * 100) : null }));
    const hcUsers = 'SELECT user_id FROM social_daily_steps UNION SELECT user_id FROM testnet_demo_activity_evidence UNION SELECT user_id FROM verified_activity';
    const hcc = cc('user_id');
    const joined = this.count(`SELECT COUNT(*) c FROM (SELECT user_id FROM free_challenge_participants UNION SELECT user_id FROM challenge_participations) WHERE 1=1${hcc.sql}`, ...hcc.params);
    const completed = this.count(`SELECT COUNT(DISTINCT user_id) c FROM (SELECT user_id FROM reward_claims WHERE status='paid' UNION SELECT user_id FROM milestone_claims UNION SELECT user_id FROM testnet_demo_activity_evidence WHERE status='approved') WHERE 1=1${hcc.sql}`, ...hcc.params);
    const screens = tracked ? this.db.prepare(`SELECT json_extract(props_json,'$.screen') s, COUNT(*) c, COUNT(DISTINCT COALESCE(user_id,install_id)) p FROM analytics_events WHERE name='screen_view' AND ts>=?${cc('user_id').sql} GROUP BY s ORDER BY c DESC LIMIT 12`).all(since, ...cc('user_id').params) : [];
    const activeSeries = tracked ? this.trend('analytics_events', 'ts', p, { where: "AND name IN ('app_open','screen_view')", distinctOf: 'COALESCE(user_id,install_id)', cohort }) : null;
    return {
      range: p.range, label: p.label, cohort, coverage: cov, trackingBegan: cov.trackingBegan,
      definitions: {
        'Active': 'A person (account or install) who opened the app or a screen. Background polling and server requests are never counted.',
        'Returning': 'Active on two or more different days since tracking began.',
        'Download requests': 'Visits to the download link. Walk cannot see installs, so this is not an install count.',
        'Download requests by source': 'Links from a campaign page carry an opaque code (c- plus part of the campaign id). It tells which campaign page led to a download request, never who the person is.',
        'Funnels': 'Each step counts distinct people. "database" steps use records that pre-date tracking; "events" steps exist only since tracking began, so early event funnels look smaller than reality.',
        'Health Connect connected': 'Walk sees Health Connect only when a person shares steps, submits activity evidence or links a device. People using it only on their own phone are invisible until the app reports "health_connect_connected" (instrumented from this release).',
        'Completed attempts': 'A person who earned something in a sponsored challenge: a paid reward, a claimed milestone or approved evidence. Different from a closed campaign.',
        'Cohort filter': 'Filters account-linked figures. Anonymous installs (no account yet) are excluded while a cohort is selected.',
      },
      acquisition: { bySource: this.db.prepare("SELECT COALESCE(NULLIF(source,''),'direct') s, COUNT(*) c FROM download_requests WHERE ts>=? GROUP BY s ORDER BY c DESC LIMIT 12").all(since).map(r => ({ source: r.s, requests: r.c })), downloadRequests: this.count('SELECT COUNT(*) c FROM download_requests WHERE ts>=?', since), registrations: cnt('SELECT COUNT(*) c FROM users WHERE created_at>=?', [since], 'id') },
      funnels: [
        { name: 'Getting started', steps: funnel([step('Registered', cnt('SELECT COUNT(*) c FROM users WHERE 1=1', [], 'id'), 'database'), step('Health Connect data reached Walk', this.count(`SELECT COUNT(*) c FROM (${hcUsers}) WHERE 1=1${hcc.sql}`, ...hcc.params), 'database', 'Steps shared, evidence submitted or activity verified.'), step('Joined a challenge', joined, 'database'), step('Earned something in a challenge', completed, 'database')]) },
        { name: 'Wallet and funding', steps: funnel([step('Opened the wallet', evDistinct('wallet_opened'), 'events'), step('Created a deposit invoice', cnt('SELECT COUNT(DISTINCT user_id) c FROM wallet_deposits WHERE 1=1', [], 'user_id'), 'database'), step('Deposit received', cnt("SELECT COUNT(DISTINCT user_id) c FROM wallet_deposits WHERE status='credited'", [], 'user_id'), 'database'), step('Funded a campaign', cnt("SELECT COUNT(DISTINCT sponsor_id) c FROM sponsored_challenges WHERE funding_status='confirmed'", [], 'sponsor_id'), 'database'), step('Reward claimed', cnt('SELECT COUNT(DISTINCT user_id) c FROM reward_claims WHERE 1=1', [], 'user_id'), 'database')]) },
        { name: 'Campaign link to participation', steps: funnel([step('Public campaign page opened', evCount('campaign_public_viewed'), 'events', 'Page views by people (known link-preview robots are excluded). Visits, not distinct people: visitors are anonymous.'), step('Download requested from a campaign page', this.count("SELECT COUNT(*) c FROM download_requests WHERE ts>=? AND source LIKE 'c-%'", since), 'database', 'Requests to the download link, not installs.'), step('Opened a campaign in the app without an account', evDistinct('guest_campaign_viewed'), 'events'), step('Created an account', evDistinct('account_created'), 'events'), step('Returned to the campaign after signing up', evDistinct('campaign_intent_restored'), 'events'), step('Joined a challenge (all time)', joined, 'database', 'From records, so it includes people who joined before tracking began.'), step('Earned something in a challenge (all time)', completed, 'database')]) },
        { name: 'Sharing (attempts, not deliveries)', steps: funnel([step('Opened a share preview', evDistinct('share_preview_opened'), 'events'), step('Started a share or save', evDistinct('share_initiated'), 'events', 'Android does not say whether a shared picture was sent or seen, so this is an attempt count only.')]) },
        { name: 'Onboarding (events)', steps: funnel([step('Opened the app', evDistinct('app_open'), 'events'), step('Created an account', evDistinct('account_created'), 'events'), step('Connected Health Connect', evDistinct('health_connect_connected'), 'events'), step('First sync', evDistinct('first_sync'), 'events'), step('Joined a challenge', evDistinct('challenge_joined'), 'events')]) },
      ],
      engagement: { dau: tracked ? this.activeSince(1, cohort) : null, wau: tracked ? this.activeSince(7, cohort) : null, mau: tracked ? this.activeSince(30, cohort) : null, returning: tracked ? this.returningUsers() : null, retention: m.engagement?.retentionD1 ? { d1: m.engagement.retentionD1, d7: m.engagement.retentionD7, d30: m.engagement.retentionD30 } : null },
      activeSeries,
      features: screens.map(r => ({ screen: r.s, views: r.c, people: r.p })),
      reliability: { apiErrors: evCount('api_error'), syncFailures: evCount('sync_failed'), bugReports: this.count("SELECT COUNT(*) c FROM feedback WHERE category='bug' AND created_at>=?", since) },
      community: { communitiesCreated: cnt('SELECT COUNT(*) c FROM communities WHERE created_at>=?', [since], 'owner_id'), memberships: cnt('SELECT COUNT(*) c FROM community_memberships WHERE joined_at>=?', [since], 'user_id'), friendships: cnt("SELECT COUNT(*) c FROM friendships WHERE status='accepted' AND created_at>=?", [since], 'requester_id') },
      money: { receivedTestnet: cnt("SELECT COUNT(DISTINCT user_id) c FROM faucet_requests WHERE status='settled' AND created_at>=?", [since], 'user_id'), fundedCampaigns: cnt("SELECT COUNT(*) c FROM sponsored_challenges WHERE funding_status='confirmed' AND created_at>=?", [since], 'sponsor_id'), rewardClaims: cnt('SELECT COUNT(*) c FROM reward_claims WHERE created_at>=?', [since], 'user_id') },
    };
  }
  activeSince(days, cohort) { const c = this.cohortClause(cohort, 'user_id'); return this.count(`SELECT COUNT(DISTINCT COALESCE(user_id,install_id)) c FROM analytics_events WHERE name IN ('app_open','screen_view') AND ts>=?${c.sql}`, new Date(this.now().getTime() - days * DAY).toISOString(), ...c.params); }

  // ---------------------------------------------------------------- adoption and genuine Fiber activity
  /**
   * Honest adoption numbers. Every account is put in one of three groups: founder/team (founder_owner, team_member, internal_tester),
   * synthetic (test accounts) or external (independent_tester, ordinary_user, and anyone not yet classified: a new person who registers is external until set otherwise).
   * Nothing synthetic or founder-owned is ever counted as adoption.
   */
  adoption() {
    const groupOf = new Map();
    for (const u of this.db.prepare(`SELECT u.id, u.created_at, ${this.cohortSql('u')} cohort FROM users u`).all()) {
      groupOf.set(u.id, { created: u.created_at, cohort: u.cohort, group: ['founder_owner', 'team_member', 'internal_tester'].includes(u.cohort) ? 'founder' : u.cohort === 'assisted_tester' ? 'assisted' : u.cohort === 'synthetic' ? 'synthetic' : 'external' });
    }
    const groups = ['external', 'founder', 'assisted', 'synthetic'];
    const g = id => groupOf.get(id)?.group ?? 'external';
    const externalIds = [...groupOf].filter(([, v]) => v.group === 'external').map(([id]) => id);
    const days = new Map(); // user -> Set of days the app was opened
    for (const r of this.db.prepare("SELECT user_id u, substr(ts,1,10) d FROM analytics_events WHERE user_id IS NOT NULL AND name IN ('app_open','screen_view') GROUP BY user_id, substr(ts,1,10)").all()) {
      if (!days.has(r.u)) days.set(r.u, new Set()); days.get(r.u).add(r.d);
    }
    const dist = { oneDay: 0, twoDays: 0, threeDays: 0, fourPlusDays: 0, neverOpenedSinceTracking: 0 };
    for (const id of externalIds) { const n = days.get(id)?.size ?? 0; if (n >= 4) dist.fourPlusDays += 1; else if (n === 3) dist.threeDays += 1; else if (n === 2) dist.twoDays += 1; else if (n === 1) dist.oneDay += 1; else dist.neverOpenedSinceTracking += 1; }
    const activated = new Set([...this.db.prepare('SELECT user_id FROM social_daily_steps UNION SELECT user_id FROM testnet_demo_activity_evidence UNION SELECT user_id FROM verified_activity').all().map(r => r.user_id)]);
    const hc = new Set(this.db.prepare("SELECT DISTINCT user_id FROM analytics_events WHERE name='health_connect_connected' AND user_id IS NOT NULL").all().map(r => r.user_id));
    const dayKey = n => new Date(this.now().getTime() - n * DAY).toISOString().slice(0, 10);
    const dailyActive = Array.from({ length: 14 }, (_, i) => { const d = dayKey(13 - i); return { day: d, externalPeople: externalIds.filter(id => days.get(id)?.has(d)).length }; });
    const countBy = (rows, key = 'user_id') => Object.fromEntries(groups.map(gr => { const mine = rows.filter(r => g(r[key]) === gr); return [gr, { count: mine.length, shannons: mine.reduce((t, r) => t + BigInt(r.amount ?? 0), 0n).toString(), people: new Set(mine.map(r => r[key])).size }]; }));
    const faucetHashes = new Set(this.db.prepare("SELECT payment_hash h FROM faucet_requests WHERE status='settled'").all().map(r => r.h));
    const deposits = this.db.prepare("SELECT user_id, amount_shannons amount, payment_hash FROM wallet_deposits WHERE status='credited'").all().filter(r => !faucetHashes.has(r.payment_hash));
    const withdrawals = this.db.prepare("SELECT user_id, amount_shannons amount FROM wallet_withdrawals WHERE status='paid'").all();
    const withdrawalsFailed = this.db.prepare("SELECT user_id, amount_shannons amount FROM wallet_withdrawals WHERE status IN ('failed','released','rejected')").all();
    const payouts = this.db.prepare("SELECT user_id, amount_shannons amount FROM reward_claims WHERE status='paid' AND fiber_payment_hash IS NOT NULL").all();
    const payoutsFailed = this.db.prepare("SELECT user_id, amount_shannons amount FROM reward_claims WHERE status='failed'").all();
    const funding = this.db.prepare("SELECT s.sponsor_id user_id, s.budget_shannons amount FROM wallet_txns t JOIN sponsored_challenges s ON s.id=t.ref WHERE t.kind='campaign_fund_external'").all();
    const faucet = this.db.prepare("SELECT user_id, amount_shannons amount FROM faucet_requests WHERE status='settled'").all();
    const faucetFailed = this.db.prepare("SELECT user_id, amount_shannons amount FROM faucet_requests WHERE status='failed'").all();
    const fiber = { deposits: countBy(deposits), withdrawals: countBy(withdrawals), directRewardPayouts: countBy(payouts), campaignFundingThroughFiber: countBy(funding), faucetPayments: countBy(faucet), failed: { withdrawals: countBy(withdrawalsFailed), directRewardPayouts: countBy(payoutsFailed), faucetPayments: countBy(faucetFailed) } };
    const all = [deposits, withdrawals, payouts, funding]; // faucet payments are listed apart: they are Walk paying the user, not user activity
    const genuine = all.flat().filter(r => g(r.user_id) === 'external');
    const volume = genuine.reduce((t, r) => t + BigInt(r.amount ?? 0), 0n);
    return {
      definitions: {
        'External': 'Accounts classified independent_tester or ordinary_user, plus anyone not yet classified. A newly registered person is external until you set another cohort in Users.',
        'Founder': 'founder_owner, team_member and internal_tester cohorts. Never counted as adoption.',
        'Synthetic': 'Test accounts used for verification. Never counted as adoption.',
        'Assisted': 'Real people who used Walk with the founder\u2019s help or on the founder\u2019s device. Shown apart: not independent adoption, and not founder or synthetic either. Set only with evidence.',
        'Mirror clicks': 'Clicks on the Google Drive backup link. A click is not a download: what Google serves afterwards is invisible to Walk.',
        'Versions': 'App version and build are reported by 1.4.10 and later, so older installs show as unknown.',
        'Active days': 'Distinct calendar days on which the account opened the app or a screen, counted since analytics began (UTC). Background polling is not counted.',
        'Fiber': 'Deposits, withdrawals, direct reward payouts, campaign funding by invoice and faucet payments are Fiber payments. Internal Wallet credits (a reward credited to the Walk Wallet, funding a campaign from the Wallet) are not Fiber transactions and are not counted here.',
        'Faucet': 'Faucet payments are Walk sending test CKB to a person. They are shown on their own and never added to payment volume or user activity.',
        'Receiving nodes': 'Walk does not store the destination node of a payment, so unique external receiving nodes cannot be measured yet.',
      },
      groups: { external: externalIds.length, founder: [...groupOf].filter(([, v]) => v.group === 'founder').length, assisted: [...groupOf].filter(([, v]) => v.group === 'assisted').length, synthetic: [...groupOf].filter(([, v]) => v.group === 'synthetic').length },
      mirrorClicks: { total: this.count('SELECT COUNT(*) c FROM mirror_clicks'), last7d: this.count('SELECT COUNT(*) c FROM mirror_clicks WHERE ts>=?', new Date(this.now().getTime() - 7 * DAY).toISOString()), note: 'Clicks only; never counted as downloads.' },
      versions: this.db.prepare("SELECT COALESCE(app_version,'unknown') version, build, COUNT(DISTINCT COALESCE(install_id,user_id)) installs, MAX(ts) lastSeen FROM analytics_events WHERE name='app_open' GROUP BY 1,2 ORDER BY lastSeen DESC").all(),
      onboarding: Object.fromEntries(['first_launch', 'registration_started', 'account_created', 'goal_set', 'health_connect_permission', 'health_connect_connected', 'onboarding_completed', 'first_sync'].map(n => [n, this.count('SELECT COUNT(DISTINCT COALESCE(install_id,user_id)) c FROM analytics_events WHERE name=?', n)])),
      syncReasons: this.db.prepare('SELECT kind, outcome, reason, COUNT(*) n, COUNT(DISTINCT user_id) people, MAX(ts) last FROM sync_diagnostics GROUP BY 1,2,3 ORDER BY n DESC').all(),
      payments: this.paymentReconciliation(),
      downloadRequests: { total: this.count('SELECT COUNT(*) c FROM download_requests'), last7d: this.count('SELECT COUNT(*) c FROM download_requests WHERE ts>=?', new Date(this.now().getTime() - 7 * DAY).toISOString()) },
      availability: this.availability(),
      goal: { people: 15, distinctDays: 4, reached: dist.fourPlusDays },
      activeDays: dist,
      conversion: { registered: externalIds.length, connectedHealthConnect: externalIds.filter(id => hc.has(id)).length, recordedActivity: externalIds.filter(id => activated.has(id)).length, returned: externalIds.filter(id => (days.get(id)?.size ?? 0) >= 2).length },
      dailyActive,
      fiber,
      genuineExternalFiber: { payments: genuine.length, volumeShannons: volume.toString(), people: new Set(genuine.map(r => r.user_id)).size },
      sponsors: { external: new Set(this.db.prepare('SELECT sponsor_id id FROM sponsored_challenges').all().map(r => r.id).filter(id => g(id) === 'external')).size },
    };
  }

  /**
   * Every payment Walk tracks, in four plain states: reconciled (settled and recorded), pending (in flight, within the normal window), uncertain (outcome not yet
   * established after 3 minutes: Walk keeps checking Fiber and never resends) and failed (nothing moved). Deposit requests nobody paid are 'closed', not failures.
   * Read-only. Lists only payments that need attention, with amounts and ages, never invoices or hashes.
   */
  /** Last 24 hours of the independent availability monitor (its own database). Null when the monitor has not run. */
  availability() {
    const file = resolve(import.meta.dirname, '..', 'runtime', 'availability.sqlite');
    if (!existsSync(file)) return null;
    let db;
    try {
      db = new DatabaseSync(file, { readOnly: true });
      const since = new Date(this.now().getTime() - DAY).toISOString();
      const s = db.prepare('SELECT COUNT(*) n, SUM(public_ok=1) up, MAX(ts) last FROM samples WHERE ts>=?').get(since);
      const episodes = db.prepare('SELECT kind, cause, started_at startedAt, ended_at endedAt FROM episodes WHERE COALESCE(ended_at, ?)>=? ORDER BY started_at DESC LIMIT 20').all(since, since);
      const minutes = {}; for (const e of episodes) { const end = e.endedAt ? Date.parse(e.endedAt) : this.now().getTime(); minutes[e.cause] = (minutes[e.cause] ?? 0) + Math.max(0, Math.round((end - Math.max(Date.parse(e.startedAt), this.now().getTime() - DAY)) / 60000)); }
      return { samples: s.n, publicUpPercent: s.n ? Math.round((1000 * s.up) / s.n) / 10 : null, lastSample: s.last, minutesByCause: minutes, episodes };
    } catch { return null; } finally { try { db?.close(); } catch { /* ignore */ } }
  }

  paymentReconciliation() {
    const nowMs = this.now().getTime();
    const rows = [];
    for (const r of this.db.prepare('SELECT id,amount_shannons a,status,created_at,fiber_payment_hash h FROM wallet_withdrawals').all()) rows.push({ kind: 'withdrawal', id: r.id, status: r.status, createdAt: r.created_at, amount: r.a, fiber: Boolean(r.h) });
    for (const r of this.db.prepare('SELECT id,amount_shannons a,status,created_at,fiber_payment_hash h FROM reward_claims').all()) rows.push({ kind: r.h ? 'reward_payout' : 'reward_credit', id: r.id, status: r.status, createdAt: r.created_at, amount: r.a, fiber: Boolean(r.h) });
    for (const r of this.db.prepare('SELECT id,amount_shannons a,status,created_at,expires_at FROM wallet_deposits WHERE dismissed_at IS NULL OR status<>\'expired\'').all()) rows.push({ kind: 'deposit', id: r.id, status: r.status === 'requested' && r.expires_at && Date.parse(r.expires_at) < nowMs ? 'expired' : r.status, createdAt: r.created_at, amount: r.a, fiber: true });
    for (const r of this.db.prepare('SELECT id,amount_shannons a,status,created_at FROM faucet_requests').all()) rows.push({ kind: 'faucet', id: r.id, status: r.status, createdAt: r.created_at, amount: r.a, fiber: true });
    const classify = row => {
      if (row.status === 'expired') return 'closed';
      if (row.kind === 'reward_credit') return row.status === 'paid' ? 'reconciled' : paymentPhase(row.status, row.createdAt, nowMs).phase === 'failed' ? 'failed' : 'pending';
      const phase = paymentPhase(row.status, row.createdAt, nowMs).phase;
      return phase === 'completed' ? 'reconciled' : phase === 'failed' ? 'failed' : phase === 'uncertain' ? 'uncertain' : 'pending';
    };
    const summary = {}; const attention = [];
    for (const row of rows) {
      const state = classify(row); const bucket = summary[row.kind] ??= { reconciled: 0, pending: 0, uncertain: 0, failed: 0, closed: 0, reconciledShannons: '0' };
      bucket[state] += 1; if (state === 'reconciled') bucket.reconciledShannons = (BigInt(bucket.reconciledShannons) + BigInt(row.amount ?? 0)).toString();
      if (['pending', 'uncertain', 'failed'].includes(state)) attention.push({ kind: row.kind, state, status: row.status, ageMinutes: Math.round((nowMs - Date.parse(row.createdAt)) / 60000), amountShannons: String(row.amount ?? 0) });
    }
    const ledger = this.one('SELECT COALESCE(SUM(CAST(delta_shannons AS INTEGER)),0) s FROM wallet_ledger').s;
    return { definitions: { reconciled: 'Settled and recorded.', pending: 'In flight inside the normal window.', uncertain: 'Outcome not established after 3 minutes; Walk keeps checking and never resends.', failed: 'Nothing moved.', closed: 'A deposit request that expired unpaid.' }, summary, needsAttention: attention, ledgerBalanced: Number(ledger) === 0 };
  }

  // ---------------------------------------------------------------- availability and advanced
  availability() {
    const since = new Date(this.now().getTime() - DAY).toISOString();
    const rows = this.db.prepare('SELECT check_name n, SUM(ok) good, COUNT(*) total, MAX(ts) last FROM system_health WHERE ts>=? GROUP BY check_name').all(since);
    const latest = Object.fromEntries(this.db.prepare('SELECT check_name n, ok, detail FROM system_health WHERE id IN (SELECT MAX(id) FROM system_health GROUP BY check_name)').all().map(r => [r.n, r]));
    return { checks: rows.map(r => ({ name: r.n, uptimePercent: r.total ? Math.round((r.good / r.total) * 1000) / 10 : null, samples: r.total, ok: Boolean(latest[r.n]?.ok), detail: latest[r.n]?.detail ?? null, last: r.last })), note: rows.length ? 'Sampled about once a minute while the API runs; time with the laptop off is not sampled.' : 'No samples yet.' };
  }
  async runHealthChecks({ publicUrl = '', integrity = false } = {}) {
    const ready = list => { if (!list.some(c => (c.state?.state_name ?? c.state) === 'ChannelReady')) throw new Error('no ready channel'); };
    const checks = [['api', async () => {}], ['walk_fiber_node', async () => ready(await this.service.fiber.listChannels())]];
    if (this.admin.faucet) checks.push(['faucet_fiber_node', async () => ready(await this.admin.faucet.payer.listChannels())]);
    if (this.admin.faucet) checks.push(['faucet_liquidity', async () => {
      const snap = await this.admin.faucet.snapshot(); if (!snap.enabled || snap.paused) return;
      const usable = snap.usableLiquidityShannons === null ? null : BigInt(snap.usableLiquidityShannons); const left = BigInt(snap.remainingBudgetShannons); const per = BigInt(snap.perRequestMaxShannons);
      if (usable !== null && usable < per * 2n) throw new Error('Faucet sending funds are running low (under two maximum requests above the reserve). Top up Node A: see FAUCET_OPERATIONS.md');
      if (left < per * 2n) throw new Error('The faucet budget is almost used up. Raise the global budget in Walk Admin if there is liquidity.');
    }]);
    checks.push(['walk_receiving_capacity', async () => { const open = (await this.service.fiber.listChannels()).filter(c => (c.state?.state_name ?? c.state) === 'ChannelReady'); const inbound = open.reduce((t, c) => t + bi(c.remote_balance), 0n); if (inbound < 20n * 100_000_000n) throw new Error('Walk\'s node can receive less than 20 CKB more: deposits and campaign funding may fail. Rebalance or open a larger channel (FAUCET_OPERATIONS.md).'); }]);
    if (publicUrl) checks.push(['public_address', async () => { const r = await fetch(`${publicUrl}/health`, { signal: AbortSignal.timeout(8000) }); if (!r.ok) throw new Error(`HTTP ${r.status}`); }]);
    if (integrity) checks.push(['database_integrity', async () => { if (Object.values(this.db.prepare('PRAGMA quick_check').get())[0] !== 'ok') throw new Error('integrity problem'); }]);
    const insert = this.db.prepare('INSERT INTO system_health (ts,check_name,ok,detail) VALUES (?,?,?,?)'); const ts = this.now().toISOString();
    for (const [name, fn] of checks) { let ok = 1; let detail = null; try { await fn(); } catch (error) { ok = 0; detail = String(error.message).slice(0, 120); } insert.run(ts, name, ok, detail); }
    this.db.prepare('DELETE FROM system_health WHERE ts<?').run(new Date(this.now().getTime() - 8 * DAY).toISOString());
  }
  async advanced() {
    const channels = async client => { try { return (await client.listChannels()).map(c => ({ state: c.state?.state_name ?? c.state, localShannons: String(bi(c.local_balance)), remoteShannons: String(bi(c.remote_balance)) })); } catch { return null; } };
    let snapshot = null; let dbBytes = null;
    try { const dir = resolve('backend', 'runtime'); const files = readdirSync(dir).filter(f => /^walk-.*\.sqlite$/.test(f)).map(f => ({ file: f, at: statSync(resolve(dir, f)).mtime.toISOString() })).sort((a, b) => b.at.localeCompare(a.at)); snapshot = files[0] ?? null; dbBytes = statSync(resolve('backend', 'data', 'walk.sqlite')).size; } catch { /* in-memory or missing */ }
    return { nodes: { walk: await channels(this.service.fiber), faucet: this.admin.faucet ? await channels(this.admin.faucet.payer) : null }, database: { integrity: Object.values(this.db.prepare('PRAGMA quick_check').get())[0], bytes: dbBytes, latestSnapshot: snapshot }, process: { uptimeMinutes: Math.round(process.uptime() / 60), node: process.version }, availability: this.availability(), note: 'Diagnostics only. Keys, credentials and node addresses are never shown.' };
  }
}
