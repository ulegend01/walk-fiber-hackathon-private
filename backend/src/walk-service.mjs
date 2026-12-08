import { Buffer } from 'node:buffer';
import { canonicalJson, hashPassword, id, opaqueToken, sha256, verifyPassword } from './security.mjs';
import { fromHex } from './fiber-client.mjs';
import { transaction } from './database.mjs';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const HANDLE = /^[a-z0-9_]{3,24}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export class WalkService {
  constructor({ database, fiber, attestation, rewardNetwork = 'disabled', networkVerifier = async () => { throw new Error('Testnet network verification is not configured.'); }, now = () => new Date() }) {
    this.db = database;
    this.fiber = fiber;
    this.attestation = attestation;
    this.rewardNetwork = rewardNetwork;
    this.networkVerifier = networkVerifier;
    this.networkVerifiedAt = 0;
    this.now = now;
    this.payoutWorkerRunning = false;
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
    const user = this.db.prepare('SELECT * FROM users WHERE email = ?').get(email);
    if (!user || !verifyPassword(String(input.password ?? ''), user.password_hash)) {
      throw unauthorized('Email or password is incorrect.');
    }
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
    if (!Array.isArray(input.days) || input.days.length < 1 || input.days.length > 31) throw bad('Provide 1–31 activity days.');
    const days = input.days.map(day => ({
      localDate: String(day.localDate),
      steps: clampInteger(day.steps, 0, 200000, 'steps'),
    }));
    if (days.some(day => !isValidDay(day.localDate))) throw bad('Activity dates must be valid calendar days in YYYY-MM-DD format.');
    const nonceRow = this.db.prepare(`SELECT * FROM activity_nonces WHERE nonce_hash=? AND user_id=?
      AND expires_at>? AND consumed_at IS NULL`).get(sha256(String(input.nonce ?? '')), user.id, this.iso());
    if (!nonceRow) throw bad('Activity nonce is invalid, expired, or already used.');
    const evidence = { userId: user.id, nonce: input.nonce, source: input.source, days };
    const evidenceHash = sha256(canonicalJson(evidence));
    const verified = await this.attestation.verify({ token: attestationToken, nonce: input.nonce, payloadHash: evidenceHash });
    transaction(this.db, () => {
      const consumed = this.db.prepare(`UPDATE activity_nonces SET consumed_at=?
        WHERE nonce_hash=? AND consumed_at IS NULL`).run(this.iso(), sha256(input.nonce));
      if (consumed.changes !== 1) throw conflict('Activity nonce was already consumed.');
      for (const day of days) {
        const dailyEvidence = sha256(`${evidenceHash}:${day.localDate}`);
        this.db.prepare(`INSERT INTO verified_activity
          (user_id,local_date,steps,source,evidence_hash,attestation_id,captured_at)
          VALUES (?,?,?,'health-connect',?,?,?)
          ON CONFLICT(user_id,local_date) DO UPDATE SET
            steps=excluded.steps,evidence_hash=excluded.evidence_hash,
            attestation_id=excluded.attestation_id,captured_at=excluded.captured_at`)
          .run(user.id, day.localDate, day.steps, dailyEvidence, verified.attestationId, this.iso());
      }
      this.audit(user.id, 'activity.health_connect_verified', 'user', user.id, { dayCount: days.length, evidenceHash });
    });
    return { acceptedDays: days.length, evidenceHash };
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

  async createSponsoredChallenge(user, input) {
    if (this.rewardNetwork !== 'testnet') throw forbidden('Sponsored rewards are disabled outside the configured CKB testnet.');
    await this.assertTestnetNetwork();
    if (user.role !== 'sponsor') throw forbidden('Sponsor access is required.');
    const grant = this.db.prepare('SELECT network,budget_cap_shannons,allocated_shannons FROM sponsor_grants WHERE user_id=?').get(user.id);
    if (!grant || grant.network !== 'testnet') throw forbidden('A host-authorized testnet sponsor grant is required.');
    const budget = positiveAmount(input.budgetShannons, 'budgetShannons');
    const reward = positiveAmount(input.rewardPerUser, 'rewardPerUser');
    if (reward > budget) throw bad('Per-user reward cannot exceed the challenge budget.');
    if (!isValidDay(input.startsOn) || !isValidDay(input.endsOn) || input.startsOn > input.endsOn) throw bad('Challenge dates are invalid.');
    if (input.communityId && !this.membership(input.communityId, user.id)) throw forbidden('Sponsor must belong to the selected community.');
    const title = requiredText(input.title, 3, 80, 'title');
    const description = String(input.description ?? '').trim().slice(0, 500);
    const targetSteps = clampInteger(input.targetSteps, 1, 10_000_000, 'targetSteps');
    const challengeId = id('chl');
    transaction(this.db, () => {
      const current = this.db.prepare('SELECT network,budget_cap_shannons,allocated_shannons FROM sponsor_grants WHERE user_id=?').get(user.id);
      if (!current || current.network !== 'testnet') throw forbidden('A host-authorized testnet sponsor grant is required.');
      if (BigInt(current.allocated_shannons) + budget > BigInt(current.budget_cap_shannons)) throw forbidden('The testnet sponsor budget cap has been reached.');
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
         funding_payment_hash,status,created_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,'0','0','pending',?,?,'draft',?)`).run(
        challengeId, user.id, input.communityId ?? null, title, description, targetSteps,
        input.startsOn, input.endsOn, reward.toString(), budget.toString(), invoiceResult.invoice_address, paymentHash, this.iso()
      );
    } catch (error) {
      this.releaseSponsorBudget(user.id, budget);
      throw error;
    }
    this.audit(user.id, 'challenge.funding_invoice_created', 'challenge', challengeId, { paymentHash, budget: budget.toString() });
    return this.getChallenge(challengeId);
  }

  async verifyChallengeFunding(user, challengeId) {
    if (this.rewardNetwork !== 'testnet') throw forbidden('Testnet reward funding is disabled.');
    await this.assertTestnetNetwork();
    const challenge = this.getChallenge(challengeId);
    if (challenge.sponsor_id !== user.id) throw forbidden('Challenge sponsor access is required.');
    const invoice = await this.fiber.getInvoice(challenge.funding_payment_hash);
    if (invoice.status !== 'Paid') return { ...challenge, funding_status: 'pending' };
    this.db.prepare(`UPDATE sponsored_challenges SET funding_status='confirmed',status='active' WHERE id=? AND funding_status='pending'`).run(challengeId);
    this.audit(user.id, 'challenge.funding_confirmed', 'challenge', challengeId, { paymentHash: challenge.funding_payment_hash });
    return this.getChallenge(challengeId);
  }

  listChallenges(user) {
    const rows = this.db.prepare(`SELECT c.id FROM sponsored_challenges c
      WHERE c.sponsor_id=? OR (c.funding_status='confirmed' AND
        (c.community_id IS NULL OR EXISTS(SELECT 1 FROM community_memberships m WHERE m.community_id=c.community_id AND m.user_id=?)))
      ORDER BY c.created_at DESC`).all(user.id, user.id);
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
    const phase = challenge.funding_status !== 'confirmed' ? 'funding'
      : challenge.status === 'cancelled' ? 'cancelled'
      : challenge.status === 'completed' || challenge.ends_on < today ? 'completed'
      : challenge.starts_on > today ? 'upcoming' : 'active';
    const verifiedSteps = joined ? Number(this.db.prepare(`SELECT COALESCE(SUM(steps),0) total FROM verified_activity
      WHERE user_id=? AND local_date BETWEEN ? AND ? AND source='health-connect'`).get(user.id, challenge.starts_on, challenge.ends_on).total) : 0;
    const detail = {
      id: challenge.id, title: challenge.title, description: challenge.description,
      target_steps: challenge.target_steps, starts_on: challenge.starts_on, ends_on: challenge.ends_on,
      reward_per_user: challenge.reward_per_user,
      budget_shannons: challenge.budget_shannons,
      reserved_shannons: challenge.reserved_shannons,
      paid_shannons: challenge.paid_shannons,
      funding_status: challenge.funding_status, status: challenge.status, phase,
      sponsor_name: this.db.prepare('SELECT display_name FROM users WHERE id=?').get(challenge.sponsor_id).display_name,
      participant_count: participantCount, joined: Number(joined), claimed: Number(claimed),
      verified_steps: verifiedSteps,
      funded: challenge.funding_status === 'confirmed',
      can_manage_funding: challenge.sponsor_id === user.id,
      ...(challenge.sponsor_id === user.id ? { funding_invoice: challenge.funding_invoice, funding_payment_hash: challenge.funding_payment_hash } : {}),
    };
    return detail;
  }

  rewardEligibility(user, challengeId) {
    const challenge = this.getChallenge(challengeId);
    this.assertChallengeAccess(user, challenge);
    const joined = Boolean(this.db.prepare('SELECT 1 FROM challenge_participations WHERE challenge_id=? AND user_id=?').get(challengeId, user.id));
    const verifiedSteps = Number(this.db.prepare(`SELECT COALESCE(SUM(steps),0) total FROM verified_activity WHERE user_id=? AND local_date BETWEEN ? AND ? AND source='health-connect'`).get(user.id, challenge.starts_on, challenge.ends_on).total);
    const existingClaim = this.db.prepare('SELECT status FROM reward_claims WHERE challenge_id=? AND user_id=?').get(challengeId, user.id);
    const funded = challenge.funding_status === 'confirmed' && challenge.status === 'active';
    return { challengeId, eligible: funded && joined && verifiedSteps >= challenge.target_steps && !existingClaim, funded, joined, verifiedSteps, targetSteps: challenge.target_steps, claimStatus: existingClaim?.status ?? null, reason: !funded ? 'Challenge funding is not confirmed.' : !joined ? 'Join the challenge first.' : verifiedSteps < challenge.target_steps ? 'More verified steps are needed.' : existingClaim ? 'A claim already exists.' : null };
  }

  challengeParticipants(user, challengeId) {
    const challenge = this.getChallenge(challengeId);
    if (challenge.funding_status !== 'confirmed' && challenge.sponsor_id !== user.id) throw notFound('Challenge not found.');
    this.assertChallengeAccess(user, challenge);
    if (!this.db.prepare('SELECT 1 FROM challenge_participations WHERE challenge_id=? AND user_id=?').get(challengeId, user.id)
      && challenge.sponsor_id !== user.id) throw forbidden('Join this challenge to see its participants.');
    return this.db.prepare(`SELECT u.display_name,u.handle,p.joined_at,
      COALESCE((SELECT SUM(a.steps) FROM verified_activity a WHERE a.user_id=p.user_id
        AND a.local_date BETWEEN ? AND ? AND a.source='health-connect'),0) verified_steps
      FROM challenge_participations p JOIN users u ON u.id=p.user_id
      WHERE p.challenge_id=? ORDER BY verified_steps DESC,p.joined_at ASC,u.handle ASC`)
      .all(challenge.starts_on, challenge.ends_on, challengeId)
      .map((row, index) => ({ ...row, rank: index + 1 }));
  }

  joinChallenge(user, challengeId) {
    const challenge = this.getChallenge(challengeId);
    this.assertChallengeAccess(user, challenge);
    if (challenge.sponsor_id === user.id) throw forbidden('Sponsors cannot claim rewards from their own challenge.');
    if (challenge.status !== 'active' || challenge.funding_status !== 'confirmed') throw bad('Challenge is not funded and active.');
    const today = this.iso().slice(0, 10);
    if (challenge.starts_on > today || challenge.ends_on < today) throw bad('Challenge is outside its participation dates.');
    this.db.prepare(`INSERT OR IGNORE INTO challenge_participations (challenge_id,user_id,joined_at)
      VALUES (?,?,?)`).run(challengeId, user.id, this.iso());
    return { joined: true, challengeId };
  }

  async createRewardClaim(user, challengeId, input) {
    if (this.rewardNetwork !== 'testnet') throw forbidden('Testnet reward claims are disabled.');
    await this.assertTestnetNetwork();
    const challenge = this.getChallenge(challengeId);
    if (challenge.funding_status !== 'confirmed' || challenge.status !== 'active') throw bad('Challenge is not funded and active.');
    if (!this.db.prepare('SELECT 1 FROM challenge_participations WHERE challenge_id=? AND user_id=?').get(challengeId, user.id)) {
      throw forbidden('Challenge participation is required.');
    }
    const total = this.db.prepare(`SELECT COALESCE(SUM(steps),0) total FROM verified_activity
      WHERE user_id=? AND local_date BETWEEN ? AND ? AND source='health-connect'`).get(user.id, challenge.starts_on, challenge.ends_on).total;
    if (Number(total) < challenge.target_steps) throw bad('Verified Health Connect activity has not reached the target.');
    if (this.db.prepare('SELECT 1 FROM reward_claims WHERE challenge_id=? AND user_id=?').get(challengeId, user.id)) {
      throw conflict('Reward was already claimed.');
    }
    const parsed = await this.fiber.parseInvoice(String(input.payoutInvoice ?? ''));
    const invoiceAmount = fromHex(parsed.invoice?.amount ?? '0x0');
    const payoutHash = parsed.invoice?.data?.payment_hash;
    if (parsed.invoice?.currency !== 'Fibt') throw bad('Payout invoice must use CKB testnet.');
    if (invoiceAmount !== challenge.reward_per_user) throw bad('Payout invoice amount does not match the reward.');
    if (!/^0x[0-9a-fA-F]{64}$/.test(String(payoutHash))) throw bad('Payout invoice has no valid payment hash.');
    const claimId = id('clm');
    transaction(this.db, () => {
      const fresh = this.getChallenge(challengeId);
      const remaining = BigInt(fresh.budget_shannons) - BigInt(fresh.reserved_shannons) - BigInt(fresh.paid_shannons);
      if (remaining < BigInt(fresh.reward_per_user)) throw conflict('Challenge reward budget is exhausted.');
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
      this.db.prepare(`UPDATE sponsored_challenges SET reserved_shannons=? WHERE id=?`)
        .run((BigInt(fresh.reserved_shannons) + BigInt(fresh.reward_per_user)).toString(), challengeId);
      this.audit(user.id, 'reward.claim_queued', 'claim', claimId, { challengeId, payoutHash });
    });
    return this.getClaim(claimId);
  }

  async processQueuedClaims() {
    if (this.rewardNetwork !== 'testnet' || this.payoutWorkerRunning) return [];
    this.payoutWorkerRunning = true;
    try {
      await this.assertTestnetNetwork();
      const claims = this.db.prepare(`SELECT * FROM reward_claims WHERE status IN ('queued','paying') ORDER BY created_at LIMIT 20`).all();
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
      return this.getClaim(current.id);
    });
  }

  listClaims(user) {
    return this.db.prepare('SELECT * FROM reward_claims WHERE user_id=? ORDER BY created_at DESC').all(user.id);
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
    return {
      id: row.id, email: row.email, displayName: row.display_name, handle: row.handle,
      role: row.role === 'sponsor' && sponsorGrant ? 'sponsor' : 'user',
    };
  }

  iso() { return this.now().toISOString(); }
}

function positiveAmount(value, name) {
  if (!/^\d+$/.test(String(value)) || BigInt(value) <= 0n) throw bad(`${name} must be positive shannons.`);
  return BigInt(value);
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
