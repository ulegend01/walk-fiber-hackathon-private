import { Buffer } from 'node:buffer';
import { CampaignManager } from './campaign-management.mjs';
import { campaignLifecycle, coverKey, defaultCover, legacyPhase, rewardPool, rewardSummary } from './campaign-lifecycle.mjs';
import { paymentPhase } from './payment-state.mjs';
import { recordSyncDiagnostic } from './analytics.mjs';

/** Maps a refusal to a short reason code for the sync diagnostics (never the message itself, which could name dates or devices). */
function syncReason(message) {
  const text = String(message ?? '');
  const table = [[/Turn on step sharing/, 'sharing_off'], [/linked to another Walk account/, 'device_linked_to_other_account'], [/match another account/, 'identical_totals_guard'], [/Send between 1 and 31/, 'bad_day_count'],
    [/valid date/, 'bad_date'], [/last 35 days/, 'date_window'], [/whole number/, 'bad_steps'], [/already submitted|another account/i, 'duplicate_activity'], [/at least|minimum|target/i, 'below_minimum'], [/review|approved|reviewer/i, 'review_policy']];
  return table.find(([pattern]) => pattern.test(text))?.[1] ?? 'rejected_other';
}
import { canonicalJson, hashPassword, id, opaqueToken, sha256, verifyPassword } from './security.mjs';
import { fromHex } from './fiber-client.mjs';
import { transaction } from './database.mjs';
import { WalkWallet } from './wallet.mjs';
import { fixedRewardSlots, planMilestones } from './campaign-rules.mjs';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const HANDLE = /^[a-z0-9_]{3,24}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const FREE_CHALLENGE_TEMPLATES = ['sunrise', 'forest', 'city', 'summit', 'ocean', 'night'];

export const REVIEW_DEADLINE_HOURS = 72;
export const CLAIM_GRACE_HOURS = 72;
export class WalkService {
  constructor({ walletEnabled = false, database, fiber, attestation, rewardNetwork = 'disabled', demoPolicy = null, networkVerifier = async () => { throw new Error('Testnet network verification is not configured.'); }, now = () => new Date() }) {
    this.db = database;
    this.fiber = fiber;
    this.attestation = attestation;
    this.rewardNetwork = rewardNetwork;
    this.demoPolicy = normalizeDemoPolicy(demoPolicy);
    this.admin = null; // role resolver, attached by the server (see admin.mjs); without it only the legacy policy file applies
    this.networkVerifier = networkVerifier;
    this.networkVerifiedAt = 0;
    this.now = now;
    this.payoutWorkerRunning = false;
    this.loginFailures = new Map();
    this.wallet = new WalkWallet(this, { enabled: walletEnabled });
    this.campaigns = new CampaignManager(this);
  }

  register(input) {
    const email = String(input.email ?? '').trim().toLowerCase();
    const handle = String(input.handle ?? '').trim().toLowerCase();
    const displayName = String(input.displayName ?? '').trim();
    if (!EMAIL.test(email)) throw bad('A valid email is required.');
    if (!HANDLE.test(handle)) throw bad('Handle must use 3–24 lowercase letters, numbers, or underscores.');
    if (displayName.length < 2 || displayName.length > 60) throw bad('Display name must be 2–60 characters.');
    const userId = id('usr');
    try {
      this.db.prepare(`INSERT INTO users (id,email,password_hash,display_name,handle,role,created_at)
        VALUES (?,?,?,?,?,'user',?)`).run(userId, email, hashPassword(input.password), displayName, handle, this.iso());
    } catch (error) {
      if (String(error.message).includes('UNIQUE')) throw conflict('Email or handle is already registered.');
      throw error;
    }
    return this.createSession(userId);
  }

  login(input) {
    const email = String(input.email ?? '').trim().toLowerCase();
    this.assertLoginAllowed(email);
    const user = this.db.prepare('SELECT * FROM users WHERE email = ?').get(email);
    if (!user || !verifyPassword(String(input.password ?? ''), user.password_hash)) {
      this.recordLoginFailure(email);
      throw unauthorized('Email or password is incorrect.');
    }
    this.loginFailures.delete(email);
    return this.createSession(user.id);
  }

  // In-memory throttle: 8 failures per email per 10 minutes. Responses never reveal whether the email exists.
  assertLoginAllowed(email) {
    const entry = this.loginFailures.get(email);
    if (entry && entry.count >= 8 && entry.resetAt > this.now().getTime()) {
      const error = new Error('Too many sign-in attempts. Try again in a few minutes.');
      error.status = 429;
      throw error;
    }
  }

  recordLoginFailure(email) {
    const now = this.now().getTime();
    const entry = this.loginFailures.get(email);
    if (!entry || entry.resetAt <= now) this.loginFailures.set(email, { count: 1, resetAt: now + 10 * 60_000 });
    else entry.count += 1;
    if (this.loginFailures.size > 5000) this.loginFailures.clear();
  }

  /** Verifies the current password, sets the new one, and revokes EVERY existing session (a fresh one is returned). */
  changePassword(user, input) {
    const row = this.db.prepare('SELECT * FROM users WHERE id = ?').get(user.id);
    this.assertLoginAllowed(row.email);
    if (!verifyPassword(String(input.currentPassword ?? ''), row.password_hash)) {
      this.recordLoginFailure(row.email);
      throw unauthorized('Current password is incorrect.');
    }
    const next = String(input.newPassword ?? '');
    if (next === String(input.currentPassword)) throw bad('Choose a password you have not used before.');
    const hash = hashPassword(next);
    transaction(this.db, () => {
      this.db.prepare('UPDATE users SET password_hash=? WHERE id=?').run(hash, user.id);
      this.db.prepare('DELETE FROM sessions WHERE user_id=?').run(user.id);
      this.audit(user.id, 'account.password_changed', 'user', user.id, { sessionsRevoked: true });
    });
    return this.createSession(user.id);
  }

  createSession(userId) {
    const token = opaqueToken();
    const createdAt = this.iso();
    const expiresAt = new Date(this.now().getTime() + 30 * 86400_000).toISOString();
    this.db.prepare('INSERT INTO sessions (token_hash,user_id,expires_at,created_at) VALUES (?,?,?,?)')
      .run(sha256(token), userId, expiresAt, createdAt);
    return { token, user: this.publicUser(this.db.prepare('SELECT * FROM users WHERE id = ?').get(userId)) };
  }

  /** The daily step goal belongs to the account, so it follows the person to a new phone. */
  setDailyStepGoal(user, input) {
    const goal = Math.round(Number(input?.dailyStepGoal));
    if (!Number.isFinite(goal) || goal < 1000 || goal > 100000) throw bad('Choose a daily goal between 1,000 and 100,000 steps.');
    this.db.prepare('UPDATE users SET daily_step_goal=? WHERE id=?').run(goal, user.id);
    return { dailyStepGoal: goal };
  }

  authenticate(token) {
    if (!token) throw unauthorized('Authentication is required.');
    const row = this.db.prepare(`SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id
      WHERE s.token_hash=? AND s.expires_at>?`).get(sha256(token), this.iso());
    if (!row) throw unauthorized('Session is invalid or expired.');
    return this.publicUser(row);
  }

  createCommunity(user, input) {
    const name = String(input.name ?? '').trim();
    if (name.length < 3 || name.length > 60) throw bad('Community name must be 3–60 characters.');
    const visibility = input.visibility === 'public' ? 'public' : 'private';
    const communityId = id('com');
    const slug = `${slugify(name)}-${communityId.slice(-8)}`;
    transaction(this.db, () => {
      this.db.prepare(`INSERT INTO communities (id,slug,name,description,visibility,owner_id,created_at)
        VALUES (?,?,?,?,?,?,?)`).run(communityId, slug, name, String(input.description ?? '').trim().slice(0, 300), visibility, user.id, this.iso());
      this.db.prepare(`INSERT INTO community_memberships (community_id,user_id,role,joined_at)
        VALUES (?,?,'owner',?)`).run(communityId, user.id, this.iso());
      this.audit(user.id, 'community.created', 'community', communityId, {});
    });
    return this.getCommunity(communityId);
  }

  listCommunities(user) {
    return this.db.prepare(`SELECT c.*,m.role,
      (SELECT COUNT(*) FROM community_memberships x WHERE x.community_id=c.id) member_count
      FROM communities c JOIN community_memberships m ON m.community_id=c.id
      WHERE m.user_id=? ORDER BY c.created_at DESC`).all(user.id);
  }

  discoverCommunities(user) {
    return this.db.prepare(`SELECT c.id,c.slug,c.name,c.description,c.visibility,c.created_at,
      (SELECT COUNT(*) FROM community_memberships x WHERE x.community_id=c.id) member_count,
      EXISTS(SELECT 1 FROM community_memberships m WHERE m.community_id=c.id AND m.user_id=?) joined
      FROM communities c WHERE c.visibility='public' ORDER BY c.created_at DESC LIMIT 100`).all(user.id);
  }

  communityDetail(user, communityId) {
    const community = this.getCommunity(communityId);
    if (community.visibility !== 'public' && !this.membership(communityId, user.id)) throw notFound('Community not found.');
    const role = this.membership(communityId, user.id)?.role ?? null;
    const end = this.iso().slice(0, 10);
    const startDate = new Date(`${end}T00:00:00.000Z`);
    startDate.setUTCDate(startDate.getUTCDate() - 6);
    const start = startDate.toISOString().slice(0, 10);
    const leaderboard = role ? this.leaderboard(user, communityId, start, end) : [];
    return { ...community, role, joined: Boolean(role), leaderboard };
  }

  communityMembers(user, communityId) {
    if (!this.membership(communityId, user.id)) throw forbidden('Community membership is required.');
    return this.db.prepare(`SELECT u.id user_id,u.display_name,u.handle,m.role,m.joined_at
      FROM community_memberships m JOIN users u ON u.id=m.user_id
      WHERE m.community_id=? ORDER BY CASE m.role WHEN 'owner' THEN 0 WHEN 'moderator' THEN 1 ELSE 2 END,u.handle`).all(communityId);
  }

  joinPublicCommunity(user, communityId) {
    const community = this.getCommunity(communityId);
    if (community.visibility !== 'public') throw notFound('Community not found.');
    this.db.prepare(`INSERT OR IGNORE INTO community_memberships (community_id,user_id,role,joined_at)
      VALUES (?,?,'member',?)`).run(communityId, user.id, this.iso());
    this.audit(user.id, 'community.public_joined', 'community', communityId, {});
    return this.communityDetail(user, communityId);
  }

  /** A member leaves. The owner cannot leave while others remain (there is no ownership transfer yet), so a community is never left without an owner. */
  leaveCommunity(user, communityId) {
    this.getCommunity(communityId);
    const membership = this.membership(communityId, user.id);
    if (!membership) throw notFound('You are not a member of this community.');
    if (membership.role === 'owner') {
      const others = this.db.prepare('SELECT COUNT(*) c FROM community_memberships WHERE community_id=? AND user_id<>?').get(communityId, user.id).c;
      if (others > 0) throw conflict('You created this community, so you cannot leave while other people are in it. Ownership transfer is not available yet.');
    }
    this.db.prepare('DELETE FROM community_memberships WHERE community_id=? AND user_id=?').run(communityId, user.id);
    this.audit(user.id, 'community.left', 'community', communityId, {});
    return { left: true };
  }

  /** An owner can remove any other member; a moderator can remove ordinary members only. Nobody can remove the owner. */
  removeCommunityMember(user, communityId, memberId) {
    this.getCommunity(communityId);
    const actor = this.membership(communityId, user.id);
    if (!actor || !['owner', 'moderator'].includes(actor.role)) throw forbidden('Community moderator access is required.');
    const target = this.membership(communityId, memberId);
    if (!target) throw notFound('That person is not in this community.');
    if (memberId === user.id) throw bad('Use Leave community to remove yourself.');
    if (target.role === 'owner') throw forbidden('The owner cannot be removed.');
    if (actor.role === 'moderator' && target.role !== 'member') throw forbidden('Moderators can only remove ordinary members.');
    this.db.prepare('DELETE FROM community_memberships WHERE community_id=? AND user_id=?').run(communityId, memberId);
    this.audit(user.id, 'community.member_removed', 'community', communityId, { memberId });
    return { removed: true };
  }

  createInvitation(user, communityId, input = {}) {
    const membership = this.membership(communityId, user.id);
    if (!membership || !['owner', 'moderator'].includes(membership.role)) throw forbidden('Community moderator access is required.');
    const token = opaqueToken();
    const invitationId = id('inv');
    const maxUses = clampInteger(input.maxUses ?? 1, 1, 100, 'maxUses');
    const expiresAt = new Date(this.now().getTime() + 7 * 86400_000).toISOString();
    this.db.prepare(`INSERT INTO community_invitations
      (id,community_id,token_hash,created_by,expires_at,max_uses,uses,created_at)
      VALUES (?,?,?,?,?,?,0,?)`).run(invitationId, communityId, sha256(token), user.id, expiresAt, maxUses, this.iso());
    this.audit(user.id, 'community.invitation_created', 'community', communityId, { invitationId, maxUses });
    return { token, invitationId, communityId, expiresAt, maxUses };
  }

  acceptInvitation(user, token) {
    return transaction(this.db, () => {
      const invite = this.db.prepare(`SELECT * FROM community_invitations
        WHERE token_hash=? AND expires_at>? AND uses<max_uses`).get(sha256(String(token ?? '')), this.iso());
      if (!invite) throw bad('Invitation is invalid, expired, or exhausted.');
      const result = this.db.prepare(`INSERT OR IGNORE INTO community_memberships
        (community_id,user_id,role,joined_at) VALUES (?,?,'member',?)`).run(invite.community_id, user.id, this.iso());
      if (result.changes === 1) this.db.prepare('UPDATE community_invitations SET uses=uses+1 WHERE id=?').run(invite.id);
      this.audit(user.id, 'community.invitation_accepted', 'community', invite.community_id, { invitationId: invite.id });
      return this.getCommunity(invite.community_id);
    });
  }

  issueActivityNonce(user) {
    const nonce = opaqueToken();
    this.db.prepare(`INSERT INTO activity_nonces (nonce_hash,user_id,expires_at,consumed_at)
      VALUES (?,?,?,NULL)`).run(sha256(nonce), user.id, new Date(this.now().getTime() + 5 * 60_000).toISOString());
    return { nonce, expiresInSeconds: 300 };
  }

  async syncActivity(user, input, attestationToken) {
    if (input.source !== 'health-connect') throw bad('Only Health Connect activity is accepted.');
    const timezone = requiredText(input.timezone, 1, 100, 'timezone');
    const today = localDateInTimezone(this.now(), timezone);
    const firstAllowedDate = shiftDay(today, -30);
    const records = validateHealthConnectRecords(input.records, timezone, firstAllowedDate, today, this.now());
    const nonceRow = this.db.prepare(`SELECT * FROM activity_nonces WHERE nonce_hash=? AND user_id=?
      AND expires_at>? AND consumed_at IS NULL`).get(sha256(String(input.nonce ?? '')), user.id, this.iso());
    if (!nonceRow) throw bad('Activity nonce is invalid, expired, or already used.');
    const evidence = { userId: user.id, nonce: input.nonce, source: input.source, timezone,
      records: records.map(({ index, recordId, dataOrigin, recordingMethod, startTime, endTime, count }) => ({ index, recordId, dataOrigin, recordingMethod, startTime, endTime, count })) };
    const evidenceHash = sha256(canonicalJson(evidence));
    const verified = await this.attestation.verify({ token: attestationToken, nonce: input.nonce, payloadHash: evidenceHash });
    let acceptedDays = 0;
    transaction(this.db, () => {
      const consumed = this.db.prepare(`UPDATE activity_nonces SET consumed_at=?
        WHERE nonce_hash=? AND consumed_at IS NULL`).run(this.iso(), sha256(input.nonce));
      if (consumed.changes !== 1) throw conflict('Activity nonce was already consumed.');
      const knownRows = this.db.prepare(`SELECT * FROM verified_activity_records
        WHERE user_id=? AND local_date BETWEEN ? AND ?`).all(user.id, firstAllowedDate, today);
      const known = new Map(knownRows.map(row => [row.record_hash, row]));
      const recordHashes = records.map(record => sha256(`${user.id}:${record.dataOrigin}:${record.recordId}`));
      const newRecords = [];
      records.forEach((record, index) => {
        const recordHash = recordHashes[index];
        const prior = known.get(recordHash);
        if (prior) {
          if (prior.local_date !== record.localDate || prior.start_ms !== record.startMs || prior.end_ms !== record.endMs
            || prior.steps !== record.count || prior.recording_method !== record.recordingMethod || prior.data_origin !== record.dataOrigin) {
            throw conflict('A previously accepted Health Connect record changed. Walk cannot reconcile the edit automatically.');
          }
          return;
        }
        newRecords.push({ ...record, recordHash });
      });
      const newHashes = new Set();
      for (const record of newRecords) {
        if (newHashes.has(record.recordHash)) throw conflict('A Health Connect record was repeated in the same activity sync.');
        newHashes.add(record.recordHash);
        for (const prior of knownRows) {
          if (record.startMs < prior.end_ms && record.endMs > prior.start_ms) throw bad('A new record overlaps previously accepted activity and could double-count steps.');
        }
      }
      const daily = new Map();
      for (const record of newRecords) daily.set(record.localDate, (daily.get(record.localDate) ?? 0) + record.count);
      for (const [localDate, steps] of daily) {
        const prior = this.db.prepare('SELECT steps FROM verified_activity WHERE user_id=? AND local_date=?').get(user.id, localDate);
        if (Number(prior?.steps ?? 0) + steps > 60000) throw bad('A daily activity total exceeds the reasonable verification limit.');
      }
      for (const record of newRecords) {
        this.db.prepare(`INSERT INTO verified_activity_records
          (record_hash,user_id,local_date,data_origin,recording_method,start_ms,end_ms,steps,evidence_hash,captured_at)
          VALUES (?,?,?,?,?,?,?,?,?,?)`).run(record.recordHash, user.id, record.localDate, record.dataOrigin,
          record.recordingMethod, record.startMs, record.endMs, record.count, evidenceHash, this.iso());
      }
      for (const [localDate, steps] of daily) {
        const dailyEvidence = sha256(`${evidenceHash}:${localDate}`);
        this.db.prepare(`INSERT INTO verified_activity
          (user_id,local_date,steps,source,evidence_hash,attestation_id,captured_at)
          VALUES (?,?,?,'health-connect',?,?,?)
          ON CONFLICT(user_id,local_date) DO UPDATE SET
            steps=verified_activity.steps+excluded.steps,evidence_hash=excluded.evidence_hash,
            attestation_id=excluded.attestation_id,captured_at=excluded.captured_at`)
          .run(user.id, localDate, steps, dailyEvidence, verified.attestationId, this.iso());
      }
      acceptedDays = daily.size;
      this.audit(user.id, 'activity.health_connect_verified', 'user', user.id, { dayCount: acceptedDays, evidenceHash });
    });
    return { acceptedDays, evidenceHash };
  }

  issueTestnetDemoActivityNonce(user, challengeId) {
    const challenge = this.assertDemoParticipant(user, challengeId);
    if (!this.db.prepare('SELECT 1 FROM challenge_participations WHERE challenge_id=? AND user_id=?').get(challengeId, user.id)) {
      throw forbidden('Join the challenge before sharing activity for testnet review.');
    }
    const nonce = opaqueToken();
    this.db.prepare(`INSERT INTO testnet_demo_activity_nonces (nonce_hash,challenge_id,user_id,expires_at,consumed_at)
      VALUES (?,?,?,?,NULL)`).run(sha256(nonce), challengeId, user.id, new Date(this.now().getTime() + 5 * 60_000).toISOString());
    return { nonce, challengeId, startsOn: challenge.starts_on, endsOn: challenge.ends_on, expiresInSeconds: 300 };
  }

  submitTestnetDemoActivity(user, challengeId, input) {
    try { const result = this.submitTestnetDemoActivityChecked(user, challengeId, input); recordSyncDiagnostic(this.db, { userId: user.id, kind: 'campaign_activity', outcome: 'accepted', reason: 'accepted', now: this.now() }); return result; }
    catch (error) { recordSyncDiagnostic(this.db, { userId: user.id, kind: 'campaign_activity', outcome: 'rejected', reason: syncReason(error.message), now: this.now() }); throw error; }
  }

