import { readdirSync, statSync } from 'node:fs';
import { resolve } from 'node:path';

import { metrics } from './analytics.mjs';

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

  // ---------------------------------------------------------------- overview
  overview(range = '7d') {
    const since = this.rangeStart(range)?.toISOString() ?? '0000';
    const m = metrics(this.db, this.now()); const tracked = Boolean(m.trackingBegan); const ev = v => (tracked ? v : null);
    const cohorts = Object.fromEntries(this.db.prepare(`SELECT ${this.cohortSql('u')} k, COUNT(*) c FROM users u GROUP BY k`).all().map(r => [r.k, r.c]));
    const today = this.now().toISOString().slice(0, 10);
    const days = range === '30d' || range === 'all' ? 30 : 14;
    const sum = (sql, ...p) => { const r = this.one(sql, ...p); return { s: String(r.s ?? 0), c: r.c }; };
    const rewards = sum("SELECT COALESCE(SUM(CAST(amount_shannons AS INTEGER)),0) s, COUNT(*) c FROM reward_claims WHERE status='paid'");
    const funded = sum("SELECT COALESCE(SUM(CAST(budget_shannons AS INTEGER)),0) s, COUNT(*) c FROM sponsored_challenges WHERE funding_status='confirmed'");
    const dep = sum("SELECT COALESCE(SUM(CAST(amount_shannons AS INTEGER)),0) s, COUNT(*) c FROM wallet_deposits WHERE status='credited' AND credited_at>=?", since);
    const wd = sum("SELECT COALESCE(SUM(CAST(amount_shannons AS INTEGER)),0) s, COUNT(*) c FROM wallet_withdrawals WHERE status='paid' AND created_at>=?", since);
    const fq = sum("SELECT COALESCE(SUM(CAST(amount_shannons AS INTEGER)),0) s, COUNT(*) c FROM faucet_requests WHERE status='settled' AND created_at>=?", since);
    return {
      range, generatedAt: this.now().toISOString(), trackingBegan: m.trackingBegan ?? null,
      people: { total: this.count('SELECT COUNT(*) c FROM users'), newInRange: this.count('SELECT COUNT(*) c FROM users WHERE created_at>=?', since), independent: cohorts.independent ?? 0, ownerTest: cohorts.owner_test ?? 0, development: cohorts.development ?? 0, synthetic: cohorts.synthetic ?? 0, unclassified: cohorts.unclassified ?? 0 },
      active: { dau: ev(m.engagement?.dau ?? null), wau: ev(m.engagement?.wau ?? null), mau: ev(m.engagement?.mau ?? null), returning: ev(this.returningUsers()) },
      health: { connected: this.count('SELECT COUNT(DISTINCT user_id) c FROM verified_activity') },
      communities: { total: this.count('SELECT COUNT(*) c FROM communities'), memberships: this.count('SELECT COUNT(*) c FROM community_memberships') },
      challenges: { active: this.count("SELECT COUNT(*) c FROM free_challenges WHERE status='active' AND ends_on>=?", today), completed: this.count('SELECT COUNT(*) c FROM free_challenges WHERE ends_on<?', today) },
      campaigns: { total: this.count('SELECT COUNT(*) c FROM sponsored_challenges'), funded: funded.c, fundedShannons: funded.s, rewardsPaidShannons: rewards.s, rewardsPaidCount: rewards.c, pendingReviews: this.count("SELECT COUNT(*) c FROM testnet_demo_activity_evidence WHERE status='pending'") },
      money: { depositsShannons: dep.s, deposits: dep.c, withdrawalsShannons: wd.s, withdrawals: wd.c, faucetShannons: fq.s, faucetDistributions: fq.c },
      feedback: { open: this.count("SELECT COUNT(*) c FROM feedback f LEFT JOIN feedback_triage t ON t.feedback_id=f.id WHERE COALESCE(t.state,'open')='open'"), total: this.count('SELECT COUNT(*) c FROM feedback') },
      availability: this.availability(),
      downloads: { requests: m.acquisition?.downloadRequests ?? 0, note: 'Download requests, not installs.' },
      trends: {
        registrations: this.series('SELECT substr(created_at,1,10) d, COUNT(*) v FROM users WHERE created_at>=? GROUP BY d', days),
        activeUsers: tracked ? this.series("SELECT substr(ts,1,10) d, COUNT(DISTINCT COALESCE(user_id,install_id)) v FROM analytics_events WHERE name IN ('app_open','screen_view') AND ts>=? GROUP BY d", days) : null,
        faucet: this.series("SELECT substr(created_at,1,10) d, COUNT(*) v FROM faucet_requests WHERE status='settled' AND created_at>=? GROUP BY d", days),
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
    const users = rows.filter(r => !cohort || r.cohort === cohort).map(r => {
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
  analytics(range = '30d') {
    const m = metrics(this.db, this.now()); const tracked = Boolean(m.trackingBegan); const since = this.rangeStart(range)?.toISOString() ?? '0000';
    const distinct = name => (tracked ? this.count('SELECT COUNT(DISTINCT COALESCE(user_id,install_id)) c FROM analytics_events WHERE name=? AND ts>=?', name, since) : null);
    const step = (label, value, source, note) => ({ label, value, source, note: value === null ? 'Insufficient data: no events collected yet.' : note ?? null });
    const funnel = steps => steps.map((s, i) => ({ ...s, ofPrevious: i > 0 && s.value !== null && steps[i - 1].value ? Math.round((s.value / steps[i - 1].value) * 100) : null, ofFirst: i > 0 && s.value !== null && steps[0].value ? Math.round((s.value / steps[0].value) * 100) : null }));
    const joined = this.count('SELECT COUNT(*) c FROM (SELECT user_id FROM free_challenge_participants UNION SELECT user_id FROM challenge_participations)');
    const screens = tracked ? this.db.prepare("SELECT json_extract(props_json,'$.screen') s, COUNT(*) c, COUNT(DISTINCT COALESCE(user_id,install_id)) p FROM analytics_events WHERE name='screen_view' AND ts>=? GROUP BY s ORDER BY c DESC LIMIT 12").all(since) : [];
    const eventCount = name => (tracked ? this.count('SELECT COUNT(*) c FROM analytics_events WHERE name=? AND ts>=?', name, since) : null);
    return {
      range, trackingBegan: m.trackingBegan ?? null,
      definitions: {
        active: 'A person (account or install) who opened the app or a screen. Background polling and server requests are never counted.',
        returning: 'Active on two or more different days since tracking began.',
        downloads: 'Download link requests. Not installs; repeated downloads are not new users.',
        funnels: 'Each step counts distinct people. Steps marked "database" use records that pre-date tracking; steps marked "events" exist only since tracking began, so early event funnels look smaller than reality.',
      },
      acquisition: { downloadRequests: m.acquisition?.downloadRequests ?? 0, registrations: this.count('SELECT COUNT(*) c FROM users WHERE created_at>=?', since) },
      funnels: [
        { name: 'Getting started', steps: funnel([step('Registered', this.count('SELECT COUNT(*) c FROM users'), 'database'), step('Fitness data synced', this.count('SELECT COUNT(DISTINCT user_id) c FROM verified_activity'), 'database', 'People with verified activity on record (Health Connect).'), step('Joined a challenge', joined, 'database')]) },
        { name: 'Wallet and funding', steps: funnel([step('Created a deposit invoice', this.count('SELECT COUNT(DISTINCT user_id) c FROM wallet_deposits'), 'database'), step('Deposit received', this.count("SELECT COUNT(DISTINCT user_id) c FROM wallet_deposits WHERE status='credited'"), 'database'), step('Funded a campaign', this.count("SELECT COUNT(DISTINCT sponsor_id) c FROM sponsored_challenges WHERE funding_status='confirmed'"), 'database'), step('Reward claimed', this.count('SELECT COUNT(DISTINCT user_id) c FROM reward_claims'), 'database')]) },
        { name: 'App usage (events)', steps: funnel([step('Opened the app', distinct('app_open'), 'events'), step('Viewed a screen', distinct('screen_view'), 'events')]) },
      ],
      engagement: { dau: tracked ? m.engagement?.dau ?? null : null, wau: tracked ? m.engagement?.wau ?? null : null, mau: tracked ? m.engagement?.mau ?? null : null, returning: tracked ? this.returningUsers() : null, retention: m.engagement?.retention ?? null },
      features: screens.map(r => ({ screen: r.s, views: r.c, people: r.p })),
      reliability: { apiErrors: eventCount('api_error'), syncFailures: eventCount('sync_failed'), bugReports: this.count("SELECT COUNT(*) c FROM feedback WHERE category='bug' AND created_at>=?", since) },
      community: { communitiesCreated: this.count('SELECT COUNT(*) c FROM communities WHERE created_at>=?', since), memberships: this.count('SELECT COUNT(*) c FROM community_memberships WHERE joined_at>=?', since), friendships: this.count("SELECT COUNT(*) c FROM friendships WHERE status='accepted' AND created_at>=?", since) },
      money: { receivedTestnet: this.count("SELECT COUNT(DISTINCT user_id) c FROM faucet_requests WHERE status='settled' AND created_at>=?", since), fundedCampaigns: this.count("SELECT COUNT(*) c FROM sponsored_challenges WHERE funding_status='confirmed' AND created_at>=?", since), rewardClaims: this.count('SELECT COUNT(*) c FROM reward_claims WHERE created_at>=?', since) },
    };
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
