import { createHash } from 'node:crypto';

import { id } from './security.mjs';

/** Lightweight, privacy-preserving product events. Only names on this list are stored, props are small scalars with whitelisted keys.
 *  No health records, steps, location, invoices, tokens or free text are ever accepted. */
export const EVENTS = new Set([
  'app_open', 'onboarding_started', 'onboarding_completed', 'account_created', 'signed_in', 'health_connect_connected', 'first_sync', 'goal_set', 'first_challenge_joined',
  'community_created', 'community_joined', 'friend_request_sent', 'friend_added', 'challenge_created', 'challenge_joined', 'sponsored_campaign_viewed', 'wallet_opened',
  'share_preview_opened', 'share_initiated', 'campaign_public_viewed', 'guest_campaign_viewed', 'campaign_intent_restored', 'first_qualifying_activity', 'challenge_completed', 'reward_claimed', 'deposit_created', 'deposit_reopened', 'faucet_opened', 'feedback_sent', 'screen_view', 'api_error', 'sync_failed',
  // 1.4.10: first launch, registration funnel, goal and Health Connect decisions, sanitized errors, payment outcomes.
  'first_launch', 'registration_started', 'health_connect_permission', 'goal_changed', 'app_error', 'sync_ok', 'payment_outcome',
]);
const PROP_KEYS = new Set(['screen', 'kind', 'reason', 'version', 'status', 'source', 'code']);
const VERSION = /^[0-9]{1,3}(\.[0-9]{1,3}){1,3}(-[A-Za-z0-9.]{1,12})?$/;
const DAY = 86_400_000;
const SAFE_VALUE = /^[A-Za-z0-9 _.:/\-]{0,40}$/;

export function sanitizeProps(props) {
  const out = {};
  for (const [key, value] of Object.entries(props && typeof props === 'object' ? props : {})) {
    if (!PROP_KEYS.has(key)) continue;
    if (typeof value === 'number' && Number.isFinite(value)) out[key] = value;
    else if (typeof value === 'boolean') out[key] = value;
    else if (typeof value === 'string' && SAFE_VALUE.test(value)) out[key] = value;
  }
  return out;
}

/**
 * Stores a batch of events. Safe to resend: an event carrying an eventId that is already stored is ignored (`duplicates`), so a retry after a lost
 * response never double counts. `ts` is when the person acted when the app reports a plausible time (not in the future, not older than 14 days),
 * otherwise when the batch arrived, so events held offline still land on the right day. App version and build ride on the batch, never on free text.
 */
export function recordEvents(db, { userId = null, installId = null, appVersion = null, build = null, events, now = new Date() }) {
  if (!Array.isArray(events)) return { accepted: 0, duplicates: 0 };
  let accepted = 0; let duplicates = 0;
  const insert = db.prepare('INSERT OR IGNORE INTO analytics_events (id,ts,user_id,install_id,session_id,name,props_json,event_id,received_at,app_version,build) VALUES (?,?,?,?,?,?,?,?,?,?,?)');
  const clean = value => (typeof value === 'string' && /^[A-Za-z0-9_-]{6,64}$/.test(value) ? value : null);
  const version = typeof appVersion === 'string' && VERSION.test(appVersion) ? appVersion : null;
  const buildNumber = Number.isInteger(build) && build > 0 && build < 1_000_000 ? build : null;
  for (const event of events.slice(0, 50)) {
    if (!event || !EVENTS.has(event.name)) continue;
    const at = Date.parse(event.at);
    const ts = Number.isFinite(at) && at <= now.getTime() + 5 * 60_000 && at >= now.getTime() - 14 * DAY ? new Date(Math.min(at, now.getTime())).toISOString() : now.toISOString();
    const result = insert.run(id('evt'), ts, userId, clean(installId), clean(event.sessionId), event.name, JSON.stringify(sanitizeProps(event.props)), clean(event.eventId), now.toISOString(), version, buildNumber);
    if (result.changes) accepted += 1; else duplicates += 1;
  }
  return { accepted, duplicates };
}

/** A click on the Google Drive backup link. A click is NOT a completed download and is never counted as one. */
export function recordMirrorClick(db, { clientClass, visitor, secret, now = new Date() }) {
  const hash = visitor ? createHash('sha256').update(`${secret}|${visitor}`).digest('hex').slice(0, 24) : null;
  db.prepare('INSERT INTO mirror_clicks (id,ts,client_class,visitor_hash) VALUES (?,?,?,?)').run(id('mc'), now.toISOString(), clientClass, hash);
}

/** Why a sync was accepted or refused. Reason codes only: never step counts, dates, hashes or device identifiers. */
export function recordSyncDiagnostic(db, { userId = null, kind, outcome, reason, days = null, detail = null, now = new Date() }) {
  try { db.prepare('INSERT INTO sync_diagnostics (id,ts,user_id,kind,outcome,reason,days,detail) VALUES (?,?,?,?,?,?,?,?)').run(id('syn'), now.toISOString(), userId, kind, outcome, String(reason).slice(0, 40), Number.isInteger(days) ? days : null, detail ? String(detail).slice(0, 80) : null); } catch { /* diagnostics must never change the result of a sync */ }
}