  submitTestnetDemoActivityChecked(user, challengeId, input) {
    const challenge = this.assertDemoParticipant(user, challengeId);
    if (!this.db.prepare('SELECT 1 FROM challenge_participations WHERE challenge_id=? AND user_id=?').get(challengeId, user.id)) {
      throw forbidden('Join the challenge before sharing activity for testnet review.');
    }
    const deviceId = String(input.deviceId ?? '');
    if (!/^[A-Za-z0-9_.-]{6,128}$/.test(deviceId)) {
      throw bad('This app version did not send a device binding. Update Walk and share again.');
    }
    const deviceHash = sha256(`walk-install:${deviceId}`);
    const timezone = requiredText(input.timezone, 1, 100, 'timezone');
    try { new Intl.DateTimeFormat('en-US', { timeZone: timezone }).format(this.now()); }
    catch { throw bad('The device time zone is invalid.'); }
    // Evidence is accepted until the claim deadline (the published last day for the whole programme). A decision that arrives later is protected by the grace period in closeCampaign.
    const lastEvidenceDay = challenge.claim_deadline && challenge.claim_deadline > challenge.ends_on ? challenge.claim_deadline : challenge.ends_on;
    if (this.now().toISOString().slice(0, 10) > lastEvidenceDay) throw conflict(`The period for submitting activity for this campaign ended on ${lastEvidenceDay}.`);
    let records = validateDemoRecords(input.records, timezone, challenge, this.now());
    // Policy: activity must be performed after joining unless a challenge states otherwise. Late uploads are fine;
    // activity that started before the participant joined is not.
    const joinedMs = Date.parse(this.db.prepare('SELECT joined_at FROM challenge_participations WHERE challenge_id=? AND user_id=?')
      .get(challengeId, user.id).joined_at);
    // Entries that started before joining never count; they are left out and the rest is still reviewed.
    const early = records.find(record => record.startMs < joinedMs);
    const submittedCount = records.length;
    records = records.filter(record => record.startMs >= joinedMs);
    const excludedBeforeJoin = submittedCount - records.length;
    let excludedAfterWindow = 0;
    if (!records.length) {
      const fmt = ms => new Date(ms).toISOString().slice(11, 16) + ' UTC';
      throw bad(`Some recorded activity started before you joined this challenge, so it does not qualify${early ? ` (an entry started ${fmt(early.startMs)}, you joined ${fmt(joinedMs)})` : ''}. Walk after joining, then share again. Nothing was submitted.`);
    }
    if (challenge.window_minutes) {
      // Entries that end after the sprint window simply do not count; the rest of the evidence is still reviewed.
      const limit = joinedMs + challenge.window_minutes * 60_000;
      const inWindow = records.filter(record => record.endMs <= limit);
      excludedAfterWindow = records.length - inWindow.length;
      records = inWindow;
      if (!records.length) throw bad(`This is a ${challenge.window_minutes}-minute sprint: only activity recorded within ${challenge.window_minutes} minutes of joining counts, and none was found. Nothing was submitted.`);
    }
    const nonceHash = sha256(String(input.nonce ?? ''));
    const nonceRow = this.db.prepare(`SELECT * FROM testnet_demo_activity_nonces
      WHERE nonce_hash=? AND challenge_id=? AND user_id=? AND expires_at>? AND consumed_at IS NULL`)
      .get(nonceHash, challengeId, user.id, this.iso());
    if (!nonceRow) throw bad('Testnet review request expired or was already used. Refresh the activity and try again.');
    // Time-boxed sprints take one submission. Multi-day campaigns (no window) accept further evidence once earlier evidence has been reviewed: later, different
    // walking adds to the participant's total, while records already submitted are still refused as duplicates below.
    const existing = this.db.prepare(`SELECT status FROM testnet_demo_activity_evidence
      WHERE challenge_id=? AND user_id=? AND status IN ('pending','approved')`).all(challengeId, user.id);
    if (existing.some(row => row.status === 'pending') || (existing.length && challenge.window_minutes != null)) throw conflict('Activity evidence is already awaiting review or has been approved.');
    // Account-independent identity: a Health Connect record that backed one review can never back another,
    // whichever account submits it. (Hashes used before 1.4 were account-scoped; see ATTESTATION_POLICY.md.)
    // The phone shares everything Health Connect holds for the campaign dates. Records this same person already had reviewed in THIS campaign are
    // already counted, so they are set aside rather than treated as a duplicate; only genuinely new records are reviewed. Records used by anyone else,
    // or in another campaign, are still refused below.
    const ownHash = new Set(this.db.prepare('SELECT record_hash h FROM testnet_demo_activity_record_hashes WHERE user_id=?').all(user.id).map(r => r.h)
      .concat(this.db.prepare('SELECT id_hash h FROM testnet_demo_record_registry WHERE user_id=?').all(user.id).map(r => r.h)));
    const alreadyCounted = records.length;
    records = records.filter(record => !ownHash.has(sha256(`${record.dataOrigin}:${record.recordId}`)));
    const hadEarlier = this.db.prepare("SELECT 1 FROM testnet_demo_activity_evidence WHERE challenge_id=? AND user_id=? AND status IN ('pending','approved')").get(challengeId, user.id);
    if (!records.length) throw bad(alreadyCounted ? 'All of this activity was already submitted for this campaign. Walk some more, let Health Connect sync, then share again. Nothing was submitted.' : 'No activity to submit.');
    const recordHashes = records.map(record => sha256(`${record.dataOrigin}:${record.recordId}`));
    const summary = summarizeDemoRecords(records);
    const totalSteps = summary.reduce((total, day) => total + day.steps, 0);
    if (totalSteps > 900000) throw bad('This activity evidence exceeds the safe testnet review range.');
    if (totalSteps < (hadEarlier ? 1 : Number(challenge.target_steps))) {
      throw bad(`Walk found ${totalSteps.toLocaleString('en-US')} reviewable steps; the challenge needs ${Number(challenge.target_steps).toLocaleString('en-US')}. Keep walking, sync Health Connect and share again. Nothing was submitted.`);
    }
    const evidenceHash = sha256(canonicalJson({ challengeId, userId: user.id, nonceHash, timezone, records: records.map((record, index) => ({ ...record, recordHash: recordHashes[index] })) }));
    const evidenceId = id('evd');
    transaction(this.db, () => {
      const consumed = this.db.prepare(`UPDATE testnet_demo_activity_nonces SET consumed_at=?
        WHERE nonce_hash=? AND consumed_at IS NULL AND expires_at>?`).run(this.iso(), nonceHash, this.iso());
      if (consumed.changes !== 1) throw conflict('Testnet review request was already used.');
      for (const recordHash of recordHashes) {
        if (this.db.prepare('SELECT 1 FROM testnet_demo_activity_record_hashes WHERE record_hash=?').get(recordHash)
          || this.db.prepare('SELECT 1 FROM testnet_demo_record_registry WHERE challenge_id=? AND id_hash=?').get(challengeId, recordHash)) {
          throw conflict('Some of this activity was already submitted, possibly from another account. Refresh the source data and resubmit only your own new records.');
        }
      }
      // One app install can back only one reward account per challenge (blocks account switching on one phone).
      const binding = this.db.prepare('SELECT user_id FROM testnet_demo_device_bindings WHERE challenge_id=? AND device_hash=?').get(challengeId, deviceHash);
      if (binding && binding.user_id !== user.id) {
        throw conflict('This app install is already linked to another account for this challenge. Rewards are limited to one account per person and device.');
      }
      // Near-duplicate evidence from another account (re-exported or renamed records): same interval and count.
      const others = this.db.prepare('SELECT start_ms,end_ms,steps FROM testnet_demo_record_registry WHERE challenge_id=? AND user_id<>?').all(challengeId, user.id);
      const matched = records.reduce((sum, record) => sum + (others.some(other => nearDuplicate(record, other)) ? record.count : 0), 0);
      if (others.length && matched / totalSteps >= 0.3) {
        throw conflict('This activity matches evidence already submitted by another account, so it cannot be used again.');
      }
      if (!binding) this.db.prepare('INSERT INTO testnet_demo_device_bindings (challenge_id,device_hash,user_id,bound_at) VALUES (?,?,?,?)').run(challengeId, deviceHash, user.id, this.iso());
      this.db.prepare(`INSERT INTO testnet_demo_activity_evidence
        (id,challenge_id,user_id,evidence_hash,total_steps,summary_json,status,created_at)
        VALUES (?,?,?,?,?,?,'pending',?)`).run(evidenceId, challengeId, user.id, evidenceHash, totalSteps, JSON.stringify(summary), this.iso());
      records.forEach((record, index) => {
        this.db.prepare(`INSERT INTO testnet_demo_activity_record_hashes (record_hash,challenge_id,user_id,evidence_id)
          VALUES (?,?,?,?)`).run(recordHashes[index], challengeId, user.id, evidenceId);
        this.db.prepare(`INSERT INTO testnet_demo_record_registry (evidence_id,challenge_id,user_id,id_hash,start_ms,end_ms,steps)
          VALUES (?,?,?,?,?,?,?)`).run(evidenceId, challengeId, user.id, recordHashes[index], record.startMs, record.endMs, record.count);
      });
      this.audit(user.id, 'testnet_demo.activity_submitted', 'challenge', challengeId, { evidenceHash });
    });
    // Only time-window exclusions happen here. Replay, account or device binding, duplicate or consumed evidence and payload problems
    // above never exclude: they reject the whole submission (see EVIDENCE_POLICY.md).
    return { ...this.demoEvidence(evidenceId), serverExcluded: { beforeJoin: excludedBeforeJoin, afterWindow: excludedAfterWindow } };
  }

  listTestnetDemoActivityReviews(user, challengeId) {
    this.assertDemoChallenge(challengeId);
    const challenge = this.getChallenge(challengeId);
    const isReviewer = this.isDemoReviewer(user, challenge);
    const isParticipant = this.isDemoParticipantId(user, challengeId);
    if (!isReviewer && !isParticipant) throw notFound('Activity review not found.');
    const rows = isReviewer
      ? this.db.prepare(`SELECT e.*,u.display_name,u.handle FROM testnet_demo_activity_evidence e
          JOIN users u ON u.id=e.user_id WHERE e.challenge_id=? ORDER BY e.created_at DESC`).all(challengeId)
      : this.db.prepare(`SELECT e.*,u.display_name,u.handle FROM testnet_demo_activity_evidence e
          JOIN users u ON u.id=e.user_id WHERE e.challenge_id=? AND e.user_id=? ORDER BY e.created_at DESC`).all(challengeId, user.id);
    return rows.map(row => ({
      id: row.id, challengeId: row.challenge_id, participantId: isReviewer ? row.user_id : undefined,
      displayName: row.display_name, handle: row.handle, totalSteps: row.total_steps,
      evidenceHash: row.evidence_hash, summary: JSON.parse(row.summary_json), status: row.status,
      reviewAcknowledged: Boolean(row.review_acknowledged), createdAt: row.created_at, reviewedAt: row.reviewed_at,
      reviewDueAt: this.reviewDueAt(row).toISOString(), reviewState: this.reviewState(row),
    }));
  }

  reviewTestnetDemoActivity(user, evidenceId, input) {
    const row = this.db.prepare('SELECT * FROM testnet_demo_activity_evidence WHERE id=?').get(evidenceId);
    if (!row) throw notFound('Activity review not found.');
    const { escalated } = this.assertReviewerOrEscalation(user, row);
    if (row.status !== 'pending') throw conflict('This activity evidence has already been reviewed.');
    const decision = input.decision;
    if (!['approve', 'reject'].includes(decision)) throw bad('Choose approve or reject.');
    const note = String(input.note ?? '').trim();
    if (decision === 'reject' && note.length < 3) throw bad('Say why you are rejecting this evidence.');
    if (decision === 'approve') {
      // Hard rules cannot be overridden by a reviewer.
      const assessment = this.assessTestnetDemoEvidence(user, evidenceId);
      if (!assessment.canApprove) throw bad(`Policy checks failed (${assessment.automated.failed.join(', ')}), so this cannot be approved.`);
      if (assessment.flags.some(flag => flag.severity === 'review') && input.acknowledgedFlags !== true) throw bad('Review the flagged items and confirm you have done so before approving.');
    }
    if (decision === 'approve' && this.db.prepare('SELECT 1 FROM reward_claims WHERE challenge_id=? AND user_id=?').get(row.challenge_id, row.user_id)) {
      throw conflict('This participant already has a reward claim for the challenge.');
    }
    transaction(this.db, () => {
      const result = this.db.prepare(`UPDATE testnet_demo_activity_evidence SET status=?,reviewed_by=?,review_acknowledged=1,reviewed_at=?,resolved_via=?
        WHERE id=? AND status='pending'`).run(decision === 'approve' ? 'approved' : 'rejected', user.id, this.iso(), escalated ? 'escalation' : null, evidenceId);
      if (result.changes !== 1) throw conflict('This activity evidence has already been reviewed.');
      // A declined review must not burn the participant's records: release them so genuine, longer evidence can be resubmitted.
      if (decision === 'reject') {
        this.db.prepare('DELETE FROM testnet_demo_activity_record_hashes WHERE evidence_id=?').run(evidenceId);
        this.db.prepare('DELETE FROM testnet_demo_record_registry WHERE evidence_id=?').run(evidenceId);
      }
      this.db.prepare('INSERT INTO testnet_demo_review_events (id,evidence_id,reviewer_id,action,note,created_at) VALUES (?,?,?,?,?,?)').run(id('rev'), evidenceId, user.id, decision, note, this.iso());
      this.audit(user.id, `testnet_demo.activity_${decision === 'approve' ? 'approved' : 'rejected'}`, 'challenge', row.challenge_id, { evidenceHash: row.evidence_hash, participantId: row.user_id, escalated });
    });
    return this.demoEvidence(evidenceId);
  }

  /**
   * Everything a reviewer needs to judge testnet evidence, computed from what was stored at submission.
   * "hardChecks" are rules the reviewer cannot override; "flags" are unusual patterns to look at, never accusations.
   * Passing every check means the policy was satisfied, not that someone physically walked.
   */
  assessTestnetDemoEvidence(user, evidenceId) {
    const row = this.db.prepare('SELECT * FROM testnet_demo_activity_evidence WHERE id=?').get(evidenceId);
    if (!row) throw notFound('Activity review not found.');
    const { challenge } = this.assertReviewerOrEscalation(user, row);
    const participant = this.db.prepare('SELECT display_name,handle FROM users WHERE id=?').get(row.user_id);
    const joinedAt = this.db.prepare('SELECT joined_at FROM challenge_participations WHERE challenge_id=? AND user_id=?').get(row.challenge_id, row.user_id)?.joined_at ?? null;
    const summary = JSON.parse(row.summary_json);
    const intervals = this.db.prepare('SELECT id_hash,start_ms,end_ms,steps FROM testnet_demo_record_registry WHERE evidence_id=? ORDER BY start_ms').all(evidenceId)
      .map(r => {
        const minutes = (Number(r.end_ms) - Number(r.start_ms)) / 60000;
        return { recordRef: String(r.id_hash).slice(0, 10), startMs: Number(r.start_ms), endMs: Number(r.end_ms), minutes: Math.round(minutes * 10) / 10, steps: Number(r.steps), stepsPerMinute: Math.round((Number(r.steps) / Math.max(minutes, 1 / 60)) * 10) / 10 };
      });
    const joinedMs = joinedAt ? Date.parse(joinedAt) : null;
    const others = this.db.prepare('SELECT start_ms,end_ms,steps FROM testnet_demo_record_registry WHERE challenge_id=? AND user_id<>?').all(row.challenge_id, row.user_id);
    const nearDuplicateSteps = intervals.reduce((sum, r) => sum + (others.some(o => nearDuplicate({ startMs: r.startMs, endMs: r.endMs, count: r.steps }, o)) ? r.steps : 0), 0);
    const reusedRecords = this.db.prepare('SELECT COUNT(*) c FROM testnet_demo_activity_record_hashes h WHERE h.evidence_id<>? AND h.record_hash IN (SELECT id_hash FROM testnet_demo_record_registry WHERE evidence_id=?)').get(evidenceId, evidenceId).c;
    const binding = this.db.prepare('SELECT user_id,bound_at FROM testnet_demo_device_bindings WHERE challenge_id=? AND user_id=?').get(row.challenge_id, row.user_id);
    const bindingElsewhere = binding ? this.db.prepare('SELECT COUNT(*) c FROM testnet_demo_device_bindings b WHERE b.challenge_id=? AND b.user_id<>? AND b.device_hash=(SELECT device_hash FROM testnet_demo_device_bindings WHERE challenge_id=? AND user_id=?)').get(row.challenge_id, row.user_id, row.challenge_id, row.user_id).c : 0;
    const origins = [...new Set(summary.map(day => day.dataOrigin))];
    const claim = this.db.prepare('SELECT status FROM reward_claims WHERE challenge_id=? AND user_id=?').get(row.challenge_id, row.user_id);
    const hasIntervals = intervals.length > 0;
    const hardChecks = [
      { id: 'target', label: 'Meets the step target', pass: (() => { const earlier = this.activityStepsForChallenge(row.user_id, challenge, row.status === 'approved' ? [] : [row]); return Math.max(Number(row.total_steps), Number(earlier)) >= Number(challenge.target_steps); })(), detail: `${row.total_steps} reviewable steps in this submission; ${this.activityStepsForChallenge(row.user_id, challenge, row.status === 'approved' ? [] : [row])} counting what was already approved, against a target of ${challenge.target_steps}.` },
      { id: 'after-join', label: 'All activity started after joining', pass: hasIntervals && joinedMs !== null ? intervals.every(r => r.startMs >= joinedMs) : joinedMs !== null, detail: joinedAt ? `Joined ${joinedAt}.` : 'Join time unavailable.' },
      ...(challenge.window_minutes ? [{ id: 'sprint-window', label: `Within ${challenge.window_minutes} minutes of joining`, pass: joinedMs !== null && intervals.length > 0 && intervals.every(r => r.endMs <= joinedMs + challenge.window_minutes * 60_000), detail: `A ${challenge.window_minutes}-minute sprint counts only activity that ends within ${challenge.window_minutes} minutes after joining.` }] : []),
      { id: 'window', label: 'Inside the challenge dates', pass: summary.every(day => day.localDate >= challenge.starts_on && day.localDate <= challenge.ends_on), detail: `Challenge runs ${challenge.starts_on} to ${challenge.ends_on}.` },
      { id: 'source', label: 'Allowed recording sources only', pass: summary.every(day => ['actively-recorded', 'automatically-recorded'].includes(day.recordingMethod) && day.dataOrigin !== 'com.walklab.healthconnect'), detail: 'Manual, unknown and Walk-generated records are refused at submission.' },
      { id: 'not-reused', label: 'No record reused from another submission', pass: Number(reusedRecords) === 0, detail: `${reusedRecords} reused record identifiers.` },
      { id: 'no-near-duplicate', label: 'Not a copy of another account’s activity', pass: Number(row.total_steps) === 0 || nearDuplicateSteps / Number(row.total_steps) < 0.3, detail: `${nearDuplicateSteps} steps match other accounts’ intervals (limit 30%).` },
      { id: 'device', label: 'App install bound to this account only', pass: Boolean(binding) && Number(bindingElsewhere) === 0, detail: binding ? `Bound ${binding.bound_at}; other accounts on the same install: ${bindingElsewhere}.` : 'No binding recorded.' },
      { id: 'no-claim', label: 'No reward claim already made', pass: !claim, detail: claim ? `Existing claim: ${claim.status}.` : 'No claim yet.' },
    ];
    const flags = [];
    for (const r of intervals) {
      if (r.stepsPerMinute > 160) flags.push({ id: 'high-rate', severity: 'review', detail: `${r.steps} steps in ${r.minutes} min (${r.stepsPerMinute}/min) starting ${new Date(r.startMs).toISOString()} is faster than a sustained brisk run (submissions above 240/min are refused outright).` });
      if (r.minutes > 360) flags.push({ id: 'long-interval', severity: 'note', detail: `One record spans ${Math.round(r.minutes / 60 * 10) / 10} hours.` });
    }
    const overlaps = [];
    for (let i = 0; i < intervals.length; i++) for (let j = i + 1; j < intervals.length; j++) {
      const a = intervals[i], b = intervals[j];
      const overlap = Math.min(a.endMs, b.endMs) - Math.max(a.startMs, b.startMs);
      if (overlap > 0 && overlap / Math.min(a.endMs - a.startMs, b.endMs - b.startMs) > 0.5) overlaps.push([a.recordRef, b.recordRef]);
    }
    if (overlaps.length) flags.push({ id: 'overlap', severity: 'review', detail: `${overlaps.length} pairs of records overlap by more than half. Overlapping sources can be counted twice in this total.` });
    if (intervals.length >= 5 && new Set(intervals.map(r => r.steps)).size === 1) flags.push({ id: 'uniform', severity: 'review', detail: 'Every record has exactly the same step count.' });
    if (intervals.length >= 5 && intervals.every(r => r.steps % 100 === 0)) flags.push({ id: 'round-numbers', severity: 'note', detail: 'Every record is a round multiple of 100 steps.' });
    if (joinedMs !== null) {
      const hoursSinceJoin = Math.max((Date.parse(row.created_at) - joinedMs) / 3600_000, 0.01);
      if (Number(row.total_steps) / hoursSinceJoin > 3000) flags.push({ id: 'fast-after-join', severity: 'review', detail: `${row.total_steps} steps within ${Math.round(hoursSinceJoin * 10) / 10} h of joining (${Math.round(Number(row.total_steps) / hoursSinceJoin)}/h on average).` });
    }
    if (origins.length > 1) flags.push({ id: 'multiple-sources', severity: 'note', detail: `${origins.length} different recording sources.` });
    const events = this.db.prepare('SELECT e.action,e.note,e.created_at,u.handle reviewer FROM testnet_demo_review_events e JOIN users u ON u.id=e.reviewer_id WHERE e.evidence_id=? ORDER BY e.created_at').all(evidenceId);
    const failed = hardChecks.filter(check => !check.pass);
    // Remote-review context: computed only from data Walk already holds. These are indicators for a human to weigh, never proof either way.
    const hourly = Array.from({ length: 24 }, () => 0);
    for (const r of intervals) { const mid = new Date((r.startMs + r.endMs) / 2).getUTCHours(); hourly[mid] += r.steps; }
    const sorted = intervals.map(r => [r.startMs, r.endMs]).sort((a, b) => a[0] - b[0]);
    let longestGapHours = 0; for (let i = 1; i < sorted.length; i++) longestGapHours = Math.max(longestGapHours, (sorted[i][0] - sorted[i - 1][1]) / 3600_000);
    const activeMinutes = Math.round(intervals.reduce((t, r) => t + r.minutes, 0));
    const topHour = Math.max(...hourly); const total = Number(row.total_steps) || 1;
    const distribution = hasIntervals ? { hoursUtc: hourly, activeMinutes, firstMs: sorted[0][0], lastMs: sorted.at(-1)[1], longestGapHours: Math.round(longestGapHours * 10) / 10, topHourShare: Math.round(topHour / total * 100) } : null;
    const priorRows = this.db.prepare("SELECT status,COUNT(*) c FROM testnet_demo_activity_evidence WHERE user_id=? AND id<>? GROUP BY status").all(row.user_id, evidenceId);
    const prior = { approved: 0, rejected: 0, pending: 0 }; for (const p of priorRows) if (p.status in prior) prior[p.status] = Number(p.c);
    const peers = this.db.prepare("SELECT total_steps FROM testnet_demo_activity_evidence WHERE challenge_id=? AND id<>? AND status IN ('pending','approved') ORDER BY total_steps").all(row.challenge_id, evidenceId).map(p => Number(p.total_steps));
    const peerComparison = peers.length >= 3 ? { others: peers.length, median: peers[Math.floor(peers.length / 2)], max: peers.at(-1) } : { others: peers.length, median: null, max: null };
    const reviewFlagCount = flags.filter(f => f.severity === 'review').length;
    const risk = { level: reviewFlagCount ? 'attention' : flags.length ? 'notes' : 'none', reviewItems: reviewFlagCount, notes: flags.length - reviewFlagCount, meaning: 'Indicators are patterns that deserve a look. They are not proof of cheating, and their absence is not proof of walking.' };
    return {
      distribution, prior, peerComparison, risk, impact: this.approvalImpact(row, challenge, participant),
      id: row.id, status: row.status, submittedAt: row.created_at, reviewedAt: row.reviewed_at,
      participant: { displayName: participant.display_name, handle: participant.handle },
      challenge: { id: challenge.id, title: challenge.title, targetSteps: Number(challenge.target_steps), startsOn: challenge.starts_on, endsOn: challenge.ends_on, joinedAt },
      totalSteps: Number(row.total_steps), evidenceHash: row.evidence_hash,
      sources: origins.map(origin => ({ dataOrigin: origin, steps: summary.filter(day => day.dataOrigin === origin).reduce((t, d) => t + d.steps, 0), records: summary.filter(day => day.dataOrigin === origin).reduce((t, d) => t + d.recordCount, 0) })),
      daily: summary, intervals: hasIntervals ? intervals : null,
      excluded: 'Records that are manual, Walk-generated, before joining, outside the dates or in the future cause the whole submission to be refused, so no partially excluded activity is stored. Anything the phone filtered out before sending is not visible here.',
      hardChecks, flags,
      automated: { result: failed.length ? 'policy-checks-failed' : 'policy-checks-passed', failed: failed.map(check => check.id), productionVerification: 'not-available (production attestation is disabled and fails closed)' },
      human: { status: row.status === 'pending' ? (events.at(-1)?.action === 'hold' ? 'on-hold' : events.at(-1)?.action === 'request_evidence' ? 'more-evidence-requested' : 'not-yet-reviewed') : row.status, events },
      canApprove: row.status === 'pending' && failed.length === 0,
      limitations: [
        'Health Connect records are written by apps on the participant’s phone; Walk cannot prove the steps came from walking.',
        'A modified or emulated phone could produce records that look genuine. Device binding limits one install to one account per challenge; it does not detect a fake device.',
        'Reinstalling Walk or clearing its data creates a new install identity.',
        'Duplicate checks only compare against evidence already submitted to Walk.',
        'This is testnet human review with test funds. It is not production verification and not proof of physical movement.',
      ],
    };
  }

  /** What approving would change for this participant, in plain terms: counted steps now and after, milestones newly reached, reward newly claimable. */
  approvalImpact(row, challenge, participant) {
    const pending = row.status === 'pending';
    const now = this.activityStepsForChallenge(row.user_id, challenge);
    const after = pending ? this.activityStepsForChallenge(row.user_id, challenge, [row]) : now;
    const milestones = this.db.prepare('SELECT title,target_steps,reward_shannons FROM campaign_milestones WHERE challenge_id=? ORDER BY idx').all(challenge.id)
      .map(m => ({ title: m.title, targetSteps: Number(m.target_steps), rewardShannons: String(m.reward_shannons), reachedNow: now >= Number(m.target_steps), reachedAfter: after >= Number(m.target_steps) }));
    const mode = challenge.milestone_mode ? challenge.milestone_mode : 'fixed';
    const newly = milestones.filter(m => m.reachedAfter && !m.reachedNow);
    let unlocked = 0n;
    if (mode === 'cumulative') unlocked = newly.reduce((t, m) => t + BigInt(m.rewardShannons), 0n);
    else if (mode === 'highest') { const topNow = [...milestones].reverse().find(m => m.reachedNow); const topAfter = [...milestones].reverse().find(m => m.reachedAfter); unlocked = BigInt(topAfter?.rewardShannons ?? 0) - BigInt(topNow?.rewardShannons ?? 0); }
    else if (now < Number(challenge.target_steps) && after >= Number(challenge.target_steps)) unlocked = BigInt(challenge.reward_per_user ?? 0);
    const who = '@' + participant.handle; const ck = v => (Number(v) / 1e8).toString() + ' CKB';
    const goal = mode === 'fixed' ? Number(challenge.target_steps).toLocaleString('en-US') + ' steps' : milestones.length + ' milestones';
    const summary = pending
      ? ('Approving counts ' + (after - now).toLocaleString('en-US') + ' more steps for ' + who + ' (' + now.toLocaleString('en-US') + ' to ' + after.toLocaleString('en-US') + ' counted). ' + (newly.length ? 'That reaches ' + newly.map(m => m.title).join(', ') + (unlocked > 0n ? ' and makes ' + ck(unlocked) + ' claimable.' : '.') : mode === 'fixed' ? (after >= Number(challenge.target_steps) ? 'The goal is already met.' : 'The ' + goal + ' goal is not reached yet.') : 'No new milestone is reached yet.'))
      : ('This evidence is already ' + row.status + '. ' + who + ' has ' + now.toLocaleString('en-US') + ' counted steps.');
    return { mode, targetSteps: Number(challenge.target_steps), rewardPerUserShannons: String(challenge.reward_per_user ?? '0'), milestones, countedNow: now, countedAfter: after, newlyReached: newly.map(m => m.title), rewardUnlockedShannons: unlocked.toString(), summary };
  }

  /** Reviewer actions that do not decide the outcome: hold, ask for more evidence, or add a note. Recorded in an audit trail. */
  recordTestnetDemoReviewAction(user, evidenceId, input) {
    const row = this.db.prepare('SELECT * FROM testnet_demo_activity_evidence WHERE id=?').get(evidenceId);
    if (!row) throw notFound('Activity review not found.');
    this.assertDemoReviewer(user, row.challenge_id, row.user_id);
    if (row.status !== 'pending') throw conflict('This activity evidence has already been decided.');
    const action = input.action;
    if (!['hold', 'request_evidence', 'note'].includes(action)) throw bad('Choose hold, request evidence or note.');
    const note = String(input.note ?? '').trim();
    if (note.length < 3 || note.length > 500) throw bad('Add a note of 3–500 characters.');
    this.db.prepare('INSERT INTO testnet_demo_review_events (id,evidence_id,reviewer_id,action,note,created_at) VALUES (?,?,?,?,?,?)').run(id('rev'), evidenceId, user.id, action, note, this.iso());
    this.audit(user.id, `testnet_demo.review_${action}`, 'challenge', row.challenge_id, { evidenceHash: row.evidence_hash });
    return { recorded: true };
  }

  assertDemoChallenge(challengeId) {
    const policy = this.demoPolicy;
    const inPolicy = Boolean(policy?.mode === 'human-review-v1' && policy.challengeIds.has(challengeId));
    if (this.rewardNetwork !== 'testnet' || (!inPolicy && !this.isRoleBasedChallenge(challengeId))) {
      throw notFound('Testnet activity review is not enabled for this challenge.');
    }
    const challenge = this.getChallenge(challengeId);
    if (challenge.funding_status !== 'confirmed' || challenge.status !== 'active') {
      throw forbidden('Testnet review is limited to the funded active demonstration challenge.');
    }
    return challenge;
  }

  assertDemoParticipant(user, challengeId) {
    const challenge = this.assertDemoChallenge(challengeId);
    if (!this.isDemoParticipantId(user, challengeId)) { // a sponsor of OTHER campaigns may take part; sponsoring their own is refused below
      throw forbidden('This account is not an authorized participant in the testnet demonstration.');
    }
    if (challenge.sponsor_id === user.id) throw forbidden('The sponsor cannot submit or claim activity for its own challenge.');
    return challenge;
  }

  /** Role-based review (in addition to the legacy policy file, which keeps working unchanged for the challenges it lists):
   *  a campaign created by an authorised sponsor is reviewable once funded; its own sponsor (or an evidence reviewer) reviews, and only
   *  accounts holding BOTH the reward_participant and wallet_user roles can submit evidence. Nobody holds these roles until an administrator grants them. */
  hasRole(userId, role) { return Boolean(this.admin?.hasCapability(userId, role)); }
  isRoleBasedChallenge(challengeId) {
    if (!this.admin) return false;
    const row = this.db.prepare('SELECT sponsor_id,funding_status FROM sponsored_challenges WHERE id=?').get(challengeId);
    return Boolean(row && row.funding_status === 'confirmed' && this.hasRole(row.sponsor_id, 'sponsor'));
  }
  isDemoParticipantId(user, challengeId) {
    // The legacy allowlist still grants its listed people, but is no longer the only way in: the default access policy applies too.
    if (this.demoPolicy?.mode === 'human-review-v1' && this.demoPolicy.challengeIds.has(challengeId) && this.demoPolicy.participantIds.has(user.id)) return true;
    if (!this.isRoleBasedChallenge(challengeId)) return false;
    const sponsor = this.db.prepare('SELECT sponsor_id FROM sponsored_challenges WHERE id=?').get(challengeId)?.sponsor_id;
    return user.id !== sponsor && this.hasRole(user.id, 'reward_participant') && this.hasRole(user.id, 'wallet_user');
  }

  isDemoReviewer(user, challenge) {
    if (this.rewardNetwork !== 'testnet') return false;
    if (this.demoPolicy?.mode === 'human-review-v1' && this.demoPolicy.challengeIds.has(challenge.id)) {
      if (this.demoPolicy.reviewerIds.has(user.id) && user.role === 'sponsor' && challenge.sponsor_id === user.id) return true;
    }
    if (!this.isRoleBasedChallenge(challenge.id)) return false;
    return (challenge.sponsor_id === user.id && this.hasRole(user.id, 'sponsor')) || (this.hasRole(user.id, 'reviewer') && user.id !== challenge.sponsor_id);
  }

  /** Effective personal claim deadline (ms): the later of the campaign claim deadline (end of that UTC day) and 72 hours after the participant's latest approval; null when nothing is approved. */
  claimUntilMs(challenge, userId) {
    const lastDay = challenge.claim_deadline && challenge.claim_deadline > challenge.ends_on ? challenge.claim_deadline : challenge.ends_on;
    const approvedAt = this.db.prepare("SELECT MAX(reviewed_at) at FROM testnet_demo_activity_evidence WHERE challenge_id=? AND user_id=? AND status='approved'").get(challenge.id, userId)?.at;
    if (!approvedAt) return null;
    return Math.max(Date.parse(`${lastDay}T23:59:59.999Z`), Date.parse(approvedAt) + CLAIM_GRACE_HOURS * 3600000);
  }

  /** What a participant needs to see about their evidence: when it was submitted, when the review is due, its state, and their personal claim deadline. */
  reviewTimeline(user, challenge) {
    const row = this.db.prepare('SELECT * FROM testnet_demo_activity_evidence WHERE challenge_id=? AND user_id=? ORDER BY created_at DESC, rowid DESC LIMIT 1').get(challenge.id, user.id);
    if (!row) return null;
    const until = this.claimUntilMs(challenge, user.id);
    const lastNote = this.db.prepare("SELECT action,note FROM testnet_demo_review_events WHERE evidence_id=? AND action IN ('request_evidence','hold','note') ORDER BY created_at DESC, rowid DESC LIMIT 1").get(row.id) ?? null;
    return { state: this.reviewState(row), submittedAt: row.created_at, dueAt: this.reviewDueAt(row).toISOString(), decidedAt: row.reviewed_at ?? null,
      resolvedByEscalation: row.resolved_via === 'escalation', claimUntil: until ? new Date(until).toISOString() : null, reviewerRequest: lastNote?.action === 'request_evidence' ? lastNote.note : null };
  }

  reviewDueAt(row) { return new Date(Date.parse(row.created_at) + REVIEW_DEADLINE_HOURS * 3600000); }

  /** pending | overdue | requires-clarification | approved | rejected | resolved-through-escalation */
  reviewState(row) {
    if (row.status === 'approved' || row.status === 'rejected') return row.resolved_via === 'escalation' ? 'resolved-through-escalation' : row.status;
    if (this.now() > this.reviewDueAt(row)) return 'overdue';
    const last = this.db.prepare('SELECT action FROM testnet_demo_review_events WHERE evidence_id=? ORDER BY created_at DESC, rowid DESC LIMIT 1').get(row.id)?.action;
    return last === 'request_evidence' ? 'requires-clarification' : 'pending';
  }

  isDemoAdmin(user, challengeId) {
    return Boolean(this.rewardNetwork === 'testnet' && this.demoPolicy?.mode === 'human-review-v1'
      && this.demoPolicy.challengeIds.has(challengeId) && this.demoPolicy.adminReviewerIds?.has(user.id));
  }

  /** The campaign's sponsor reviewer, or - only for evidence past its review deadline - the host-authorized administrative reviewer. */
  assertReviewerOrEscalation(user, row) {
    const challenge = this.assertDemoChallenge(row.challenge_id);
    if (this.isDemoReviewer(user, challenge)) { if (user.id === row.user_id) throw forbidden('A participant cannot review their own activity.'); return { challenge, escalated: false }; }
    if (this.isDemoAdmin(user, row.challenge_id)) {
      if (user.id === row.user_id) throw forbidden('A participant cannot review their own activity.');
      if (row.status === 'pending' && this.now() <= this.reviewDueAt(row)) throw forbidden(`The sponsor still has until ${this.reviewDueAt(row).toISOString()} to review this. Escalation opens afterwards.`);
      return { challenge, escalated: true };
    }
    throw forbidden('Only the host-authorized sponsor can review this testnet evidence.');
  }

  /** Administrative reviewer's queue: evidence past its review deadline, across the authorised demonstration campaigns. */
  listOverdueReviews(user) {
    const ids = this.demoPolicy?.challengeIds ? [...this.demoPolicy.challengeIds].filter(c => this.isDemoAdmin(user, c)) : [];
    if (!ids.length) throw forbidden('Administrative review access is required.');
    return ids.flatMap(cid => this.db.prepare("SELECT * FROM testnet_demo_activity_evidence WHERE challenge_id=? AND status='pending'").all(cid))
      .filter(row => this.reviewState(row) === 'overdue')
      .map(row => ({ id: row.id, challengeId: row.challenge_id, totalSteps: row.total_steps, submittedAt: row.created_at, dueAt: this.reviewDueAt(row).toISOString() }));
  }

  assertDemoReviewer(user, challengeId, participantId) {
    const challenge = this.assertDemoChallenge(challengeId);
    if (!this.isDemoReviewer(user, challenge)) throw forbidden('Only the host-authorized sponsor can review this testnet evidence.');
    if (user.id === participantId) throw forbidden('A participant cannot review their own activity.');
    return challenge;
  }

  demoEvidence(evidenceId) {
    const row = this.db.prepare('SELECT * FROM testnet_demo_activity_evidence WHERE id=?').get(evidenceId);
    if (!row) throw notFound('Activity review not found.');
    return {
      id: row.id, challengeId: row.challenge_id, totalSteps: row.total_steps,
      evidenceHash: row.evidence_hash, summary: JSON.parse(row.summary_json), status: row.status,
      reviewAcknowledged: Boolean(row.review_acknowledged), createdAt: row.created_at, reviewedAt: row.reviewed_at,
      reviewDueAt: this.reviewDueAt(row).toISOString(), reviewState: this.reviewState(row),
    };
  }

  demoReviewStatus(user, challenge) {
    if (!this.isDemoParticipantId(user, challenge.id)) return null;
    const row = this.db.prepare(`SELECT status,total_steps FROM testnet_demo_activity_evidence
      WHERE challenge_id=? AND user_id=? ORDER BY created_at DESC LIMIT 1`).get(challenge.id, user.id);
    return row ? { status: row.status, totalSteps: row.total_steps } : { status: 'not-submitted', totalSteps: 0 };
  }

  /** What a participant has handed in and what became of it. Approved steps are what count; nothing here is ever added twice (a record can back only one submission). */
  myActivitySummary(userId, challenge, countedSteps) {
    const rows = this.db.prepare('SELECT status,total_steps,created_at FROM testnet_demo_activity_evidence WHERE challenge_id=? AND user_id=? ORDER BY created_at').all(challenge.id, userId);
    const sum = status => rows.filter(r => r.status === status).reduce((t, r) => t + Number(r.total_steps), 0);
    const count = status => rows.filter(r => r.status === status).length;
    const pending = count('pending'), approved = count('approved');
    // A time-boxed sprint takes one submission; a multi-day campaign accepts more once the earlier one has been decided.
    const canSubmitMore = pending === 0 && !(challenge.window_minutes != null && approved > 0);
    return { countedSteps: Number(countedSteps), submissions: rows.length, pendingSteps: sum('pending'), pendingCount: pending, approvedSteps: sum('approved'), approvedCount: approved,
      rejectedSteps: sum('rejected'), rejectedCount: count('rejected'), lastSubmittedAt: rows.length ? rows[rows.length - 1].created_at : null, canSubmitMore };
  }

  activityStepsForChallenge(userId, challenge, extraEvidence = []) {
    const production = this.db.prepare(`SELECT local_date,steps FROM verified_activity
      WHERE user_id=? AND local_date BETWEEN ? AND ? AND source='health-connect'`).all(userId, challenge.starts_on, challenge.ends_on);
    const daily = new Map(production.map(row => [row.local_date, Number(row.steps)]));
    const allowlistedDemo = this.rewardNetwork === 'testnet' && this.isDemoParticipantId({ id: userId }, challenge.id);
    if (allowlistedDemo) {
      const approved = this.db.prepare(`SELECT summary_json FROM testnet_demo_activity_evidence
        WHERE challenge_id=? AND user_id=? AND status='approved'`).all(challenge.id, userId).concat(extraEvidence);
      const approvedDaily = new Map();
      for (const row of approved) {
        for (const day of JSON.parse(row.summary_json)) {
          approvedDaily.set(day.localDate, (approvedDaily.get(day.localDate) ?? 0) + Number(day.steps));
        }
      }
      for (const [date, steps] of approvedDaily) daily.set(date, Math.max(daily.get(date) ?? 0, steps));
    }
    return [...daily.values()].reduce((total, steps) => total + steps, 0);
  }

  leaderboard(user, communityId, from, to) {
    if (!this.membership(communityId, user.id)) throw forbidden('Community membership is required.');
    const start = isValidDay(from ?? '') ? from : '0000-01-01';
    const end = isValidDay(to ?? '') ? to : '9999-12-31';
    return this.db.prepare(`SELECT u.id user_id,u.display_name,u.handle,
      COALESCE(SUM(a.steps),0) steps,COUNT(a.local_date) active_days
      FROM community_memberships m JOIN users u ON u.id=m.user_id
      LEFT JOIN verified_activity a ON a.user_id=u.id AND a.local_date BETWEEN ? AND ?
      WHERE m.community_id=? GROUP BY u.id ORDER BY steps DESC,u.handle ASC`).all(start, end, communityId)
      .map((entry, index) => ({ ...entry, rank: index + 1 }));
  }

  // ---- Social step sharing: opt-in, self-reported daily totals, social features only (never rewards). ----
  /**
   * Ownership policy for shared steps. One app install feeds social totals for ONE account at a time.
   * - The first account to turn sharing on from an install claims it; it may share up to the last 35 days.
   * - Another account on the same install is refused until the phone owner deliberately re-links it.
   * - Re-linking takes effect from the NEXT day (UTC date + 1): the new account can only share later days, so the
   *   same day is never counted for both accounts, and earlier days stay with the account that shared them.
   * - Totals that match another account's history exactly (3+ days of 500+ steps) are refused.
   * Limits: reinstalling or clearing app data produces a new install id; a tampered client can lie about anything.
   */
  socialDeviceHash(deviceId) {
    const value = String(deviceId ?? '');
    if (!/^[A-Za-z0-9_.-]{6,128}$/.test(value)) throw bad('This app version did not send a device binding. Update Walk and try again.');
    return sha256(`walk-social-install:${value}`);
  }

  activeSocialLink(deviceHash) {
    return this.db.prepare('SELECT * FROM social_device_links WHERE device_hash=? AND unlinked_at IS NULL').get(deviceHash);
  }

  socialSharing(user, deviceId) {
    const row = this.db.prepare('SELECT enabled FROM social_sharing WHERE user_id=?').get(user.id);
    const result = { enabled: Boolean(row?.enabled), purpose: 'social-only' };
    if (deviceId !== undefined && deviceId !== null) {
      const link = this.activeSocialLink(this.socialDeviceHash(deviceId));
      result.device = !link ? 'unlinked' : link.user_id === user.id ? 'linked-to-you' : 'linked-elsewhere';
      result.firstDate = link && link.user_id === user.id ? link.first_date : undefined;
      if (link && link.user_id !== user.id) result.linkedHandle = this.db.prepare('SELECT handle FROM users WHERE id=?').get(link.user_id)?.handle;
    }
    return result;
  }

  setSocialSharing(user, input) {
    const enabled = input.enabled === true;
    transaction(this.db, () => {
      if (enabled) {
        const hash = this.socialDeviceHash(input.deviceId);
        const link = this.activeSocialLink(hash);
        if (link && link.user_id !== user.id) throw conflict('This phone’s step history is linked to another Walk account. Re-link it to this account only if the phone now belongs to you.');
        if (!link) {
          const earliest = new Date(this.now().getTime() - 34 * 86400_000).toISOString().slice(0, 10);
          this.db.prepare('INSERT INTO social_device_links (id,device_hash,user_id,first_date,linked_at) VALUES (?,?,?,?,?)').run(id('sdl'), hash, user.id, earliest, this.iso());
        }
      }
      this.db.prepare(`INSERT INTO social_sharing (user_id,enabled,updated_at) VALUES (?,?,?)
        ON CONFLICT(user_id) DO UPDATE SET enabled=excluded.enabled,updated_at=excluded.updated_at`).run(user.id, Number(enabled), this.iso());
      // Data minimisation: turning sharing off removes what was shared. The install stays linked to this account.
      if (!enabled) this.db.prepare('DELETE FROM social_daily_steps WHERE user_id=?').run(user.id);
      this.audit(user.id, enabled ? 'social.sharing_enabled' : 'social.sharing_disabled', 'user', user.id, {});
    });
    return this.socialSharing(user, input.deviceId);
  }

  relinkSocialDevice(user, input) {
    if (input.confirm !== true) throw bad('Confirm that this phone now belongs to this account.');
    const hash = this.socialDeviceHash(input.deviceId);
    let firstDate;
    transaction(this.db, () => {
      const link = this.activeSocialLink(hash);
      if (link && link.user_id === user.id) { firstDate = link.first_date; return; }
      // The new account starts the day AFTER the later of the server's UTC date and the person's local date, so no time zone can count a day for both accounts.
      const utcToday = this.now().toISOString().slice(0, 10);
      const local = isValidDay(String(input.localDate ?? '')) && Math.abs(new Date(`${input.localDate}T12:00:00Z`) - new Date(`${utcToday}T12:00:00Z`)) <= 86400_000 ? input.localDate : utcToday;
      firstDate = new Date(new Date(`${local > utcToday ? local : utcToday}T12:00:00Z`).getTime() + 86400_000).toISOString().slice(0, 10);
      if (link) this.db.prepare('UPDATE social_device_links SET unlinked_at=? WHERE id=?').run(this.iso(), link.id);
      this.db.prepare('INSERT INTO social_device_links (id,device_hash,user_id,first_date,linked_at) VALUES (?,?,?,?,?)').run(id('sdl'), hash, user.id, firstDate, this.iso());
      this.audit(user.id, 'social.device_relinked', 'user', user.id, { previousAccount: link?.user_id ?? null, firstDate });
    });
    return { linked: true, firstDate };
  }