export function recordDownload(db, { clientClass, visitor, secret, source = null, now = new Date() }) {
  const hash = visitor ? createHash('sha256').update(`${secret}|${visitor}`).digest('hex').slice(0, 24) : null;
  db.prepare('INSERT INTO download_requests (id,ts,client_class,visitor_hash,source) VALUES (?,?,?,?,?)').run(id('dl'), now.toISOString(), clientClass, hash, source && SAFE_VALUE.test(source) ? source : null);
}

/** Metrics with their definitions. Anything that cannot be computed honestly is reported as null with the reason; nothing is back-filled. */
export function metrics(db, now = new Date()) {
  const one = (sql, ...p) => db.prepare(sql).get(...p);
  const first = one('SELECT MIN(ts) t FROM analytics_events').t;
  const daysTracked = first ? Math.floor((now.getTime() - new Date(first).getTime()) / 86_400_000) : 0;
  const day = n => new Date(now.getTime() - n * 86_400_000).toISOString();
  const distinct = (name, since) => one('SELECT COUNT(DISTINCT COALESCE(user_id,install_id)) c FROM analytics_events WHERE name=? AND ts>=?', name, since).c;
  const active = since => one("SELECT COUNT(DISTINCT COALESCE(user_id,install_id)) c FROM analytics_events WHERE name IN ('app_open','screen_view') AND ts>=?", since).c;
  const cohorts = Object.fromEntries(db.prepare("SELECT cohort,COUNT(*) c FROM user_cohorts GROUP BY cohort").all().map(r => [r.cohort, r.c]));
  const total = one('SELECT COUNT(*) c FROM users').c; const classified = Object.values(cohorts).reduce((a, b) => a + b, 0);
  const retention = n => (daysTracked >= n + 1 ? 'computable' : `not yet: tracking has run ${daysTracked} day(s); needs more than ${n}`);
  return {
    trackingBegan: first, daysTracked,
    definitions: {
      downloadRequests: 'Requests to the download link. NOT installs: a request can be a retry, a preview bot or a tester forwarding the link.',
      registrations: 'Accounts created (users table).', signIns: 'Accounts with a new login session; not app opens.',
      dau: 'Distinct accounts/installs with an app_open or screen_view event in the last 1/7/30 days. Counts only from the day tracking began.',
      funnel: 'Distinct accounts/installs that have ever sent each event since tracking began; earlier activity is not reconstructed.',
      retention: 'Day-N retention is shown only once more than N days of tracking exist, and is never estimated.',
      cohorts: 'Accounts are unclassified until an administrator sets their group (founder/owner, team member, internal tester, independent external tester, ordinary user, synthetic). Only independent testers and ordinary users count as independent users.',
    },
    acquisition: { downloadRequests: one('SELECT COUNT(*) c FROM download_requests').c, downloadRequests7d: one('SELECT COUNT(*) c FROM download_requests WHERE ts>=?', day(7)).c, uniqueVisitors: one('SELECT COUNT(DISTINCT visitor_hash) c FROM download_requests').c },
    activation: { registrations: total, firstLaunch: distinct('app_open', '0'), onboardingCompleted: distinct('onboarding_completed', '0'), accountCreated: distinct('account_created', '0'), healthConnectConnected: distinct('health_connect_connected', '0'), firstSync: distinct('first_sync', '0'), goalSet: distinct('goal_set', '0'), firstChallenge: distinct('first_challenge_joined', '0') },
    engagement: { dau: active(day(1)), wau: active(day(7)), mau: active(day(30)), sessions7d: one("SELECT COUNT(*) c FROM analytics_events WHERE name='app_open' AND ts>=?", day(7)).c, retentionD1: retention(1), retentionD7: retention(7), retentionD30: retention(30) },
    social: { communities: one('SELECT COUNT(*) c FROM communities').c, friendships: one("SELECT COUNT(*) c FROM friendships WHERE status='accepted'").c, freeChallenges: one('SELECT COUNT(*) c FROM free_challenges').c },
    campaigns: { sponsored: one('SELECT COUNT(*) c FROM sponsored_challenges').c, funded: one("SELECT COUNT(*) c FROM sponsored_challenges WHERE funding_status='confirmed'").c, claims: one('SELECT COUNT(*) c FROM reward_claims').c, paidClaims: one("SELECT COUNT(*) c FROM reward_claims WHERE status='paid'").c },
    financial: { depositsCredited: one("SELECT COUNT(*) c FROM wallet_deposits WHERE status='credited'").c, withdrawalsPaid: one("SELECT COUNT(*) c FROM wallet_withdrawals WHERE status='paid'").c, faucetRequests: one('SELECT COUNT(*) c FROM faucet_requests').c, faucetSettled: one("SELECT COUNT(*) c FROM faucet_requests WHERE status='settled'").c },
    reliability: { apiErrors7d: one("SELECT COUNT(*) c FROM analytics_events WHERE name='api_error' AND ts>=?", day(7)).c, syncFailures7d: one("SELECT COUNT(*) c FROM analytics_events WHERE name='sync_failed' AND ts>=?", day(7)).c },
    cohorts: { ...cohorts, unclassified: (cohorts.unclassified ?? 0) + Math.max(0, total - classified), note: 'Independent users are zero until real outside testers are labelled independent.' },
  };
}