  /** Shared daily totals. Every attempt leaves a diagnostic row (reason code and day count only), so a person whose steps never arrive can be explained without exposing their activity. */
  submitSocialSteps(user, input) {
    const days = Array.isArray(input?.days) ? input.days.length : null;
    try {
      const result = this.submitSocialStepsChecked(user, input);
      recordSyncDiagnostic(this.db, { userId: user.id, kind: 'social_steps', outcome: 'accepted', reason: result.saved === 0 ? 'accepted_nothing_new' : 'accepted', days, detail: result.ignoredBeforeLink ? `ignored_before_link:${result.ignoredBeforeLink}` : null, now: this.now() });
      return result;
    } catch (error) {
      recordSyncDiagnostic(this.db, { userId: user.id, kind: 'social_steps', outcome: 'rejected', reason: syncReason(error.message), days, now: this.now() });
      throw error;
    }
  }

  submitSocialStepsChecked(user, input) {
    if (!this.socialSharing(user).enabled) throw forbidden('Turn on step sharing before sharing daily totals.');
    const hash = this.socialDeviceHash(input.deviceId);
    let link = this.activeSocialLink(hash);
    if (!link) { // sharing was switched on before install links existed: the first account to upload claims the install
      link = { id: id('sdl'), device_hash: hash, user_id: user.id, first_date: new Date(this.now().getTime() - 34 * 86400_000).toISOString().slice(0, 10) };
      this.db.prepare('INSERT INTO social_device_links (id,device_hash,user_id,first_date,linked_at) VALUES (?,?,?,?,?)').run(link.id, hash, user.id, link.first_date, this.iso());
    }
    if (link.user_id !== user.id) throw forbidden('This phone’s step history is linked to another Walk account, so it was not shared.');
    const days = Array.isArray(input.days) ? input.days : [];
    if (!days.length || days.length > 31) throw bad('Send between 1 and 31 daily totals.');
    const today = this.now();
    const latest = new Date(today.getTime() + 86400_000).toISOString().slice(0, 10); // tolerate time zones ahead of UTC
    const earliest = new Date(today.getTime() - 35 * 86400_000).toISOString().slice(0, 10);
    const rows = new Map();
    for (const day of days) {
      if (!isValidDay(String(day?.localDate ?? ''))) throw bad('Each daily total needs a valid date.');
      if (day.localDate > latest || day.localDate < earliest) throw bad('Daily totals must be from the last 35 days.');
      const steps = Number(day.steps);
      if (!Number.isInteger(steps) || steps < 0 || steps > 100_000) throw bad('Daily steps must be a whole number from 0 to 100,000.');
      rows.set(day.localDate, steps);
    }
    // Days before this account's link date belong to an earlier account on this phone (or predate the link).
    let ignored = 0;
    for (const localDate of [...rows.keys()]) if (localDate < link.first_date) { rows.delete(localDate); ignored += 1; }
    const identical = [...rows].filter(([localDate, steps]) => steps >= 500
      && this.db.prepare('SELECT 1 FROM social_daily_steps WHERE user_id<>? AND local_date=? AND steps=?').get(user.id, localDate, steps)).length;
    if (identical >= 3) throw conflict('These daily totals match another account’s step history exactly, so they were not shared. One person’s steps can count for one account only.');
    const stamp = this.iso();
    transaction(this.db, () => {
      for (const [localDate, steps] of rows) {
        this.db.prepare(`INSERT INTO social_daily_steps (user_id,local_date,steps,reported_at) VALUES (?,?,?,?)
          ON CONFLICT(user_id,local_date) DO UPDATE SET steps=excluded.steps,reported_at=excluded.reported_at`).run(user.id, localDate, steps, stamp);
      }
    });
    return { saved: rows.size, ignoredBeforeLink: ignored, firstDate: link.first_date };
  }

  /** Ranks community members who chose to share. Members who did not are only counted, never named. */
  /** One card per community the caller belongs to. Only opted-in members' self-reported totals are summed; nothing is invented. */
  socialOverview(user, from, to) {
    const end = isValidDay(to ?? '') ? to : this.now().toISOString().slice(0, 10);
    const start = isValidDay(from ?? '') ? from : new Date(new Date(`${end}T12:00:00Z`).getTime() - 6 * 86400_000).toISOString().slice(0, 10);
    if (start > end || (new Date(`${end}T12:00:00Z`) - new Date(`${start}T12:00:00Z`)) / 86400_000 > 31) throw bad('Choose a range of at most 31 days.');
    const mine = this.db.prepare('SELECT enabled FROM social_sharing WHERE user_id=?').get(user.id);
    const communities = this.listCommunities(user).map(community => {
      const rows = this.db.prepare(`SELECT m.user_id,COALESCE(SUM(s.steps),0) steps,COUNT(s.local_date) days,
          COALESCE(SUM(CASE WHEN s.local_date=? THEN s.steps ELSE 0 END),0) today
        FROM community_memberships m JOIN social_sharing g ON g.user_id=m.user_id AND g.enabled=1
        LEFT JOIN social_daily_steps s ON s.user_id=m.user_id AND s.local_date BETWEEN ? AND ?
        WHERE m.community_id=? GROUP BY m.user_id ORDER BY steps DESC`).all(end, start, end, community.id);
      // Definitions: members = everyone in the community; consenting = turned sharing on; with data = at least one shared day in this period (a shared 0 is genuine data).
      // Someone who consented but has shared nothing in the period has NO DATA: they are not ranked, not shown as 0 steps and not counted as sharing.
      const withData = rows.filter(row => Number(row.days) > 0);
      const me = rows.find(row => row.user_id === user.id);
      const meHasData = Boolean(me) && Number(me.days) > 0;
      const rank = meHasData ? 1 + withData.filter(row => Number(row.steps) > Number(me.steps)).length : null;
      const goal = this.db.prepare('SELECT weekly_steps FROM community_goals WHERE community_id=?').get(community.id);
      const challenges = this.db.prepare(`SELECT id,title,target_steps,starts_on,ends_on,
          (SELECT COUNT(*) FROM challenge_participations p WHERE p.challenge_id=c.id) participant_count
        FROM sponsored_challenges c WHERE c.community_id=? AND c.status='active' AND c.starts_on<=? AND c.ends_on>=? ORDER BY c.ends_on`).all(community.id, end, end);
      return {
        id: community.id, name: community.name, role: community.role, member_count: Number(community.member_count),
        sharing_count: withData.length, consenting_count: rows.length, no_data_count: rows.length - withData.length,
        total_steps: withData.reduce((sum, row) => sum + Number(row.steps), 0), today_steps: withData.reduce((sum, row) => sum + Number(row.today), 0),
        my_steps: meHasData ? Number(me.steps) : null, my_state: !me ? 'not-sharing' : meHasData ? 'recorded' : 'no-data', my_rank: rank, goal_steps: goal ? Number(goal.weekly_steps) : null,
        test_challenges: this.db.prepare('SELECT * FROM test_races WHERE community_id=? AND ends_at>? ORDER BY created_at DESC').all(community.id, this.iso()).map(race => { const r = this.testRaceSummary(user, race); return { id: r.id, title: r.title, kind: r.kind, state: r.state, participantCount: r.participantCount, joined: r.joined }; }),
        active_challenges: challenges.map(c => ({ ...c, target_steps: Number(c.target_steps), participant_count: Number(c.participant_count) })),
      };
    });
    // Each person counted once, however many of my communities they share with me.
    const unique = this.db.prepare(`SELECT COALESCE(SUM(t.steps),0) steps FROM (
        SELECT s.user_id,SUM(s.steps) steps FROM social_daily_steps s JOIN social_sharing g ON g.user_id=s.user_id AND g.enabled=1
        WHERE s.local_date BETWEEN ? AND ? AND s.user_id IN (
          SELECT DISTINCT m2.user_id FROM community_memberships m2 WHERE m2.community_id IN (SELECT community_id FROM community_memberships WHERE user_id=?))
        GROUP BY s.user_id) t`).get(start, end, user.id);
    return { from: start, to: end, sharing: Boolean(mine?.enabled), unique_total_steps: Number(unique.steps), communities };
  }

  setCommunityGoal(user, communityId, input) {
    const member = this.membership(communityId, user.id);
    if (!member || !['owner', 'moderator'].includes(member.role)) throw forbidden('Only a community owner or moderator can set its goal.');
    if (input.weeklySteps === null) { this.db.prepare('DELETE FROM community_goals WHERE community_id=?').run(communityId); return { goal: null }; }
    const steps = Number(input.weeklySteps);
    if (!Number.isInteger(steps) || steps < 1000 || steps > 10_000_000) throw bad('A weekly goal must be a whole number from 1,000 to 10,000,000 steps.');
    this.db.prepare(`INSERT INTO community_goals (community_id,weekly_steps,set_by,updated_at) VALUES (?,?,?,?)
      ON CONFLICT(community_id) DO UPDATE SET weekly_steps=excluded.weekly_steps,set_by=excluded.set_by,updated_at=excluded.updated_at`).run(communityId, steps, user.id, this.iso());
    return { goal: { weeklySteps: steps } };
  }

  // ---------- development-only multi-user test challenges (no funding, no rewards, no achievements) ----------

  /** Tester feedback. Signed-in only, rate limited, stores only what the person typed plus the app version. */
  submitFeedback(user, input) {
    const category = ['bug', 'confusing', 'idea', 'other'].includes(input.category) ? input.category : 'other';
    const message = requiredText(input.message, 5, 1500, 'message');
    const since = new Date(this.now().getTime() - 86400_000).toISOString();
    if (this.db.prepare('SELECT COUNT(*) c FROM feedback WHERE user_id=? AND created_at>?').get(user.id, since).c >= 10) throw conflict('You have sent 10 messages today. Please try again tomorrow.');
    const feedbackId = id('fdb');
    this.db.prepare('INSERT INTO feedback (id,user_id,category,message,app_version,screen,created_at) VALUES (?,?,?,?,?,?,?)')
      .run(feedbackId, user.id, category, message, String(input.appVersion ?? '').slice(0, 40) || null, String(input.screen ?? '').slice(0, 60) || null, this.iso());
    return { received: true, id: feedbackId };
  }

  // ---- Friends: requests, privacy controls, friend ranking. Social only. ----
  areFriends(a, b) {
    return Boolean(this.db.prepare("SELECT 1 FROM friendships WHERE status='accepted' AND ((requester_id=? AND addressee_id=?) OR (requester_id=? AND addressee_id=?))").get(a, b, b, a));
  }

  friendSettings(userId) {
    const row = this.db.prepare('SELECT discoverable,friends_see_steps FROM friend_settings WHERE user_id=?').get(userId);
    return { discoverable: row ? Boolean(row.discoverable) : true, friendsSeeSteps: row ? Boolean(row.friends_see_steps) : true };
  }

  setFriendSettings(user, input) {
    const current = this.friendSettings(user.id);
    const next = { discoverable: input.discoverable === undefined ? current.discoverable : input.discoverable === true, friendsSeeSteps: input.friendsSeeSteps === undefined ? current.friendsSeeSteps : input.friendsSeeSteps === true };
    this.db.prepare(`INSERT INTO friend_settings (user_id,discoverable,friends_see_steps) VALUES (?,?,?)
      ON CONFLICT(user_id) DO UPDATE SET discoverable=excluded.discoverable,friends_see_steps=excluded.friends_see_steps`).run(user.id, Number(next.discoverable), Number(next.friendsSeeSteps));
    this.audit(user.id, 'friends.settings_changed', 'user', user.id, next);
    return next;
  }

  listFriends(user) {
    const rows = this.db.prepare(`SELECT f.id,f.status,f.requester_id,f.addressee_id,f.created_at,u.id other_id,u.display_name,u.handle
      FROM friendships f JOIN users u ON u.id=CASE WHEN f.requester_id=? THEN f.addressee_id ELSE f.requester_id END
      WHERE (f.requester_id=? OR f.addressee_id=?) AND f.status<>'declined' ORDER BY u.handle`).all(user.id, user.id, user.id);
    const person = row => ({ requestId: row.id, userId: row.other_id, displayName: row.display_name, handle: row.handle });
    return {
      friends: rows.filter(r => r.status === 'accepted').map(person),
      incoming: rows.filter(r => r.status === 'pending' && r.addressee_id === user.id).map(person),
      outgoing: rows.filter(r => r.status === 'pending' && r.requester_id === user.id).map(person),
      settings: this.friendSettings(user.id),
    };
  }

  /** Handle search needs at least 3 characters and returns names only. People who turned discoverability off are found by their exact handle only. */
  searchPeople(user, query) {
    const q = String(query ?? '').trim().toLowerCase().replace(/^@/, '');
    if (q.length < 3) return { people: [] };
    const rows = this.db.prepare("SELECT id,display_name,handle FROM users WHERE id<>? AND (handle=? OR handle LIKE ? ESCAPE '\\') ORDER BY handle LIMIT 10").all(user.id, q, `${q.replace(/[%_\\]/g, match => `\\${match}`)}%`);
    const people = rows.filter(row => row.handle === q || this.friendSettings(row.id).discoverable).map(row => {
      const link = this.db.prepare("SELECT status,requester_id FROM friendships WHERE (requester_id=? AND addressee_id=?) OR (requester_id=? AND addressee_id=?)").get(user.id, row.id, row.id, user.id);
      return { userId: row.id, displayName: row.display_name, handle: row.handle, relation: !link ? 'none' : link.status === 'accepted' ? 'friends' : link.status === 'declined' ? (link.requester_id === user.id ? 'declined' : 'none') : link.requester_id === user.id ? 'requested' : 'incoming' };
    });
    return { people };
  }

  sendFriendRequest(user, input) {
    const handle = String(input.handle ?? '').trim().toLowerCase().replace(/^@/, '');
    const target = this.db.prepare('SELECT id,display_name,handle FROM users WHERE handle=?').get(handle);
    if (!target) throw notFound('No Walk account has that handle.');
    if (target.id === user.id) throw bad('You cannot add yourself.');
    const existing = this.db.prepare("SELECT * FROM friendships WHERE (requester_id=? AND addressee_id=?) OR (requester_id=? AND addressee_id=?)").get(user.id, target.id, target.id, user.id);
    if (existing) {
      if (existing.status === 'accepted') throw conflict('You are already friends.');
      if (existing.status === 'pending' && existing.requester_id === target.id) { // they asked first: accepting is the natural result
        this.db.prepare("UPDATE friendships SET status='accepted',responded_at=? WHERE id=?").run(this.iso(), existing.id);
        this.audit(user.id, 'friends.accepted', 'friendship', existing.id, {});
        return { status: 'accepted' };
      }
      if (existing.status === 'pending') throw conflict('Your request is already waiting for a reply.');
      if (existing.requester_id === user.id) throw conflict('This person has not accepted your earlier request.');
      this.db.prepare("UPDATE friendships SET requester_id=?,addressee_id=?,status='pending',created_at=?,responded_at=NULL WHERE id=?").run(user.id, target.id, this.iso(), existing.id);
      return { status: 'requested' };
    }
    const outgoing = this.db.prepare("SELECT COUNT(*) c FROM friendships WHERE requester_id=? AND status='pending'").get(user.id).c;
    if (outgoing >= 20) throw conflict('You have 20 requests waiting. Wait for replies before sending more.');
    const requestId = id('frd');
    this.db.prepare("INSERT INTO friendships (id,requester_id,addressee_id,status,created_at) VALUES (?,?,?,'pending',?)").run(requestId, user.id, target.id, this.iso());
    this.audit(user.id, 'friends.requested', 'friendship', requestId, {});
    return { status: 'requested' };
  }

  respondToFriendRequest(user, requestId, input) {
    const row = this.db.prepare('SELECT * FROM friendships WHERE id=?').get(requestId);
    if (!row || row.addressee_id !== user.id || row.status !== 'pending') throw notFound('Friend request not found.');
    const status = input.accept === true ? 'accepted' : 'declined';
    this.db.prepare('UPDATE friendships SET status=?,responded_at=? WHERE id=?').run(status, this.iso(), requestId);
    this.audit(user.id, `friends.${status}`, 'friendship', requestId, {});
    return { status };
  }

  removeFriend(user, friendId) {
    this.db.prepare("DELETE FROM friendships WHERE (requester_id=? AND addressee_id=?) OR (requester_id=? AND addressee_id=?)").run(user.id, friendId, friendId, user.id);
    this.audit(user.id, 'friends.removed', 'user', user.id, { friendId });
    return { removed: true };
  }

  /** You plus accepted friends who share steps AND allow friends to see them. Same social ledger as communities; never rewards. */
  friendLeaderboard(user, from, to) {
    const end = isValidDay(to ?? '') ? to : this.now().toISOString().slice(0, 10);
    const start = isValidDay(from ?? '') ? from : new Date(new Date(`${end}T12:00:00Z`).getTime() - 6 * 86400_000).toISOString().slice(0, 10);
    if (start > end || (new Date(`${end}T12:00:00Z`) - new Date(`${start}T12:00:00Z`)) / 86400_000 > 31) throw bad('Choose a range of at most 31 days.');
    const friendIds = this.listFriends(user).friends.map(f => f.userId);
    const candidates = [user.id, ...friendIds];
    const entries = [];
    let hidden = 0;
    for (const userId of candidates) {
      const isMe = userId === user.id;
      const shares = Boolean(this.db.prepare('SELECT 1 FROM social_sharing WHERE user_id=? AND enabled=1').get(userId));
      if (!isMe && (!shares || !this.friendSettings(userId).friendsSeeSteps)) { hidden += 1; continue; }
      const person = this.db.prepare('SELECT display_name,handle FROM users WHERE id=?').get(userId);
      const row = this.db.prepare('SELECT COALESCE(SUM(steps),0) steps,COUNT(*) days FROM social_daily_steps WHERE user_id=? AND local_date BETWEEN ? AND ?').get(userId, start, end);
      entries.push({ userId, displayName: person.display_name, handle: person.handle, steps: Number(row.steps), days: Number(row.days), isYou: isMe, hasData: Number(row.days) > 0 });
    }
    entries.sort((a, b) => b.steps - a.steps || a.handle.localeCompare(b.handle));
    const ranked = entries.reduce((list, entry, index) => { list.push({ ...entry, rank: index > 0 && entry.steps === list[index - 1].steps ? list[index - 1].rank : index + 1 }); return list; }, []);
    return { from: start, to: end, entries: ranked, hidden, friendCount: friendIds.length, source: 'self-reported daily totals from friends who share steps and allow friends to see them; social only' };
  }

  // ---- Free challenges: created by ordinary users and community organisers. Social only: no money, no rewards, self-reported daily totals. ----
  createFreeChallenge(user, input) {
    const title = requiredText(input.title, 3, 60, 'title');
    const description = String(input.description ?? '').trim().slice(0, 400);
    const template = String(input.template ?? '');
    if (!FREE_CHALLENGE_TEMPLATES.includes(template)) throw bad('Choose one of the artwork templates.');
    const kind = input.kind;
    if (!['total', 'days'].includes(kind)) throw bad('Choose total steps or days reaching a daily goal.');
    const participation = input.participation === 'community' ? 'community' : 'individual';
    const visibility = input.visibility === 'private' ? 'private' : 'public';
    const startsOn = String(input.startsOn ?? '');
    const endsOn = String(input.endsOn ?? '');
    if (!isValidDay(startsOn) || !isValidDay(endsOn)) throw bad('Choose valid start and end dates.');
    const today = this.now().toISOString().slice(0, 10);
    const dayMs = 86400_000;
    if (startsOn < new Date(this.now().getTime() - dayMs).toISOString().slice(0, 10)) throw bad('The start date cannot be in the past.');
    const span = Math.round((new Date(`${endsOn}T12:00:00Z`) - new Date(`${startsOn}T12:00:00Z`)) / dayMs) + 1;
    if (span < 1 || span > 60) throw bad('A challenge lasts between 1 and 60 days.');
    let target; let dailySteps = null;
    if (kind === 'total') target = clampInteger(input.target, 1000, 1_000_000, 'target steps');
    else { dailySteps = clampInteger(input.dailySteps, 1000, 50_000, 'daily steps'); target = clampInteger(input.target, 1, span, 'days to reach'); }
    let communityId = null;
    if (participation === 'community') {
      if (kind !== 'total') throw bad('Community challenges use a combined step total.');
      communityId = String(input.communityId ?? '');
      const membership = this.membership(communityId, user.id);
      if (!membership || !['owner', 'moderator'].includes(membership.role)) throw forbidden('Only a community owner or moderator can start a community challenge.');
    }
    const challengeId = id('fch');
    const code = opaqueToken().slice(0, 10);
    transaction(this.db, () => {
      this.db.prepare(`INSERT INTO free_challenges (id,creator_id,community_id,title,description,template,kind,target,daily_steps,starts_on,ends_on,visibility,participation,invite_code,created_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(challengeId, user.id, communityId, title, description, template, kind, target, dailySteps, startsOn, endsOn, visibility, participation, code, this.iso());
      this.db.prepare('INSERT INTO free_challenge_participants (challenge_id,user_id,joined_on,joined_at) VALUES (?,?,?,?)').run(challengeId, user.id, today, this.iso());
      this.audit(user.id, 'free_challenge.created', 'free_challenge', challengeId, { kind, target, participation, visibility });
    });
    return this.freeChallengeDetail(user, challengeId);
  }

  canSeeFreeChallenge(user, challenge, joined) {
    if (challenge.creator_id === user.id || joined) return true;
    if (this.db.prepare('SELECT 1 FROM free_challenge_invites WHERE challenge_id=? AND user_id=?').get(challenge.id, user.id)) return true;
    if (challenge.participation === 'community') return Boolean(this.membership(challenge.community_id, user.id));
    return challenge.visibility === 'public';
  }

  freeChallengeState(challenge) {
    const today = this.now().toISOString().slice(0, 10);
    if (challenge.status === 'cancelled') return 'cancelled';
    return today < challenge.starts_on ? 'upcoming' : today > challenge.ends_on ? 'ended' : 'active';
  }

  /** Progress counts consented daily totals from the later of the challenge start and the day the person joined. */
  freeChallengeProgress(challenge, participant) {
    const from = participant.joined_on > challenge.starts_on ? participant.joined_on : challenge.starts_on;
    const rows = this.db.prepare(`SELECT s.local_date,s.steps FROM social_daily_steps s JOIN social_sharing g ON g.user_id=s.user_id AND g.enabled=1
      WHERE s.user_id=? AND s.local_date BETWEEN ? AND ?`).all(participant.user_id, from, challenge.ends_on);
    const sharing = Boolean(this.db.prepare('SELECT 1 FROM social_sharing WHERE user_id=? AND enabled=1').get(participant.user_id));
    const value = challenge.kind === 'total' ? rows.reduce((sum, row) => sum + row.steps, 0) : rows.filter(row => row.steps >= challenge.daily_steps).length;
    return { value, hasData: rows.length > 0, sharing };
  }

  freeChallengeSummary(user, challenge) {
    const participants = this.db.prepare('SELECT p.*,u.display_name,u.handle FROM free_challenge_participants p JOIN users u ON u.id=p.user_id WHERE p.challenge_id=?').all(challenge.id);
    const mine = participants.find(row => row.user_id === user.id);
    const entries = participants.map(row => ({ ...this.freeChallengeProgress(challenge, row), user_id: row.user_id, display_name: row.display_name, handle: row.handle, is_you: row.user_id === user.id }));
    const combined = entries.reduce((sum, entry) => sum + entry.value, 0);
    const progress = challenge.participation === 'community' ? combined : (entries.find(entry => entry.is_you)?.value ?? 0);
    return {
      id: challenge.id, title: challenge.title, description: challenge.description, template: challenge.template, kind: challenge.kind, target: challenge.target, dailySteps: challenge.daily_steps,
      startsOn: challenge.starts_on, endsOn: challenge.ends_on, visibility: challenge.visibility, participation: challenge.participation, communityId: challenge.community_id,
      state: this.freeChallengeState(challenge), participantCount: participants.length, joined: Boolean(mine),
      invitedByFriend: !mine && Boolean(this.db.prepare('SELECT 1 FROM free_challenge_invites WHERE challenge_id=? AND user_id=?').get(challenge.id, user.id)), createdByYou: challenge.creator_id === user.id,
      progress, completed: progress >= challenge.target, entries, source: 'self-reported daily totals from participants who turned sharing on; social only, no rewards',
    };
  }

  freeChallengeDetail(user, challengeId) {
    const challenge = this.db.prepare('SELECT * FROM free_challenges WHERE id=?').get(challengeId);
    if (!challenge) throw notFound('Challenge not found.');
    const joined = this.db.prepare('SELECT 1 FROM free_challenge_participants WHERE challenge_id=? AND user_id=?').get(challengeId, user.id);
    if (!this.canSeeFreeChallenge(user, challenge, joined)) throw notFound('Challenge not found.');
    const summary = this.freeChallengeSummary(user, challenge);
    // Only participants who consented AND have shared at least one day in the window are ranked. Consenting participants with no data are listed as 'no-data-yet' (never as 0 steps); others are only counted.
    const sharers = summary.entries.filter(entry => entry.sharing);
    const withData = sharers.filter(entry => entry.hasData).sort((x, y) => y.value - x.value || x.handle.localeCompare(y.handle))
      .reduce((list, entry, index) => { list.push({ ...entry, state: 'recorded', rank: index > 0 && entry.value === list[index - 1].value ? list[index - 1].rank : index + 1 }); return list; }, []);
    const noData = sharers.filter(entry => !entry.hasData).map(entry => ({ ...entry, state: 'no-data-yet', rank: null }));
    return { ...summary, entries: [...withData, ...noData], withDataCount: withData.length, noDataCount: noData.length, notSharing: summary.entries.length - sharers.length, inviteCode: challenge.creator_id === user.id ? challenge.invite_code : undefined };
  }

  listFreeChallenges(user) {
    return this.db.prepare('SELECT * FROM free_challenges ORDER BY created_at DESC LIMIT 100').all()
      .filter(challenge => this.canSeeFreeChallenge(user, challenge, this.db.prepare('SELECT 1 FROM free_challenge_participants WHERE challenge_id=? AND user_id=?').get(challenge.id, user.id)))
      .map(challenge => { const { entries, ...rest } = this.freeChallengeSummary(user, challenge); return rest; });
  }

  joinFreeChallenge(user, challengeId, input = {}) {
    const challenge = this.db.prepare('SELECT * FROM free_challenges WHERE id=?').get(challengeId);
    if (!challenge) throw notFound('Challenge not found.');
    const code = String(input.inviteCode ?? '');
    const invited = code && code === challenge.invite_code;
    if (!invited && !this.canSeeFreeChallenge(user, challenge, false)) throw notFound('Challenge not found.');
    const invitedByFriend = Boolean(this.db.prepare('SELECT 1 FROM free_challenge_invites WHERE challenge_id=? AND user_id=?').get(challengeId, user.id));
    if (challenge.visibility === 'private' && !invited && !invitedByFriend && challenge.creator_id !== user.id && challenge.participation !== 'community') throw forbidden('This challenge is private. Ask the organiser for the invite code.');
    if (challenge.participation === 'community' && !this.membership(challenge.community_id, user.id)) throw forbidden('Join the community to take part in this challenge.');
    const state = this.freeChallengeState(challenge);
    if (state === 'ended' || state === 'cancelled') throw conflict(`This challenge is ${state}.`);
    this.db.prepare('INSERT OR IGNORE INTO free_challenge_participants (challenge_id,user_id,joined_on,joined_at) VALUES (?,?,?,?)').run(challengeId, user.id, this.now().toISOString().slice(0, 10), this.iso());
    this.audit(user.id, 'free_challenge.joined', 'free_challenge', challengeId, {});
    return this.freeChallengeDetail(user, challengeId);
  }

  /** A participant can invite one of their accepted friends; the friend then sees it and can join without a code. */
  inviteFriendToFreeChallenge(user, challengeId, input) {
    const challenge = this.db.prepare('SELECT * FROM free_challenges WHERE id=?').get(challengeId);
    if (!challenge) throw notFound('Challenge not found.');
    if (!this.db.prepare('SELECT 1 FROM free_challenge_participants WHERE challenge_id=? AND user_id=?').get(challengeId, user.id)) throw forbidden('Join the challenge before inviting friends.');
    const state = this.freeChallengeState(challenge);
    if (state === 'ended' || state === 'cancelled') throw conflict(`This challenge is ${state}.`);
    const friendId = String(input.userId ?? '');
    if (!this.areFriends(user.id, friendId)) throw forbidden('You can only invite accepted friends.');
    this.db.prepare('INSERT OR IGNORE INTO free_challenge_invites (challenge_id,user_id,invited_by,created_at) VALUES (?,?,?,?)').run(challengeId, friendId, user.id, this.iso());
    this.audit(user.id, 'free_challenge.friend_invited', 'free_challenge', challengeId, { friendId });
    return { invited: true };
  }

  /** Invite codes let a person find a private challenge. */
  joinFreeChallengeByCode(user, input) {
    const challenge = this.db.prepare('SELECT * FROM free_challenges WHERE invite_code=?').get(String(input.inviteCode ?? '').trim());
    if (!challenge) throw notFound('That invite code does not match a challenge.');
    return this.joinFreeChallenge(user, challenge.id, { inviteCode: challenge.invite_code });
  }

  leaveFreeChallenge(user, challengeId) {
    const challenge = this.db.prepare('SELECT * FROM free_challenges WHERE id=?').get(challengeId);
    if (!challenge) throw notFound('Challenge not found.');
    if (challenge.creator_id === user.id) throw conflict('The organiser cannot leave; cancel the challenge instead.');
    this.db.prepare('DELETE FROM free_challenge_participants WHERE challenge_id=? AND user_id=?').run(challengeId, user.id);
    return { left: true };
  }

  cancelFreeChallenge(user, challengeId) {
    const challenge = this.db.prepare('SELECT * FROM free_challenges WHERE id=?').get(challengeId);
    if (!challenge) throw notFound('Challenge not found.');
    if (challenge.creator_id !== user.id) throw forbidden('Only the organiser can cancel this challenge.');
    this.db.prepare("UPDATE free_challenges SET status='cancelled' WHERE id=?").run(challengeId);
    this.audit(user.id, 'free_challenge.cancelled', 'free_challenge', challengeId, {});
    return this.freeChallengeDetail(user, challengeId);
  }

  canCreateTestRace(user) {
    return user.role === 'admin' || this.hasRole(user.id, 'admin') || Boolean(this.demoPolicy?.reviewerIds?.has(user.id) && user.role === 'sponsor');
  }

  createTestRace(user, input) {
    if (!this.canCreateTestRace(user)) throw forbidden('Only an authorised administrator can create test challenges.');
    const kind = input.kind;
    if (!['race', 'team'].includes(kind)) throw bad('Choose a race or a team sprint.');
    const title = requiredText(input.title, 3, 60, 'title');
    const target = clampInteger(input.targetSteps, 50, 20000, 'target steps');
    const minutes = clampInteger(input.durationMinutes, 5, 1440, 'duration in minutes');
    let communityId = null;
    if (kind === 'team') {
      communityId = String(input.communityId ?? '');
      if (!this.membership(communityId, user.id)) throw bad('A team sprint needs a community you belong to.');
    }
    const raceId = id('trc');
    const now = this.now();
    this.db.prepare('INSERT INTO test_races (id,kind,title,community_id,target_steps,duration_minutes,created_by,created_at,ends_at) VALUES (?,?,?,?,?,?,?,?,?)')
      .run(raceId, kind, title, communityId, target, minutes, user.id, now.toISOString(), new Date(now.getTime() + minutes * 60_000).toISOString());
    this.audit(user.id, 'test_race.created', 'test_race', raceId, { kind, target, minutes });
    return this.testRaceDetail(user, raceId);
  }

  getTestRace(raceId) {
    const race = this.db.prepare('SELECT * FROM test_races WHERE id=?').get(raceId);
    if (!race) throw notFound('Test challenge not found.');
    return race;
  }

  canSeeTestRace(user, race) {
    return race.kind !== 'team' || Boolean(this.membership(race.community_id, user.id));
  }

  listTestRaces(user) {
    return this.db.prepare('SELECT * FROM test_races ORDER BY created_at DESC LIMIT 50').all()
      .filter(race => this.canSeeTestRace(user, race))
      .map(race => this.testRaceSummary(user, race));
  }

  testRaceSummary(user, race) {
    const now = this.now().toISOString();
    const rows = this.db.prepare('SELECT * FROM test_race_participants WHERE race_id=?').all(race.id);
    const mine = rows.find(row => row.user_id === user.id);
    const total = rows.reduce((sum, row) => sum + row.steps, 0);
    const done = race.kind === 'team' ? total >= race.target_steps : rows.some(row => row.finished_at);
    return {
      id: race.id, kind: race.kind, title: race.title, devOnly: true, label: 'Test challenge: no rewards, not counted in achievements',
      targetSteps: race.target_steps, durationMinutes: race.duration_minutes, createdAt: race.created_at, endsAt: race.ends_at,
      state: done ? 'completed' : now >= race.ends_at ? 'expired' : 'active', participantCount: rows.length, joined: Boolean(mine),
      teamSteps: race.kind === 'team' ? total : undefined, communityId: race.community_id, createdByYou: race.created_by === user.id,
    };
  }

  testRaceDetail(user, raceId) {
    const race = this.getTestRace(raceId);
    if (!this.canSeeTestRace(user, race)) throw notFound('Test challenge not found.');
    const summary = this.testRaceSummary(user, race);
    const rows = this.db.prepare(`SELECT p.*,u.display_name,u.handle FROM test_race_participants p JOIN users u ON u.id=p.user_id WHERE p.race_id=?`).all(raceId);
    // Finishers first by finish time, then everyone else by steps; equal results share a rank.
    const ordered = rows.sort((a, b) => {
      if (a.finished_at && b.finished_at) return a.finished_at.localeCompare(b.finished_at) || b.steps - a.steps;
      if (a.finished_at) return -1; if (b.finished_at) return 1;
      return b.steps - a.steps || a.handle.localeCompare(b.handle);
    });
    const key = row => row.finished_at ? `f:${row.finished_at}` : `s:${row.steps}`;
    const participants = ordered.reduce((out, row, index) => { out.push({ userId: row.user_id, displayName: row.display_name, handle: row.handle, steps: row.steps, finishedAt: row.finished_at, joinedAt: row.joined_at, isYou: row.user_id === user.id, rank: index > 0 && key(row) === key(ordered[index - 1]) ? out[index - 1].rank : index + 1 }); return out; }, []);
    const total = rows.reduce((sum, row) => sum + row.steps, 0);
    return { ...summary, participants, teamSteps: race.kind === 'team' ? total : undefined,
      winner: race.kind === 'race' ? (participants.find(p => p.finishedAt && p.rank === 1) ?? null) : null,
      rules: 'Only steps recorded by this phone after you joined count, up to the end time. One app install can back one account per test challenge. These steps are self-reported by the app: this is for testing, not verification, and never pays a reward.' };
  }

  joinTestRace(user, raceId, input) {
    const race = this.getTestRace(raceId);
    if (!this.canSeeTestRace(user, race)) throw notFound('Test challenge not found.');
    if (this.now().toISOString() >= race.ends_at) throw conflict('This test challenge has ended.');
    const deviceId = String(input.deviceId ?? '');
    if (!/^[A-Za-z0-9_.-]{6,128}$/.test(deviceId)) throw bad('This app version did not send a device binding. Update Walk and try again.');
    const deviceHash = sha256(`walk-install:${deviceId}`);
    const taken = this.db.prepare('SELECT user_id FROM test_race_participants WHERE race_id=? AND device_hash=?').get(raceId, deviceHash);
    if (taken && taken.user_id !== user.id) throw conflict('This app install already takes part with another account in this test challenge.');
    if (this.db.prepare('SELECT 1 FROM test_race_participants WHERE race_id=? AND user_id=?').get(raceId, user.id)) return this.testRaceDetail(user, raceId);
    this.db.prepare('INSERT INTO test_race_participants (race_id,user_id,device_hash,joined_at,updated_at) VALUES (?,?,?,?,?)').run(raceId, user.id, deviceHash, this.iso(), this.iso());
    this.audit(user.id, 'test_race.joined', 'test_race', raceId, {});
    return this.testRaceDetail(user, raceId);
  }

  /** The phone reports the steps it recorded since joined_at. The server bounds them by time and rate; a later correction replaces an earlier value until the end. */
  reportTestRaceProgress(user, raceId, input) {
    const race = this.getTestRace(raceId);
    const row = this.db.prepare('SELECT * FROM test_race_participants WHERE race_id=? AND user_id=?').get(raceId, user.id);
    if (!row) throw forbidden('Join this test challenge first.');
    const nowIso = this.iso();
    if (nowIso > race.ends_at) throw conflict('This test challenge has ended; results are final.');
    if (row.finished_at && race.kind === 'race') return this.testRaceDetail(user, raceId);
    const steps = clampInteger(input.steps, 0, 20000, 'steps');
    const minutes = Math.max((this.now().getTime() - Date.parse(row.joined_at)) / 60_000, 0);
    if (steps > Math.ceil(minutes * 240) + 20) throw bad('That is more steps than are possible since you joined, so it was not recorded.');
    const finishedAt = row.finished_at ?? (race.kind === 'race' && steps >= race.target_steps ? nowIso : null);
    this.db.prepare('UPDATE test_race_participants SET steps=?,updated_at=?,finished_at=? WHERE race_id=? AND user_id=?').run(steps, nowIso, finishedAt, raceId, user.id);
    return this.testRaceDetail(user, raceId);
  }

  /**
   * The one community "movement" view: a Monday-to-Sunday week of consented, self-reported daily totals.
   * It never reads the reward ledger. Missing data, zero steps and non-sharing members are reported separately.
   */
  communityMovement(user, communityId, weekStartInput, throughInput) {
    if (!this.membership(communityId, user.id)) throw forbidden('Community membership is required.');
    const weekStart = String(weekStartInput ?? '');
    if (!isValidDay(weekStart) || new Date(`${weekStart}T12:00:00Z`).getUTCDay() !== 1) throw bad('Choose the Monday that starts the week.');
    const addDays = (day, delta) => new Date(new Date(`${day}T12:00:00Z`).getTime() + delta * 86400_000).toISOString().slice(0, 10);
    const weekEnd = addDays(weekStart, 6);
    const todayUtc = this.now().toISOString().slice(0, 10);
    const through = isValidDay(String(throughInput ?? '')) && throughInput <= addDays(todayUtc, 1) ? throughInput : todayUtc;
    const countedEnd = through < weekStart ? addDays(weekStart, -1) : through < weekEnd ? through : weekEnd;
    const elapsed = Math.max(0, Math.round((new Date(`${countedEnd}T12:00:00Z`) - new Date(`${weekStart}T12:00:00Z`)) / 86400_000) + 1);
    const prevStart = addDays(weekStart, -7);
    const prevEnd = elapsed > 0 ? addDays(prevStart, elapsed - 1) : prevStart;
    const rows = this.db.prepare(`SELECT u.id user_id,u.display_name,u.handle,
        COALESCE(SUM(CASE WHEN s.local_date BETWEEN ? AND ? THEN s.steps END),0) steps,
        COUNT(CASE WHEN s.local_date BETWEEN ? AND ? THEN 1 END) active_days,
        COALESCE(SUM(CASE WHEN s.local_date BETWEEN ? AND ? THEN s.steps END),0) prev_steps,
        COUNT(CASE WHEN s.local_date BETWEEN ? AND ? THEN 1 END) prev_days
      FROM community_memberships m JOIN users u ON u.id=m.user_id
      JOIN social_sharing g ON g.user_id=u.id AND g.enabled=1
      LEFT JOIN social_daily_steps s ON s.user_id=u.id
      WHERE m.community_id=? GROUP BY u.id ORDER BY steps DESC,u.handle ASC`)
      .all(weekStart, weekEnd, weekStart, weekEnd, prevStart, prevEnd, prevStart, prevEnd, communityId);
    const entries = rows.map(row => ({ user_id: row.user_id, display_name: row.display_name, handle: row.handle, steps: Number(row.steps), active_days: Number(row.active_days),
      state: Number(row.active_days) === 0 ? 'no-data-yet' : 'recorded', is_you: row.user_id === user.id }))
      .reduce((ranked, entry) => { // only members with recorded data are ranked; ties share a rank
        if (entry.state !== 'recorded') { ranked.push({ ...entry, rank: null }); return ranked; }
        const prev = [...ranked].reverse().find(item => item.rank !== null);
        const position = ranked.filter(item => item.rank !== null).length + 1;
        ranked.push({ ...entry, rank: prev && entry.steps === prev.steps ? prev.rank : position }); return ranked;
      }, []);
    const memberCount = Number(this.db.prepare('SELECT COUNT(*) c FROM community_memberships WHERE community_id=?').get(communityId).c);
    const total = entries.reduce((sum, entry) => sum + entry.steps, 0);
    const previousKnown = rows.some(row => Number(row.prev_days) > 0);
    const previousTotal = rows.reduce((sum, row) => sum + Number(row.prev_steps), 0);
    const goal = this.db.prepare('SELECT weekly_steps FROM community_goals WHERE community_id=?').get(communityId);
    // Community milestones come only from real consented totals and real challenge results; none are invented.
    const lifetime = Number(this.db.prepare(`SELECT COALESCE(SUM(s.steps),0) t FROM community_memberships m
      JOIN social_sharing g ON g.user_id=m.user_id AND g.enabled=1 JOIN social_daily_steps s ON s.user_id=m.user_id
      WHERE m.community_id=? AND s.local_date>=substr(m.joined_at,1,10)`).get(communityId).t);
    const ladder = [100_000, 250_000, 500_000, 1_000_000, 2_500_000, 5_000_000, 10_000_000];
    const completedChallenges = this.db.prepare("SELECT * FROM free_challenges WHERE community_id=? AND status='active'").all(communityId)
      .map(challenge => this.freeChallengeSummary(user, challenge)).filter(challenge => challenge.completed).map(challenge => ({ id: challenge.id, title: challenge.title }));
    const milestones = { lifetimeSteps: lifetime, reached: ladder.filter(step => lifetime >= step), next: ladder.find(step => lifetime < step) ?? null, goalReachedThisWeek: Boolean(goal) && total >= Number(goal.weekly_steps), completedChallenges };
    const races = this.db.prepare("SELECT * FROM test_races WHERE community_id=? ORDER BY created_at DESC LIMIT 10").all(communityId).map(race => this.testRaceSummary(user, race));
    return {
      weekStart, weekEnd, through: countedEnd, elapsedDays: elapsed, weekComplete: countedEnd >= weekEnd, previousComparable: { from: prevStart, to: prevEnd },
      memberCount, consentingCount: entries.length, sharingCount: entries.filter(entry => entry.state === 'recorded').length, noDataCount: entries.filter(entry => entry.state !== 'recorded').length, notSharing: memberCount - entries.length,
      dataState: entries.length === 0 ? 'nobody-sharing' : entries.every(entry => entry.state === 'no-data-yet') ? 'sharing-but-no-data-yet' : 'ok',
      total, previousTotal: previousKnown ? previousTotal : null, changePercent: previousKnown && previousTotal > 0 ? Math.round(((total - previousTotal) / previousTotal) * 100) : null,
      goalSteps: goal ? Number(goal.weekly_steps) : null, milestones, entries, myEntry: entries.find(entry => entry.is_you) ?? null, testChallenges: races,
      source: 'self-reported daily totals from members who turned sharing on; never used for rewards',
    };
  }

  /** Lets the person who created a test challenge end it early. */
  cancelTestRace(user, raceId) {
    const race = this.getTestRace(raceId);
    if (race.created_by !== user.id && user.role !== 'admin' && !this.hasRole(user.id, 'admin')) throw forbidden('Only the creator or an administrator can end this test challenge.');
    this.db.prepare('UPDATE test_races SET ends_at=? WHERE id=? AND ends_at>?').run(this.iso(), raceId, this.iso());
    this.audit(user.id, 'test_race.ended_early', 'test_race', raceId, {});
    return this.testRaceDetail(user, raceId);
  }

  socialLeaderboard(user, communityId, from, to) {
    if (!this.membership(communityId, user.id)) throw forbidden('Community membership is required.');
    const end = isValidDay(to ?? '') ? to : this.now().toISOString().slice(0, 10);
    const start = isValidDay(from ?? '') ? from : new Date(new Date(`${end}T12:00:00Z`).getTime() - 6 * 86400_000).toISOString().slice(0, 10);
    if (start > end || (new Date(`${end}T12:00:00Z`) - new Date(`${start}T12:00:00Z`)) / 86400_000 > 31) throw bad('Choose a range of at most 31 days.');
    const entries = this.db.prepare(`SELECT u.id user_id,u.display_name,u.handle,
        COALESCE(SUM(s.steps),0) steps,COUNT(s.local_date) active_days
      FROM community_memberships m JOIN users u ON u.id=m.user_id
      JOIN social_sharing g ON g.user_id=u.id AND g.enabled=1
      LEFT JOIN social_daily_steps s ON s.user_id=u.id AND s.local_date BETWEEN ? AND ?
      WHERE m.community_id=? GROUP BY u.id ORDER BY steps DESC,u.handle ASC`).all(start, end, communityId)
      .map(entry => ({ ...entry, steps: Number(entry.steps), active_days: Number(entry.active_days), is_you: entry.user_id === user.id }))
      .reduce((ranked, entry, index) => { ranked.push({ ...entry, rank: index > 0 && entry.steps === ranked[index - 1].steps ? ranked[index - 1].rank : index + 1 }); return ranked; }, []);
    const total = this.db.prepare('SELECT COUNT(*) c FROM community_memberships WHERE community_id=?').get(communityId).c;
    return { from: start, to: end, source: 'self-reported-health-connect-totals', entries, notSharing: Number(total) - entries.length };
  }

  async createSponsoredChallenge(user, input) {
    if (this.rewardNetwork !== 'testnet') throw forbidden('Sponsored rewards are disabled outside the configured CKB testnet.');
    await this.assertTestnetNetwork();
    if (user.role !== 'sponsor') throw forbidden('Sponsor access is required.');
    await this.expireStaleUnfunded(user);
    this.admin?.ensurePolicyGrant(user.id);
    const grant = this.db.prepare('SELECT network,budget_cap_shannons,allocated_shannons,revoked_at FROM sponsor_grants WHERE user_id=?').get(user.id);
    if (!grant || grant.network !== 'testnet') throw forbidden('A host-authorized testnet sponsor grant is required.');
    if (grant.revoked_at) throw forbidden('Your sponsor permission has been revoked, so new campaigns cannot be created. Existing campaigns can still be managed.');
    let milestonePlan = null;
    if (Array.isArray(input.milestones)) {
      try {
        let people = input.maxRewardedParticipants;
        if (people === undefined || people === null || people === '') { // not chosen: derive the effective capacity from what the budget funds
          const one = planMilestones({ milestones: input.milestones, cumulative: input.cumulative === true, maxRewardedParticipants: 1 });
          people = (BigInt(input.budgetShannons) / one.perParticipantMax).toString();
          if (BigInt(people) < 1n) throw new RangeError('The budget does not fund even one person’s maximum reward.');
        }
        milestonePlan = planMilestones({ milestones: input.milestones, cumulative: input.cumulative === true, maxRewardedParticipants: people, budget: input.budgetShannons });
      } catch (error) { throw bad(error.message); }
      if (!milestonePlan.consistent) throw bad(`These milestones could cost ${milestonePlan.maxLiability} shannons if ${milestonePlan.maxRewardedParticipants} people finish them, but the budget is only ${milestonePlan.budget}.`);
      const biggest = milestonePlan.milestones.reduce((m, r) => (r.reward > m ? r.reward : m), 0n);
      input = { ...input, rewardPerUser: biggest.toString(), targetSteps: milestonePlan.milestones[0].target };
    }
    const budget = positiveAmount(input.budgetShannons, 'budgetShannons');
    const reward = positiveAmount(input.rewardPerUser, 'rewardPerUser');
    if (reward > budget) throw bad('Per-user reward cannot exceed the challenge budget.');
    if (!isValidDay(input.startsOn) || !isValidDay(input.endsOn) || input.startsOn > input.endsOn) throw bad('Challenge dates are invalid.');
    if (input.communityId && !this.membership(input.communityId, user.id)) throw forbidden('Sponsor must belong to the selected community.');
    const title = requiredText(input.title, 3, 80, 'title');
    const description = String(input.description ?? '').trim().slice(0, 500);
    const targetSteps = clampInteger(input.targetSteps, 1, 10_000_000, 'targetSteps');
    let maxRewarded = null;
    if (input.maxRewardedParticipants !== undefined && input.maxRewardedParticipants !== null && input.maxRewardedParticipants !== '') {
      maxRewarded = clampInteger(input.maxRewardedParticipants, 1, 100_000, 'maxRewardedParticipants');
      const liability = reward * BigInt(maxRewarded);
      if (liability > budget) throw bad(`Rewarding ${maxRewarded} people at ${reward} shannons needs a budget of at least ${liability}, but the budget is ${budget}.`);
    }
    // Every new campaign guarantees its reward places: capacity is explicit, or derived from what the budget funds, and shown before confirmation.
    const perParticipantMax = milestonePlan ? milestonePlan.perParticipantMax : reward;
    if (milestonePlan) maxRewarded = Number(milestonePlan.maxRewardedParticipants);
    else if (maxRewarded === null) maxRewarded = Number(budget / reward);
    if (maxRewarded < 1) throw bad('The budget must fund at least one reward.');
    let claimDeadline = null;
    if (input.claimDeadline) {
      if (!isValidDay(input.claimDeadline) || input.claimDeadline < input.endsOn) throw bad('The claim deadline must be a valid date on or after the end date.');
      claimDeadline = input.claimDeadline;
    }
    const windowMinutes = input.windowMinutes === undefined || input.windowMinutes === null ? null : clampInteger(input.windowMinutes, 5, 1440, 'windowMinutes');
    const challengeId = id('chl');
    transaction(this.db, () => {
      const current = this.db.prepare('SELECT network,budget_cap_shannons,allocated_shannons,cap_mode,revoked_at FROM sponsor_grants WHERE user_id=?').get(user.id);
      if (!current || current.network !== 'testnet') throw forbidden('A host-authorized testnet sponsor grant is required.');
      if (current.revoked_at) throw forbidden('Your sponsor permission has been revoked.');
      // The allowance is an administrative limit, separate from money: with no artificial cap the campaign must still be funded with genuine testnet CKB before it opens.
      if (current.cap_mode !== 'none' && BigInt(current.allocated_shannons) + budget > BigInt(current.budget_cap_shannons)) throw forbidden('The testnet sponsor budget cap has been reached.');
      this.db.prepare('UPDATE sponsor_grants SET allocated_shannons=? WHERE user_id=?')
        .run((BigInt(current.allocated_shannons) + budget).toString(), user.id);
    });
    let invoiceResult;
    try {
      invoiceResult = await this.fiber.createFundingInvoice({ amountShannons: budget.toString(), description: `Walk sponsor budget ${challengeId}` });
    } catch (error) {
      this.releaseSponsorBudget(user.id, budget);
      throw error;
    }
    const paymentHash = invoiceResult?.invoice?.data?.payment_hash;
    const invoiceAmount = invoiceResult?.invoice?.amount;
    let exactInvoiceAmount = false;
    try { exactInvoiceAmount = typeof invoiceAmount === 'string' && fromHex(invoiceAmount) === budget.toString(); } catch { /* Invalid Fiber amount is rejected below. */ }
    if (!/^0x[0-9a-fA-F]{64}$/.test(String(paymentHash)) || !invoiceResult.invoice_address
      || invoiceResult.invoice.currency !== 'Fibt'
      || !exactInvoiceAmount) {
      this.releaseSponsorBudget(user.id, budget);
      throw new Error('Fiber returned an invalid or incorrectly sized funding invoice.');
    }
    try {
      this.db.prepare(`INSERT INTO sponsored_challenges
        (id,sponsor_id,community_id,title,description,target_steps,starts_on,ends_on,reward_per_user,
         budget_shannons,reserved_shannons,paid_shannons,funding_status,funding_invoice,
         funding_payment_hash,status,created_at,window_minutes,max_rewarded,milestone_mode,allocation_mode,max_per_participant,claim_deadline,cover)
        VALUES (?,?,?,?,?,?,?,?,?,?,'0','0','pending',?,?,'draft',?,?,?,?,'reserved-at-join',?,?,?)`).run(
        challengeId, user.id, input.communityId ?? null, title, description, targetSteps,
        input.startsOn, input.endsOn, reward.toString(), budget.toString(), invoiceResult.invoice_address, paymentHash, this.iso(), windowMinutes, maxRewarded ?? (milestonePlan ? Number(milestonePlan.maxRewardedParticipants) : null), milestonePlan ? (milestonePlan.cumulative ? 'cumulative' : 'highest') : null,
        perParticipantMax.toString(), claimDeadline, coverKey(input.cover, milestonePlan ? 'milestones' : 'sponsored')
      );
      if (milestonePlan) for (const m of milestonePlan.milestones) this.db.prepare('INSERT INTO campaign_milestones (challenge_id,idx,title,target_steps,reward_shannons) VALUES (?,?,?,?,?)').run(challengeId, m.index, m.title, m.target, m.reward.toString());
    } catch (error) {
      this.releaseSponsorBudget(user.id, budget);
      throw error;
    }
    this.audit(user.id, 'challenge.funding_invoice_created', 'challenge', challengeId, { paymentHash, budget: budget.toString() });
    return this.getChallenge(challengeId);
  }

  /** Sponsor-only overview: budget arithmetic, participation, evidence waiting for review, claims and settlement receipts. Read-only. */
  sponsorDashboard(user) {
    if (user.role !== 'sponsor') throw forbidden('Sponsor access is required.');
    this.admin?.ensurePolicyGrant(user.id);
    const grant = this.db.prepare('SELECT network,budget_cap_shannons,allocated_shannons,granted_at,cap_mode,revoked_at FROM sponsor_grants WHERE user_id=?').get(user.id) ?? null;
    const challenges = this.db.prepare('SELECT * FROM sponsored_challenges WHERE sponsor_id=? ORDER BY created_at DESC').all(user.id).map(challenge => {
      const budget = BigInt(challenge.budget_shannons); const reserved = BigInt(challenge.reserved_shannons); const paid = BigInt(challenge.paid_shannons);
      const participants = this.db.prepare('SELECT COUNT(*) c FROM challenge_participations WHERE challenge_id=?').get(challenge.id).c;
      const evidence = this.db.prepare('SELECT status,COUNT(*) c FROM testnet_demo_activity_evidence WHERE challenge_id=? GROUP BY status').all(challenge.id);
      const claims = this.db.prepare(`SELECT c.id,c.status,c.amount_shannons,c.fiber_payment_hash,c.paid_at,c.failure_reason,u.display_name,u.handle
        FROM reward_claims c JOIN users u ON u.id=c.user_id WHERE c.challenge_id=? ORDER BY c.created_at`).all(challenge.id);
      const slots = BigInt(challenge.reward_per_user) > 0n ? Number(budget / BigInt(challenge.reward_per_user)) : 0;
      return {
        id: challenge.id, title: challenge.title, status: challenge.status, fundingStatus: challenge.funding_status, startsOn: challenge.starts_on, endsOn: challenge.ends_on,
        targetSteps: Number(challenge.target_steps), windowMinutes: challenge.window_minutes ?? null, rewardPerUser: challenge.reward_per_user, rewardSlots: slots,
        requiredFundingShannons: challenge.budget_shannons, reservedShannons: reserved.toString(), paidShannons: paid.toString(), remainingShannons: (budget - reserved - paid).toString(),
        allocation: (() => {
          const places = this.db.prepare('SELECT * FROM reward_places WHERE challenge_id=?').all(challenge.id);
          const claimedTotal = places.reduce((sum, p) => sum + BigInt(p.claimed_shannons), 0n);
          const releasedTotal = places.reduce((sum, p) => sum + BigInt(p.released_shannons), 0n);
          const milestoneCounts = challenge.milestone_mode ? this.db.prepare('SELECT m.idx,m.title,m.target_steps,(SELECT COUNT(*) FROM milestone_claims c WHERE c.challenge_id=m.challenge_id AND c.idx=m.idx) claimed FROM campaign_milestones m WHERE m.challenge_id=? ORDER BY m.idx').all(challenge.id) : [];
          return { policy: challenge.allocation_mode ?? 'first-valid-claim', modelMilestones: challenge.milestone_mode ?? null, maxPerParticipantShannons: challenge.max_per_participant ?? null, placesTotal: challenge.max_rewarded ?? null, placesReserved: places.length, placesAvailable: challenge.max_rewarded == null ? null : Math.max(0, challenge.max_rewarded - places.length),
            rewardedParticipants: places.filter(p => BigInt(p.claimed_shannons) > 0n).length, claimedShannons: claimedTotal.toString(), reservedShannons: reserved.toString(), releasedShannons: releasedTotal.toString(),
            refundableShannons: challenge.allocation_mode === 'reserved-at-join' ? (budget - reserved - paid).toString() : null, claimDeadline: challenge.claim_deadline ?? null, closedAt: challenge.closed_at ?? null, milestoneCompletion: milestoneCounts.map(m => ({ index: m.idx, title: m.title, targetSteps: m.target_steps, claimedBy: m.claimed })) };
        })(),
        participants, rewardsLeft: Math.max(0, slots - claims.filter(claim => claim.status !== 'failed').length),
        evidence: Object.fromEntries(evidence.map(row => [row.status, Number(row.c)])),
        reviews: (() => { const counts = { pending: 0, overdue: 0, approved: 0, rejected: 0, 'requires-clarification': 0, 'resolved-through-escalation': 0 }; for (const e of this.db.prepare('SELECT * FROM testnet_demo_activity_evidence WHERE challenge_id=?').all(challenge.id)) counts[this.reviewState(e)] += 1; return { ...counts, reviewDeadlineHours: REVIEW_DEADLINE_HOURS }; })(),
        claims: claims.map(claim => ({ id: claim.id, status: claim.status, amountShannons: claim.amount_shannons, participant: claim.display_name, handle: claim.handle, paidAt: claim.paid_at, receipt: claim.fiber_payment_hash ?? null, failureReason: claim.failure_reason ?? null })),
      };
    });
    return {
      network: 'testnet', grant: grant ? { capMode: grant.cap_mode, revoked: Boolean(grant.revoked_at), capShannons: grant.cap_mode === 'none' ? null : grant.budget_cap_shannons, allocatedShannons: grant.allocated_shannons, availableShannons: grant.cap_mode === 'none' ? null : (BigInt(grant.budget_cap_shannons) - BigInt(grant.allocated_shannons)).toString() } : null,
      challenges, note: 'Testnet funds only. Funding a challenge means paying its invoice from your own Fiber node; Walk never holds a balance for you.',
    };
  }

  /** What a sponsor needs to fund a campaign from an external wallet, or the receipt once it is funded. Settlement is read from Fiber, never assumed. */
  async campaignFunding(user, challengeId) {
    const challenge = this.getChallenge(challengeId);
    if (challenge.sponsor_id !== user.id) throw forbidden('Challenge sponsor access is required.');
    const base = { challengeId, title: challenge.title, amountShannons: challenge.budget_shannons, network: 'CKB testnet (Fiber, currency Fibt)' };
    if (challenge.funding_status === 'confirmed') {
      const viaWallet = challenge.funding_invoice === 'walk-wallet';
      return { ...base, status: 'funded', receipt: viaWallet
        ? { mechanism: 'Paid from your Walk Wallet balance. This is an internal ledger entry, not a Fiber payment.', fiberPaymentHash: null }
        : { mechanism: this.db.prepare("SELECT 1 FROM faucet_requests WHERE ref_kind='campaign_funding' AND ref_id=? AND status='settled'").get(challengeId)
            ? 'Paid by a genuine Fiber payment from the Walk testnet faucet (a Walk-operated node, not an independent wallet).'
            : 'Paid by a genuine Fiber payment from an outside wallet.', fiberPaymentHash: challenge.funding_payment_hash } };
    }
    const expiresAt = new Date(new Date(challenge.created_at).getTime() + 86_400_000).toISOString();
    let status = 'awaiting-payment';
    if (expiresAt <= this.iso()) status = 'expired';
    else if (this.rewardNetwork === 'testnet') {
      try { const confirmed = await this.verifyChallengeFunding(user, challengeId); if (confirmed.funding_status === 'confirmed') return this.campaignFunding(user, challengeId); } catch { /* keep waiting; nothing is assumed */ }
    }
    let inbound = null;
    try { inbound = (await this.fiber.listChannels()).filter(c => (c.state?.state_name ?? c.state) === 'ChannelReady').reduce((sum, c) => sum + BigInt(c.remote_balance), 0n); } catch { /* unknown */ }
    return { ...base, status, invoice: status === 'awaiting-payment' ? challenge.funding_invoice : undefined, expiresAt,
      receivingLiquidity: inbound === null ? 'unknown' : inbound >= BigInt(challenge.budget_shannons) ? 'sufficient' : 'insufficient',
      note: 'A valid invoice does not guarantee the payment can arrive: your wallet needs outbound liquidity and Walk needs inbound capacity. The campaign activates only after Fiber confirms payment.' };
  }

  /** Cancels a campaign that was never funded and returns its allowance. Refused if Fiber shows the invoice paid: that campaign must be verified instead. */
  async cancelUnfundedCampaign(user, challengeId) {
    const challenge = this.getChallenge(challengeId);
    if (challenge.sponsor_id !== user.id) throw forbidden('Challenge sponsor access is required.');
    if (challenge.funding_status !== 'pending' || challenge.status !== 'draft') throw conflict('Only a campaign that has not been funded can be cancelled this way.');
    const invoice = await this.fiber.getInvoice(challenge.funding_payment_hash);
    if (invoice.status === 'Paid') throw conflict('This campaign’s invoice has been paid. Verify the funding instead of cancelling.');
    const changed = this.db.prepare("UPDATE sponsored_challenges SET status='cancelled',funding_status='failed' WHERE id=? AND funding_status='pending' AND status='draft'").run(challengeId).changes;
    if (!changed) throw conflict('This campaign was funded or changed just now, so it was not cancelled.');
    this.releaseSponsorBudget(user.id, BigInt(challenge.budget_shannons)); this.audit(user.id, 'challenge.unfunded_cancelled', 'challenge', challengeId, { released: challenge.budget_shannons });
    return this.getChallenge(challengeId);
  }

  /** Unfunded campaigns older than a day stop holding allowance. Paid or unverifiable invoices are left alone. */
  async expireStaleUnfunded(user) {
    const cutoff = new Date(this.now().getTime() - 24 * 3600 * 1000).toISOString();
    const stale = this.db.prepare("SELECT id FROM sponsored_challenges WHERE sponsor_id=? AND funding_status='pending' AND status='draft' AND created_at<?").all(user.id, cutoff);
    for (const row of stale) { try { await this.cancelUnfundedCampaign(user, row.id); } catch { /* paid or unreachable: keep holding until it can be verified */ } }
  }

  async verifyChallengeFunding(user, challengeId) {
    if (this.rewardNetwork !== 'testnet') throw forbidden('Testnet reward funding is disabled.');
    await this.assertTestnetNetwork();
    const challenge = this.getChallenge(challengeId);
    if (challenge.sponsor_id !== user.id) throw forbidden('Challenge sponsor access is required.');
    if (challenge.funding_status === 'confirmed') return challenge;
    const invoice = await this.fiber.getInvoice(challenge.funding_payment_hash);
    if (invoice.status !== 'Paid') return { ...challenge, funding_status: 'pending' };
    this.db.prepare(`UPDATE sponsored_challenges SET funding_status='confirmed',status='active' WHERE id=? AND funding_status='pending'`).run(challengeId);
    this.audit(user.id, 'challenge.funding_confirmed', 'challenge', challengeId, { paymentHash: challenge.funding_payment_hash });
    this.wallet.mirrorExternalFunding(this.getChallenge(challengeId));
    return this.getChallenge(challengeId);
  }

  /** What anyone holding a shared link may see: only campaigns that are funded, open to everyone and not scoped to a community. No people, no money movements. */
  /** Shared lifecycle for a campaign as seen by one person (or nobody). See campaign-lifecycle.mjs. */
  lifecycleFor(challenge, { userId = null, joined = false, claimed = false } = {}) {
    const reserved = challenge.allocation_mode === 'reserved-at-join';
    const placesTaken = Number(reserved ? this.db.prepare('SELECT COUNT(*) c FROM reward_places WHERE challenge_id=?').get(challenge.id).c
      : this.db.prepare("SELECT COUNT(*) c FROM reward_claims WHERE challenge_id=? AND status IN ('queued','paying','paid')").get(challenge.id).c);
    let rewardRoom;
    if (reserved) rewardRoom = BigInt(challenge.budget_shannons) - BigInt(challenge.reserved_shannons) - BigInt(challenge.paid_shannons) >= BigInt(challenge.max_per_participant ?? 0);
    else { const r = fixedRewardSlots({ budget: challenge.budget_shannons, rewardPerUser: challenge.reward_per_user, reserved: challenge.reserved_shannons, paid: challenge.paid_shannons }); rewardRoom = Number(r.remainingSlots) > 0 && (challenge.max_rewarded == null || placesTaken < challenge.max_rewarded); }
    return campaignLifecycle({ challenge, today: this.iso().slice(0, 10), placesTaken, rewardRoom, isSponsor: Boolean(userId) && challenge.sponsor_id === userId, joined, claimed });
  }

  /** Distributable pool = places x max per person, from exact integers. Fixed-reward campaigns without an explicit place limit use the slots the budget funds. */
  poolFor(challenge, placesTaken = 0) {
    const per = challenge.allocation_mode === 'reserved-at-join' && challenge.max_per_participant ? challenge.max_per_participant : challenge.reward_per_user;
    let places = challenge.max_rewarded;
    if (places == null) { const r = fixedRewardSlots({ budget: challenge.budget_shannons, rewardPerUser: challenge.reward_per_user, reserved: '0', paid: '0' }); places = Number(r.totalSlots); }
    return rewardPool({ places, placesTaken, maxPerPerson: per, budget: challenge.budget_shannons, reserved: challenge.reserved_shannons, paid: challenge.paid_shannons });
  }

  /** Funded, non-community campaigns anyone may see. Never includes participants, wallet or review data. */
  publicCampaignList(limit = 20) {
    const rows = this.db.prepare("SELECT id FROM sponsored_challenges WHERE funding_status='confirmed' AND community_id IS NULL AND visibility='public' ORDER BY created_at DESC LIMIT ?").all(limit);
    return rows.map(r => this.publicCampaignCard(r.id)).filter(Boolean).filter(c => !['cancelled', 'closed'].includes(c.lifecycle?.state));
  }

  publicCampaignCard(challengeId) {
    const c = this.db.prepare("SELECT * FROM sponsored_challenges WHERE id=? AND funding_status='confirmed' AND community_id IS NULL").get(String(challengeId ?? ''));
    if (!c) return null;
    const taken = Number(this.db.prepare('SELECT COUNT(*) n FROM reward_places WHERE challenge_id=?').get(c.id).n);
    const milestones = this.db.prepare('SELECT title,target_steps,reward_shannons FROM campaign_milestones WHERE challenge_id=? ORDER BY idx').all(c.id);
    return { id: c.id, visibility: c.visibility ?? 'public', title: c.title, description: String(c.description ?? '').slice(0, 280), targetSteps: c.target_steps, startsOn: c.starts_on, endsOn: c.ends_on, rewardPerUser: c.reward_per_user, milestoneMode: c.milestone_mode ?? null, milestones, placesTotal: c.max_rewarded ?? null, placesLeft: c.max_rewarded == null ? null : Math.max(0, c.max_rewarded - taken), status: c.status, closed: Boolean(c.closed_at), windowMinutes: c.window_minutes ?? null,
      cover: coverKey(c.cover, defaultCover(c)), claimDeadline: c.claim_deadline ?? null, rewardPool: this.poolFor(c, taken), lifecycle: this.lifecycleFor(c), rewardSummary: rewardSummary({ milestones, mode: c.milestone_mode, targetSteps: c.target_steps, rewardPerUser: c.reward_per_user, maxPerPerson: c.allocation_mode === 'reserved-at-join' && c.max_per_participant ? c.max_per_participant : c.reward_per_user }), organizer: this.db.prepare('SELECT display_name FROM users WHERE id=?').get(c.sponsor_id)?.display_name ?? null };
  }

  /** The sponsor chooses where a campaign can be found. This never changes rules, money or who has joined; people who joined keep access. */
  setCampaignVisibility(user, challengeId, visibility) {
    const challenge = this.getChallenge(challengeId);
    if (challenge.sponsor_id !== user.id) throw forbidden('Only the sponsor can change where this campaign is listed.');
    if (!['public', 'unlisted', 'development'].includes(visibility)) throw bad('Choose public, unlisted or development.');
    this.db.prepare('UPDATE sponsored_challenges SET visibility=? WHERE id=?').run(visibility, challengeId);
    this.audit(user.id, 'campaign.visibility_changed', 'sponsored_challenge', challengeId, { from: challenge.visibility ?? 'public', to: visibility });
    return { id: challengeId, visibility };
  }

  /** Background: confirms campaigns whose external funding invoice has been paid, without the sponsor having to reopen the app. */
  async reconcilePendingFunding(limit = 50) {
    if (this.rewardNetwork !== 'testnet') return { checked: 0, confirmed: 0 };
    const rows = this.db.prepare("SELECT id,sponsor_id FROM sponsored_challenges WHERE funding_status='pending' AND funding_payment_hash IS NOT NULL ORDER BY created_at LIMIT ?").all(limit); let confirmed = 0; let failures = 0;
    for (const row of rows) { if (failures >= 3) break; try { const result = await this.verifyChallengeFunding({ id: row.sponsor_id }, row.id); if (result.funding_status === 'confirmed') confirmed += 1; } catch { failures += 1; /* retry next round */ } }
    return { checked: rows.length, confirmed };
  }

  listChallenges(user) {
    const rows = this.db.prepare(`SELECT c.id FROM sponsored_challenges c
      WHERE c.sponsor_id=? OR (c.funding_status='confirmed' AND
        (c.visibility='public' OR EXISTS(SELECT 1 FROM challenge_participations p WHERE p.challenge_id=c.id AND p.user_id=?)) AND
        (c.community_id IS NULL OR EXISTS(SELECT 1 FROM community_memberships m WHERE m.community_id=c.community_id AND m.user_id=?)))
      ORDER BY c.created_at DESC`).all(user.id, user.id, user.id);
    return rows.map(row => this.challengeDetail(user, row.id));
  }

  challengeDetail(user, challengeId) {
    const challenge = this.getChallenge(challengeId);
    const joined = Boolean(this.db.prepare('SELECT 1 FROM challenge_participations WHERE challenge_id=? AND user_id=?').get(challengeId, user.id));
    if (challenge.funding_status !== 'confirmed' && challenge.sponsor_id !== user.id) throw notFound('Challenge not found.');
    this.assertChallengeAccess(user, challenge);
    const participantCount = Number(this.db.prepare('SELECT COUNT(*) count FROM challenge_participations WHERE challenge_id=?').get(challengeId).count);
    const claimed = Boolean(this.db.prepare('SELECT 1 FROM reward_claims WHERE challenge_id=? AND user_id=?').get(challengeId, user.id));
    const today = this.iso().slice(0, 10);
    const lifecycle = this.lifecycleFor(challenge, { userId: user.id, joined, claimed });
    const phase = legacyPhase(lifecycle);
    const verifiedSteps = joined ? this.activityStepsForChallenge(user.id, challenge) : 0;
    const demoReview = joined ? this.demoReviewStatus(user, challenge) : null;
    const demoPolicyVisible = this.isDemoParticipantId(user, challenge.id) || this.isDemoReviewer(user, challenge);
    const detail = {
      id: challenge.id, title: challenge.title, description: challenge.description, visibility: challenge.visibility ?? 'public',
      target_steps: challenge.target_steps, starts_on: challenge.starts_on, ends_on: challenge.ends_on,
      reward_per_user: challenge.reward_per_user,
      // The most one person can earn: the sum of every milestone (cumulative), the top tier (highest-only), or the fixed reward. Never the campaign budget.
      max_reward_per_person: challenge.allocation_mode === 'reserved-at-join' && challenge.max_per_participant ? challenge.max_per_participant : challenge.reward_per_user,
      my_review: joined ? this.reviewTimeline(user, challenge) : null,
      allocation: this.allocationView(challenge, joined ? user.id : null),
      claim_deadline: challenge.claim_deadline ?? null,
      reward_model: challenge.milestone_mode ? `milestones-${challenge.milestone_mode}` : 'fixed-first-come',
      milestones: challenge.milestone_mode ? this.milestoneView(challenge, joined ? user.id : null, verifiedSteps) : null,
      reward_slots: (() => {
        const r = fixedRewardSlots({ budget: challenge.budget_shannons, rewardPerUser: challenge.reward_per_user, reserved: challenge.reserved_shannons, paid: challenge.paid_shannons });
        const taken = this.db.prepare("SELECT COUNT(*) c FROM reward_claims WHERE challenge_id=? AND status IN ('queued','paying','paid')").get(challenge.id).c;
        const cap = challenge.max_rewarded == null ? Number(r.totalSlots) : Math.min(challenge.max_rewarded, Number(r.totalSlots));
        return { total: cap, remaining: Math.max(0, Math.min(Number(r.remainingSlots), cap - taken)), explicit: challenge.max_rewarded != null };
      })(),
      budget_shannons: challenge.budget_shannons,
      reserved_shannons: challenge.reserved_shannons,
      paid_shannons: challenge.paid_shannons,
      funding_status: challenge.funding_status, status: challenge.status, phase, lifecycle,
      cover: coverKey(challenge.cover, defaultCover(challenge)),
      reward_pool: this.poolFor(challenge, participantCount),
      reward_summary: rewardSummary({ milestones: challenge.milestone_mode ? this.db.prepare('SELECT target_steps FROM campaign_milestones WHERE challenge_id=?').all(challenge.id) : [], mode: challenge.milestone_mode, targetSteps: challenge.target_steps, rewardPerUser: challenge.reward_per_user, maxPerPerson: challenge.allocation_mode === 'reserved-at-join' && challenge.max_per_participant ? challenge.max_per_participant : challenge.reward_per_user }),
      sponsor_name: this.db.prepare('SELECT display_name FROM users WHERE id=?').get(challenge.sponsor_id).display_name,
      participant_count: participantCount, joined: Number(joined), claimed: Number(claimed),
      verified_steps: verifiedSteps,
      my_activity: joined ? this.myActivitySummary(user.id, challenge, verifiedSteps) : null,
      joined_at: joined ? (this.db.prepare('SELECT joined_at FROM challenge_participations WHERE challenge_id=? AND user_id=?').get(challenge.id, user.id)?.joined_at ?? null) : null,
      window_minutes: challenge.window_minutes ?? null,
      ...(demoPolicyVisible ? { activity_review_status: demoReview?.status ?? null, activity_policy: 'testnet-demo-human-review' } : {}),
      updates: this.campaigns.publicUpdates(challenge.id),
      funded: challenge.funding_status === 'confirmed',
      can_manage_funding: challenge.sponsor_id === user.id,
      ...(challenge.sponsor_id === user.id ? { funding_invoice: challenge.funding_invoice, funding_payment_hash: challenge.funding_payment_hash } : {}),
    };
    return detail;
  }

  /**
   * THE one place that decides what a participant's reward is worth right now. The Wallet, the Rewards page, the campaign page and
   * the sponsor/admin views must all read this and never recompute it. "Claimable" means approved activity, a reached milestone, not yet
   * claimed. It is never the maximum earning potential.
   * state: claimable | awaiting_review | in_progress | processing | paid_wallet | paid_fiber | expired | rejected
   */
  rewardStatus(user, challenge) {
    const milestoneMode = challenge.milestone_mode ?? null;
    const model = milestoneMode ? (milestoneMode === 'cumulative' ? 'cumulative' : 'highest') : 'fixed';
    const counted = Number(this.activityStepsForChallenge(user.id, challenge));
    const escrow = this.wallet ? this.wallet.balance(`campaign:${challenge.id}:escrow`) : 0n;
    const evidence = this.db.prepare('SELECT status FROM testnet_demo_activity_evidence WHERE challenge_id=? AND user_id=? ORDER BY created_at DESC, rowid DESC').all(challenge.id, user.id).map(r => r.status);
    const hasPending = evidence.includes('pending');
    const latestRejected = evidence[0] === 'rejected' && counted === 0;
    const lastDay = challenge.claim_deadline && challenge.claim_deadline > challenge.ends_on ? challenge.claim_deadline : challenge.ends_on;
    const pastDeadline = this.iso().slice(0, 10) > lastDay;
    let claimable = 0n, claimed = 0n, max = 0n, next = null, state = 'in_progress', destination = null, processing = 0n, fiberHash = null;
    if (model === 'fixed') {
      max = BigInt(challenge.reward_per_user ?? 0);
      const claim = this.db.prepare("SELECT status,amount_shannons,fiber_payment_hash FROM reward_claims WHERE challenge_id=? AND user_id=? AND status<>'failed'").get(challenge.id, user.id);
      if (claim && ['queued', 'paying'].includes(claim.status)) { state = 'processing'; processing = BigInt(claim.amount_shannons); destination = 'fiber'; }
      else if (claim?.status === 'paid') { claimed = BigInt(claim.amount_shannons); fiberHash = claim.fiber_payment_hash ?? null; destination = fiberHash ? 'fiber' : 'wallet'; state = fiberHash ? 'paid_fiber' : 'paid_wallet'; }
      else if (this.rewardEligibility(user, challenge.id).eligible) { claimable = max; state = 'claimable'; }
      else if (hasPending) state = 'awaiting_review';
      else if (latestRejected) state = 'rejected';
      else if (pastDeadline) state = 'expired';
    } else {
      const totals = this.milestoneView(challenge, user.id, counted).totals;
      max = BigInt(totals.maxPerPersonShannons); claimable = BigInt(totals.claimableShannons ?? 0); claimed = BigInt(totals.claimedShannons ?? 0); next = totals.next ?? null;
      if (claimed > 0n) destination = 'wallet';
      if (claimable > 0n) state = 'claimable';
      else if (hasPending) state = 'awaiting_review';
      else if (claimed > 0n && claimed >= max) state = 'paid_wallet';
      else if (latestRejected) state = 'rejected';
      else if (pastDeadline) state = 'expired';
      else state = 'in_progress';
    }
    const canCreditToWallet = claimable > 0n && escrow >= claimable;
    const id = challenge.id;
    const toWallet = model !== 'fixed' || canCreditToWallet;
    const nextAction = state === 'claimable' ? (model !== 'fixed' || canCreditToWallet ? { kind: 'claim_to_wallet', label: 'Claim to Walk Wallet' } : { kind: 'claim_external', label: 'Claim with an invoice', route: `/claims?challengeId=${id}` })
      : state === 'awaiting_review' ? { kind: 'wait', label: 'View review status', route: `/challenges/${id}` }
      : state === 'in_progress' ? { kind: 'keep_going', label: 'See your progress', route: `/challenges/${id}` }
      : state === 'processing' ? { kind: 'wait', label: 'See payment status', route: `/claims?challengeId=${id}` }
      : state === 'rejected' ? { kind: 'resubmit', label: 'See why and try again', route: `/challenges/${id}` }
      : { kind: 'view', label: state === 'expired' ? 'See campaign' : 'See receipt', route: state === 'expired' ? `/challenges/${id}` : `/claims?challengeId=${id}` };
    const ck = v => (Number(v) / 1e8).toString() + ' CKB';
    const message = { claimable: `${ck(claimable)} is ready to claim.`, awaiting_review: 'Your activity is waiting for the sponsor to review it.', in_progress: next ? `${counted.toLocaleString('en-US')} steps counted. ${next.title} is ${next.remainingSteps.toLocaleString('en-US')} steps away.` : `${counted.toLocaleString('en-US')} steps counted.`,
      processing: 'Your reward is being sent.', paid_wallet: `${ck(claimed)} was added to your Walk Wallet.`, paid_fiber: `${ck(claimed)} was paid to your own wallet over Fiber.`, expired: 'The claim window has closed.', rejected: 'The sponsor did not accept this activity.' }[state];
    void toWallet;
    return { challengeId: id, title: challenge.title, model, state, claimableShannons: claimable.toString(), claimedShannons: claimed.toString(), processingShannons: processing.toString(), maxShannons: max.toString(), countedSteps: counted, next, destination, fiberPaymentHash: fiberHash,
      canCreditToWallet, claimDeadline: challenge.claim_deadline ?? null, nextAction, message };
  }

  /** Every campaign the user joined (never one they organise), with one authoritative status each. */
  rewardsOverview(user) {
    const order = { claimable: 0, processing: 1, awaiting_review: 2, in_progress: 3, paid_wallet: 4, paid_fiber: 5, rejected: 6, expired: 7 };
    const rows = this.db.prepare("SELECT c.id FROM sponsored_challenges c JOIN challenge_participations p ON p.challenge_id=c.id WHERE p.user_id=? AND c.funding_status='confirmed' AND c.sponsor_id<>?").all(user.id, user.id);
    const items = [];
    for (const row of rows) { try { items.push(this.rewardStatus(user, this.getChallenge(row.id))); } catch { /* campaign not visible to this user */ } }
    return items.sort((a, b) => order[a.state] - order[b.state]);
  }

  rewardEligibility(user, challengeId) {
    const challenge = this.getChallenge(challengeId);
    this.assertChallengeAccess(user, challenge);
    const joined = Boolean(this.db.prepare('SELECT 1 FROM challenge_participations WHERE challenge_id=? AND user_id=?').get(challengeId, user.id));
    const verifiedSteps = this.activityStepsForChallenge(user.id, challenge);
    const demoReview = this.demoReviewStatus(user, challenge);
    const lastClaim = this.db.prepare('SELECT status FROM reward_claims WHERE challenge_id=? AND user_id=?').get(challengeId, user.id);
    const existingClaim = lastClaim && lastClaim.status !== 'failed' ? lastClaim : null; // a failed payment moved no money and can be claimed again
    const funded = challenge.funding_status === 'confirmed' && challenge.status === 'active';
    return { challengeId, eligible: funded && joined && verifiedSteps >= challenge.target_steps && !existingClaim, funded, joined, verifiedSteps, targetSteps: challenge.target_steps, claimStatus: existingClaim?.status ?? null, ...(demoReview ? { activityReviewStatus: demoReview.status, activityPolicy: 'testnet-demo-human-review' } : {}), reason: !funded ? 'Challenge funding is not confirmed.' : !joined ? 'Join the challenge first.' : verifiedSteps < challenge.target_steps && demoReview?.status === 'pending' ? 'Activity evidence is awaiting the authorized testnet sponsor’s review.' : verifiedSteps < challenge.target_steps ? 'More approved walking activity is needed.' : existingClaim ? 'A claim already exists.' : null };
  }

  challengeParticipants(user, challengeId) {
    const challenge = this.getChallenge(challengeId);
    if (challenge.funding_status !== 'confirmed' && challenge.sponsor_id !== user.id) throw notFound('Challenge not found.');
    this.assertChallengeAccess(user, challenge);
    if (!this.db.prepare('SELECT 1 FROM challenge_participations WHERE challenge_id=? AND user_id=?').get(challengeId, user.id)
      && challenge.sponsor_id !== user.id) throw forbidden('Join this challenge to see its participants.');
    return this.db.prepare(`SELECT u.id user_id,u.display_name,u.handle,p.joined_at
      FROM challenge_participations p JOIN users u ON u.id=p.user_id
      WHERE p.challenge_id=? ORDER BY p.joined_at ASC,u.handle ASC`)
      .all(challengeId)
      .map(row => ({ ...row, verified_steps: this.activityStepsForChallenge(row.user_id, challenge) }))
      .sort((a, b) => b.verified_steps - a.verified_steps || a.joined_at.localeCompare(b.joined_at) || a.handle.localeCompare(b.handle))
      .map((row, index) => ({ ...row, rank: index + 1 }));
  }

  joinChallenge(user, challengeId) {
    const challenge = this.getChallenge(challengeId);
    this.assertChallengeAccess(user, challenge);
    if (challenge.sponsor_id === user.id) throw forbidden('Sponsors cannot claim rewards from their own challenge.');
    if (challenge.status !== 'active' || challenge.funding_status !== 'confirmed') throw bad('Challenge is not funded and active.');
    const alreadyIn = Boolean(this.db.prepare('SELECT 1 FROM challenge_participations WHERE challenge_id=? AND user_id=?').get(challengeId, user.id));
    if (!alreadyIn) {
      const life = this.lifecycleFor(challenge, { userId: user.id });
      if (!life.canJoin) { if (life.state === 'full') throw conflict(life.joinNote); throw bad(life.joinNote); }
    }
    if (challenge.allocation_mode === 'reserved-at-join') {
      // Joining takes a guaranteed reward place and reserves the participant's maximum entitlement. Order of joining (not of claiming) decides who has a place.
      transaction(this.db, () => {
        if (this.db.prepare('SELECT 1 FROM reward_places WHERE challenge_id=? AND user_id=?').get(challengeId, user.id)) return;
        const fresh = this.getChallenge(challengeId);
        const taken = this.db.prepare('SELECT COUNT(*) c FROM reward_places WHERE challenge_id=?').get(challengeId).c;
        if (taken >= fresh.max_rewarded) throw conflict('All reward places for this campaign are taken, so joining is closed.');
        const need = BigInt(fresh.max_per_participant);
        if (BigInt(fresh.budget_shannons) - BigInt(fresh.reserved_shannons) - BigInt(fresh.paid_shannons) < need) throw conflict('This campaign cannot guarantee another reward place.');
        this.db.prepare('INSERT INTO reward_places (challenge_id,user_id,reserved_shannons,created_at) VALUES (?,?,?,?)').run(challengeId, user.id, need.toString(), this.iso());
        this.db.prepare('UPDATE sponsored_challenges SET reserved_shannons=? WHERE id=?').run((BigInt(fresh.reserved_shannons) + need).toString(), challengeId);
        this.db.prepare('INSERT OR IGNORE INTO challenge_participations (challenge_id,user_id,joined_at) VALUES (?,?,?)').run(challengeId, user.id, this.iso());
        this.audit(user.id, 'campaign.place_reserved', 'challenge', challengeId, { reserved: need.toString() });
      });
      return { joined: true, challengeId, placeReserved: true };
    }
    this.db.prepare(`INSERT OR IGNORE INTO challenge_participations (challenge_id,user_id,joined_at)
      VALUES (?,?,?)`).run(challengeId, user.id, this.iso());
    return { joined: true, challengeId };
  }

  async assertClaimEligibility(user, challengeId) {
    if (this.rewardNetwork !== 'testnet') throw forbidden('Testnet reward claims are disabled.');
    await this.assertTestnetNetwork();
    const challenge = this.getChallenge(challengeId);
    if (challenge.funding_status !== 'confirmed' || challenge.status !== 'active') throw bad('Challenge is not funded and active.');
    if (challenge.milestone_mode) throw bad('This campaign pays by milestone, and milestones are credited to your Walk Wallet. Open Rewards or the campaign page and tap Claim.');
    if (!this.db.prepare('SELECT 1 FROM challenge_participations WHERE challenge_id=? AND user_id=?').get(challengeId, user.id)) {
      throw forbidden('Challenge participation is required.');
    }
    const total = this.activityStepsForChallenge(user.id, challenge);
    if (Number(total) < challenge.target_steps) throw bad('Verified Health Connect activity has not reached the target.');
    const prior = this.db.prepare('SELECT status FROM reward_claims WHERE challenge_id=? AND user_id=?').get(challengeId, user.id);
    if (prior && prior.status !== 'failed') {
      throw conflict('Reward was already claimed.');
    }
    return challenge;
  }

  /** True when this payment hash belongs to an invoice minted by Walk itself (a wallet deposit request, a campaign funding invoice)
   *  or to Walk's own Fiber node. Walk's node cannot pay itself, and such an invoice is never a destination the user controls. */
  async isOwnNodeInvoice(paymentHash) {
    const known = this.db.prepare('SELECT 1 FROM wallet_deposits WHERE payment_hash=? UNION SELECT 1 FROM sponsored_challenges WHERE funding_payment_hash=?').get(paymentHash, paymentHash);
    if (known) return true;
    try { await this.fiber.getInvoice(paymentHash); return true; } catch { return false; }
  }

  /** A claim whose Fiber payment definitively failed has moved no money; it is archived in the audit log so the reward can be claimed again.
   *  Must run inside the caller's transaction. */
  supersedeFailedClaim(userId, challengeId) {
    const failed = this.db.prepare("SELECT * FROM reward_claims WHERE challenge_id=? AND user_id=? AND status='failed'").get(challengeId, userId);
    if (!failed) return;
    this.audit(userId, 'reward.failed_claim_archived', 'claim', failed.id, { challengeId, payoutHash: failed.payout_payment_hash, reason: failed.failure_reason });
    this.db.prepare("DELETE FROM reward_claims WHERE id=? AND status='failed'").run(failed.id);
  }

  /** Winner capacity: the sponsor's explicit limit on how many people can be rewarded. Counts every live or paid claim (failed claims free their place). Call inside the claim transaction. */
  assertRewardPlaceAvailable(challenge) {
    if (challenge.max_rewarded == null) return;
    const taken = this.db.prepare("SELECT COUNT(*) c FROM reward_claims WHERE challenge_id=? AND status IN ('queued','paying','paid')").get(challenge.id).c;
    if (taken >= challenge.max_rewarded) throw conflict('All reward places for this campaign have been taken.');
  }

  /** Public allocation summary. 'places' are guaranteed reward places (also the participation cap); 'yours' is the signed-in participant's own reserved entitlement. */
  allocationView(challenge, userId) {
    if (challenge.allocation_mode !== 'reserved-at-join') return { policy: 'first-valid-claim', note: 'Older campaign: reward goes to the first valid claims until the funded pool is used up. Joining does not guarantee a reward.' };
    const taken = this.db.prepare('SELECT COUNT(*) c FROM reward_places WHERE challenge_id=?').get(challenge.id).c;
    const mine = userId ? this.db.prepare('SELECT * FROM reward_places WHERE challenge_id=? AND user_id=?').get(challenge.id, userId) : null;
    return {
      policy: 'guaranteed-places',
      note: 'Joining takes a guaranteed reward place while places last. When all places are taken, joining closes. Your reward is reserved for you and nobody can take it by claiming faster.',
      places: { total: challenge.max_rewarded, taken, available: Math.max(0, challenge.max_rewarded - taken) },
      maxPerParticipantShannons: challenge.max_per_participant,
      yours: mine ? { reservedShannons: mine.reserved_shannons, claimedShannons: mine.claimed_shannons, releasedShannons: mine.released_shannons,
        remainingShannons: (BigInt(mine.reserved_shannons) - BigInt(mine.claimed_shannons) - BigInt(mine.released_shannons)).toString() } : null,
      closed: Boolean(challenge.closed_at),
    };
  }

  /** Milestone list for a campaign, with the signed-in participant's progress and what they have already claimed. */
  milestoneView(challenge, userId, steps) {
    const rows = this.db.prepare('SELECT idx,title,target_steps,reward_shannons FROM campaign_milestones WHERE challenge_id=? ORDER BY idx').all(challenge.id);
    const claimed = userId ? new Set(this.db.prepare('SELECT idx FROM milestone_claims WHERE challenge_id=? AND user_id=?').all(challenge.id, userId).map(r => r.idx)) : new Set();
    return { mode: challenge.milestone_mode, maxRewarded: challenge.max_rewarded, rewardedSoFar: this.db.prepare('SELECT COUNT(DISTINCT user_id) c FROM milestone_claims WHERE challenge_id=?').get(challenge.id).c,
      items: rows.map(r => ({ index: r.idx, title: r.title, targetSteps: r.target_steps, rewardShannons: r.reward_shannons, reached: userId ? Number(steps) >= r.target_steps : null, claimed: claimed.has(r.idx) })),
      totals: (() => {
        const reward = r => BigInt(r.reward_shannons); const cumulative = challenge.milestone_mode === 'cumulative';
        const maxPerPerson = cumulative ? rows.reduce((a, r) => a + reward(r), 0n) : rows.reduce((a, r) => (reward(r) > a ? reward(r) : a), 0n);
        if (!userId) return { maxPerPersonShannons: maxPerPerson.toString() };
        const reachedRows = rows.filter(r => Number(steps) >= r.target_steps);
        const earned = cumulative ? reachedRows.reduce((a, r) => a + reward(r), 0n) : reachedRows.reduce((a, r) => (reward(r) > a ? reward(r) : a), 0n);
        const claimedAmount = rows.filter(r => claimed.has(r.idx)).reduce((a, r) => a + reward(r), 0n);
        const ended = challenge.ends_on < this.iso().slice(0, 10); const topReached = reachedRows.length === rows.length;
        const approved = Boolean(this.db.prepare("SELECT 1 FROM testnet_demo_activity_evidence WHERE challenge_id=? AND user_id=? AND status='approved'").get(challenge.id, userId));
        const claimable = !approved ? 0n : cumulative ? earned - claimedAmount : (ended || topReached) && earned > claimedAmount ? earned - claimedAmount : 0n;
        const next = rows.find(r => Number(steps) < r.target_steps) ?? null;
        return { maxPerPersonShannons: maxPerPerson.toString(), earnedShannons: earned.toString(), claimedShannons: claimedAmount.toString(), claimableShannons: (claimable > 0n ? claimable : 0n).toString(),
          stillPossibleShannons: (maxPerPerson - claimedAmount > 0n ? maxPerPerson - claimedAmount : 0n).toString(), next: next ? { title: next.title, targetSteps: next.target_steps, remainingSteps: next.target_steps - Number(steps) } : null };
      })() };
  }

  async createRewardClaim(user, challengeId, input) {
    const challenge = await this.assertClaimEligibility(user, challengeId);
    const parsed = await this.fiber.parseInvoice(String(input.payoutInvoice ?? '')).catch(() => { throw bad('We could not read that invoice. Check that you copied all of it, or scan its QR code again.'); });
    const invoiceAmount = fromHex(parsed.invoice?.amount ?? '0x0');
    const payoutHash = parsed.invoice?.data?.payment_hash;
    if (parsed.invoice?.currency !== 'Fibt') throw bad('Payout invoice must use CKB testnet.');
    if (invoiceAmount !== challenge.reward_per_user) throw bad('Payout invoice amount does not match the reward.');
    if (!/^0x[0-9a-fA-F]{64}$/.test(String(payoutHash))) throw bad('Payout invoice has no valid payment hash.');
    if (await this.isOwnNodeInvoice(payoutHash)) throw bad('That invoice was created by Walk itself (for example a Walk Wallet deposit request), so Walk cannot pay it. Use Claim to Walk Wallet, or paste an invoice from your own external wallet.');
    const claimId = id('clm');
    transaction(this.db, () => {
      this.supersedeFailedClaim(user.id, challengeId);
      const fresh = this.getChallenge(challengeId);
      const reservedMode = fresh.allocation_mode === 'reserved-at-join';
      if (reservedMode) {
        if (!this.db.prepare('SELECT 1 FROM reward_places WHERE challenge_id=? AND user_id=?').get(challengeId, user.id)) throw conflict('No reward place is reserved for you in this campaign.');
      } else {
        const remaining = BigInt(fresh.budget_shannons) - BigInt(fresh.reserved_shannons) - BigInt(fresh.paid_shannons);
        if (remaining < BigInt(fresh.reward_per_user)) throw conflict('Challenge reward budget is exhausted.');
        this.assertRewardPlaceAvailable(fresh);
      }
      try {
        this.db.prepare(`INSERT INTO reward_claims
          (id,challenge_id,user_id,amount_shannons,payout_invoice,payout_payment_hash,status,
           fiber_payment_hash,failure_reason,created_at,paid_at)
          VALUES (?,?,?,?,?,?,'queued',NULL,NULL,?,NULL)`).run(
          claimId, challengeId, user.id, fresh.reward_per_user, input.payoutInvoice, payoutHash, this.iso()
        );
      } catch (error) {
        if (String(error.message).includes('UNIQUE')) throw conflict('Reward was already claimed or this invoice was already used.');
        throw error;
      }
      if (fresh.allocation_mode !== 'reserved-at-join') {
        this.db.prepare(`UPDATE sponsored_challenges SET reserved_shannons=? WHERE id=?`)
          .run((BigInt(fresh.reserved_shannons) + BigInt(fresh.reward_per_user)).toString(), challengeId);
      }
      this.audit(user.id, 'reward.claim_queued', 'claim', claimId, { challengeId, payoutHash });
    });
    return this.getClaim(claimId);
  }

  async processQueuedClaims() {
    if (this.rewardNetwork !== 'testnet' || this.payoutWorkerRunning) return [];
    this.payoutWorkerRunning = true;
    try {
      const claims = this.db.prepare(`SELECT * FROM reward_claims WHERE status IN ('queued','paying') ORDER BY created_at LIMIT 20`).all();
      // Nothing to reconcile: do not touch the network (avoids needless remote calls and false failure noise).
      if (!claims.length) return [];
      await this.assertTestnetNetwork();
      const results = [];
      for (const claim of claims) results.push(await this.processClaim(claim));
      return results;
    } finally {
      this.payoutWorkerRunning = false;
    }
  }

  async processClaim(claim) {
    let sendNow = false;
    if (claim.status === 'queued') {
      const changed = this.db.prepare(`UPDATE reward_claims SET status='paying',send_attempted=1 WHERE id=? AND status='queued' AND send_attempted=0`).run(claim.id);
      if (changed.changes !== 1) return this.getClaim(claim.id);
      claim = this.getClaim(claim.id);
      sendNow = true;
    }
    let payment;
    if (sendNow) {
      // Persist the attempted state before calling Fiber so a crash cannot cause a second send.
      try {
        payment = await this.fiber.sendPayment(claim.payout_invoice);
      } catch {
        this.db.prepare(`UPDATE reward_claims SET failure_reason='Payment result is being reconciled; no automatic second send will be attempted.' WHERE id=? AND status='paying'`)
          .run(claim.id);
        return this.getClaim(claim.id);
      }
      this.db.prepare(`UPDATE reward_claims SET failure_reason='Payment result is being reconciled.' WHERE id=? AND status='paying'`)
        .run(claim.id);
    } else {
      if (claim.status !== 'paying' || claim.send_attempted !== 1) return claim;
      try {
        payment = await this.fiber.getPayment(claim.payout_payment_hash);
      } catch {
        return this.getClaim(claim.id);
      }
    }
    if (payment.status === 'Failed') {
      // Fiber reports this payment definitively failed, so no funds left the node: release the reservation.
      return transaction(this.db, () => {
        const current = this.getClaim(claim.id);
        if (current.status !== 'paying') return current;
        const challenge = this.getChallenge(current.challenge_id);
        const reason = String(payment.failed_error ?? 'Fiber could not complete the payment.').slice(0, 300);
        this.db.prepare("UPDATE reward_claims SET status='failed',failure_reason=? WHERE id=? AND status='paying'").run(reason, current.id);
        // In reserved-at-join campaigns the entitlement stays reserved for the participant after a definite failure, so they can claim again.
        if (challenge.allocation_mode !== 'reserved-at-join') this.db.prepare('UPDATE sponsored_challenges SET reserved_shannons=? WHERE id=?').run((BigInt(challenge.reserved_shannons) - BigInt(current.amount_shannons)).toString(), challenge.id);
        this.audit(null, 'reward.payment_failed', 'claim', current.id, { paymentHash: current.payout_payment_hash, reason });
        return this.getClaim(current.id);
      });
    }
    if (payment.status !== 'Success') {
      this.db.prepare(`UPDATE reward_claims SET failure_reason='Payment is pending Fiber confirmation.' WHERE id=? AND status='paying'`)
        .run(claim.id);
      return { ...this.getClaim(claim.id), fiberStatus: payment.status };
    }
    const paymentPreimage = String(payment.payment_preimage ?? '');
    if (String(payment.payment_hash).toLowerCase() !== claim.payout_payment_hash.toLowerCase()
      || !/^0x[0-9a-fA-F]{64}$/.test(paymentPreimage)
      || `0x${sha256(Buffer.from(paymentPreimage.slice(2), 'hex'))}`.toLowerCase() !== claim.payout_payment_hash.toLowerCase()) {
      this.db.prepare(`UPDATE reward_claims SET failure_reason='Fiber returned an unverifiable payment receipt.' WHERE id=? AND status='paying'`)
        .run(claim.id);
      return this.getClaim(claim.id);
    }
    return transaction(this.db, () => {
      const current = this.getClaim(claim.id);
      if (current.status === 'paid') return current;
      const challenge = this.getChallenge(current.challenge_id);
      this.db.prepare(`UPDATE reward_claims SET status='paid',fiber_payment_hash=?,failure_reason=NULL,paid_at=? WHERE id=? AND status='paying'`)
        .run(payment.payment_hash, this.iso(), current.id);
      this.db.prepare(`UPDATE sponsored_challenges SET reserved_shannons=?,paid_shannons=? WHERE id=?`)
        .run((BigInt(challenge.reserved_shannons) - BigInt(current.amount_shannons)).toString(),
          (BigInt(challenge.paid_shannons) + BigInt(current.amount_shannons)).toString(), challenge.id);
      this.audit(null, 'reward.payment_confirmed', 'claim', current.id, { paymentHash: payment.payment_hash });
      const placeRow = this.db.prepare('SELECT claimed_shannons FROM reward_places WHERE challenge_id=? AND user_id=?').get(challenge.id, current.user_id);
      if (placeRow) this.db.prepare('UPDATE reward_places SET claimed_shannons=? WHERE challenge_id=? AND user_id=?').run((BigInt(placeRow.claimed_shannons) + BigInt(current.amount_shannons)).toString(), challenge.id, current.user_id);
      this.wallet.mirrorExternalPayout(current);
      return this.getClaim(current.id);
    });
  }

  listClaims(user) {
    return this.db.prepare('SELECT * FROM reward_claims WHERE user_id=? ORDER BY created_at DESC').all(user.id).map(row => ({ ...row, payment: paymentPhase(row.status, row.created_at) }));
  }

  getCommunity(idValue) {
    const row = this.db.prepare(`SELECT c.*,(SELECT COUNT(*) FROM community_memberships m WHERE m.community_id=c.id) member_count
      FROM communities c WHERE c.id=?`).get(idValue);
    if (!row) throw notFound('Community not found.');
    return row;
  }

  getChallenge(idValue) {
    const row = this.db.prepare('SELECT * FROM sponsored_challenges WHERE id=?').get(idValue);
    if (!row) throw notFound('Challenge not found.');
    return row;
  }

  getClaim(idValue) {
    const row = this.db.prepare('SELECT * FROM reward_claims WHERE id=?').get(idValue);
    if (!row) throw notFound('Claim not found.');
    return row;
  }

  releaseSponsorBudget(userId, amount) {
    transaction(this.db, () => {
      const grant = this.db.prepare('SELECT allocated_shannons FROM sponsor_grants WHERE user_id=?').get(userId);
      if (!grant) return;
      const remaining = BigInt(grant.allocated_shannons) - BigInt(amount);
      if (remaining < 0n) throw new Error('Sponsor budget accounting would underflow.');
      this.db.prepare('UPDATE sponsor_grants SET allocated_shannons=? WHERE user_id=?').run(remaining.toString(), userId);
    });
  }

  async assertTestnetNetwork() {
    if (Date.now() - this.networkVerifiedAt < 30_000) return;
    await this.networkVerifier();
    this.networkVerifiedAt = Date.now();
  }

  membership(communityId, userId) {
    return this.db.prepare('SELECT * FROM community_memberships WHERE community_id=? AND user_id=?').get(communityId, userId);
  }

  assertChallengeAccess(user, challenge) {
    if (challenge.community_id && !this.membership(challenge.community_id, user.id) && challenge.sponsor_id !== user.id) {
      throw notFound('Challenge not found.');
    }
  }

  audit(actorId, action, entityType, entityId, detail) {
    this.db.prepare(`INSERT INTO audit_events (id,actor_id,action,entity_type,entity_id,detail_json,created_at)
      VALUES (?,?,?,?,?,?,?)`).run(id('evt'), actorId, action, entityType, entityId, JSON.stringify(detail), this.iso());
  }

  publicUser(row) {
    const sponsorGrant = this.db.prepare("SELECT 1 FROM sponsor_grants WHERE user_id=? AND network='testnet'").get(row.id);
    // With the policy engine attached, the sponsor capability is the effective one (grant OR default policy, minus restrictions).
    const sponsor = this.admin ? this.admin.access.can(row.id, 'sponsor') : Boolean(row.role === 'sponsor' && sponsorGrant);
    return {
      id: row.id, email: row.email, displayName: row.display_name, handle: row.handle,
      role: sponsor ? 'sponsor' : 'user', dailyStepGoal: row.daily_step_goal ?? null,
    };
  }

  iso() { return this.now().toISOString(); }
}

function positiveAmount(value, name) {
  if (!/^\d+$/.test(String(value)) || BigInt(value) <= 0n) throw bad(`${name} must be positive shannons.`);
  return BigInt(value);
}
function normalizeDemoPolicy(value) {
  if (!value || value.mode !== 'human-review-v1') return null;
  const collect = (raw, name, maximum) => {
    const items = raw instanceof Set ? [...raw] : raw;
    if (!Array.isArray(items) || items.length < 1 || items.length > maximum
      || items.some(item => typeof item !== 'string' || item.length > 100)) {
      throw new Error(`Testnet human-review policy ${name} allowlist is invalid.`);
    }
    const set = new Set(items);
    if (set.size !== items.length) throw new Error(`Testnet human-review policy ${name} allowlist contains duplicates.`);
    return set;
  };
  const policy = {
    mode: value.mode,
    challengeIds: collect(value.challengeIds, 'challenge', 5),
    participantIds: collect(value.participantIds, 'participant', 5),
    reviewerIds: collect(value.reviewerIds, 'reviewer', 2),
    adminReviewerIds: value.adminReviewerIds ? new Set(value.adminReviewerIds) : new Set(),
  };
  for (const idValue of policy.challengeIds) if (!/^chl_[a-z0-9-]{8,80}$/.test(idValue)) throw new Error('Testnet human-review challenge id is invalid.');
  for (const idValue of [...policy.participantIds, ...policy.reviewerIds]) if (!/^usr_[a-z0-9-]{8,80}$/.test(idValue)) throw new Error('Testnet human-review account id is invalid.');
  if ([...policy.participantIds].some(idValue => policy.reviewerIds.has(idValue))) throw new Error('Testnet human-review participant and reviewer accounts must be separate.');
  return policy;
}
/** True when two step records describe the same activity: near-identical interval and count. */
function nearDuplicate(record, other) {
  const overlap = Math.min(record.endMs, other.end_ms) - Math.max(record.startMs, other.start_ms);
  if (overlap <= 0) return false;
  const union = Math.max(record.endMs, other.end_ms) - Math.min(record.startMs, other.start_ms);
  const similarCount = Math.abs(record.count - other.steps) / Math.max(record.count, other.steps) <= 0.01;
  return overlap / union >= 0.95 && similarCount;
}

function validateDemoRecords(input, timezone, challenge, now) {
  return validateHealthConnectRecords(input, timezone, challenge.starts_on, challenge.ends_on, now);
}
function validateHealthConnectRecords(input, timezone, startsOn, endsOn, now) {
  if (!Array.isArray(input) || input.length < 1 || input.length > 500) throw bad('Provide 1–500 Health Connect step records for review.');
  let dateFormatter;
  try { dateFormatter = new Intl.DateTimeFormat('en-US', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }); }
  catch { throw bad('The device time zone is invalid.'); }
  const localDay = timestamp => {
    const parts = Object.fromEntries(dateFormatter.formatToParts(new Date(timestamp)).map(part => [part.type, part.value]));
    return `${parts.year}-${parts.month}-${parts.day}`;
  };
  const nowMs = now.getTime();
  const records = input.map((record, index) => {
    if (!record || typeof record !== 'object' || Array.isArray(record)) throw bad('Health Connect record is invalid.');
    const recordId = requiredText(record.recordId, 1, 256, 'recordId');
    const dataOrigin = requiredText(record.dataOrigin, 3, 255, 'dataOrigin');
    if (!/^[A-Za-z0-9_][A-Za-z0-9_.]{1,254}$/.test(dataOrigin) || dataOrigin === 'com.walklab.healthconnect') {
      throw bad('Walk-generated or invalid Health Connect sources cannot qualify.');
    }
    const recordingMethod = Number(record.recordingMethod);
    if (![1, 2].includes(recordingMethod)) throw bad('Manually entered or unknown Health Connect records do not qualify.');
    const count = clampInteger(record.count, 1, 50000, 'record count');
    const isoOffset = /T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/;
    if (typeof record.startTime !== 'string' || !isoOffset.test(record.startTime)
      || typeof record.endTime !== 'string' || !isoOffset.test(record.endTime)) throw bad('Health Connect record times must include a time zone.');
    const startMs = Date.parse(record.startTime);
    const endMs = Date.parse(record.endTime);
    const durationMs = endMs - startMs;
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || durationMs < 1000 || durationMs > 24 * 60 * 60_000) {
      throw bad('A Health Connect activity interval is invalid.');
    }
    if (endMs > nowMs + 5 * 60_000) throw bad('Future-dated activity cannot be reviewed.');
    const localDate = localDay(startMs);
    if (localDay(Math.max(startMs, endMs - 1)) !== localDate) throw bad('Activity intervals crossing local midnight must be split before review.');
    if (localDate < startsOn || localDate > endsOn) throw bad('Activity falls outside the eligible activity dates.');
    if (count / (durationMs / 60_000) > 240) throw bad('An activity interval exceeds the reasonable walking-rate check.');
    return {
      index, recordId, dataOrigin, recordingMethod,
      method: recordingMethod === 1 ? 'actively-recorded' : 'automatically-recorded',
      count, startMs, endMs, localDate, startTime: record.startTime, endTime: record.endTime,
    };
  });
  const ordered = [...records].sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs);
  let latestEnd = -1;
  for (const record of ordered) {
    if (record.startMs < latestEnd) throw bad('Overlapping Health Connect records could double-count activity. Sync the source again and review the selected tracker.');
    latestEnd = Math.max(latestEnd, record.endMs);
  }
  const dailyTotals = new Map();
  for (const record of records) {
    const total = (dailyTotals.get(record.localDate) ?? 0) + record.count;
    if (total > 60000) throw bad('A daily activity total exceeds the demonstration anomaly limit and cannot be approved automatically.');
    dailyTotals.set(record.localDate, total);
  }
  return records;
}
function localDateInTimezone(date, timezone) {
  let formatter;
  try { formatter = new Intl.DateTimeFormat('en-US', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }); }
  catch { throw bad('The device time zone is invalid.'); }
  const parts = Object.fromEntries(formatter.formatToParts(date).map(part => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}
function shiftDay(day, offset) {
  const date = new Date(`${day}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}
function summarizeDemoRecords(records) {
  const groups = new Map();
  for (const record of records) {
    const key = `${record.localDate}\u0000${record.dataOrigin}\u0000${record.method}`;
    const group = groups.get(key) ?? { localDate: record.localDate, dataOrigin: record.dataOrigin, recordingMethod: record.method, recordCount: 0, steps: 0, first: record.startMs, last: record.endMs };
    group.recordCount += 1;
    group.steps += record.count;
    group.first = Math.min(group.first, record.startMs);
    group.last = Math.max(group.last, record.endMs);
    groups.set(key, group);
  }
  const roundedQuarter = milliseconds => new Date(Math.floor(milliseconds / 900000) * 900000).toISOString();
  return [...groups.values()].sort((a, b) => a.localDate.localeCompare(b.localDate) || a.dataOrigin.localeCompare(b.dataOrigin))
    .map(({ first, last, ...group }) => ({ ...group, windowStart: roundedQuarter(first), windowEnd: roundedQuarter(last) }));
}
function requiredText(value, min, max, name) {
  const text = String(value ?? '').trim();
  if (text.length < min || text.length > max) throw bad(`${name} must be ${min}–${max} characters.`);
  return text;
}
function clampInteger(value, min, max, name) {
  if (!Number.isInteger(Number(value)) || Number(value) < min || Number(value) > max) throw bad(`${name} is out of range.`);
  return Number(value);
}
function slugify(value) { return value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'community'; }
function isValidDay(value) {
  if (!DAY.test(String(value))) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
function httpError(status, message) { const error = new Error(message); error.status = status; return error; }
const bad = message => httpError(400, message);
const unauthorized = message => httpError(401, message);
const forbidden = message => httpError(403, message);
const notFound = message => httpError(404, message);
const conflict = message => httpError(409, message);
