// Organizer tools for a published campaign: edit (with a reviewable preview), top up or release funds, cancel before it starts.
// Rules protect people who already joined: nothing that lowers a reward, raises a requirement, removes a place or shortens a period can be applied once
// anyone has joined or the campaign has started. Money only moves in the same database transaction as the change, and increases in commitment are
// refused unless the extra funding is already in the organizer's wallet.
import { id } from './security.mjs';
import { transaction } from './database.mjs';
import { planMilestones } from './campaign-rules.mjs';
import { campaignLifecycle, coverKey, defaultCover } from './campaign-lifecycle.mjs';

const httpError = (status, message) => { const e = new Error(message); e.status = status; return e; };
const bad = m => httpError(400, m); const forbidden = m => httpError(403, m); const notFound = m => httpError(404, m); const conflict = m => httpError(409, m);
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const validDay = v => DAY.test(String(v)) && new Date(`${v}T00:00:00.000Z`).toISOString().slice(0, 10) === v;
const ckb = s => { const n = BigInt(s); const w = n / 100000000n; const f = (n % 100000000n).toString().padStart(8, '0').replace(/0+$/, ''); return `${w}${f ? '.' + f : ''} CKB`; };
const big = (v, name) => { try { const n = BigInt(v); if (n <= 0n) throw new Error(); return n; } catch { throw bad(`${name} must be a positive whole number of shannons.`); } };

export class CampaignManager {
  constructor(service) {
    this.service = service; this.db = service.db;
    this.db.exec(`CREATE TABLE IF NOT EXISTS campaign_revisions (
      id TEXT PRIMARY KEY, challenge_id TEXT NOT NULL, actor_id TEXT NOT NULL, kind TEXT NOT NULL, changes TEXT NOT NULL,
      funding_delta_shannons TEXT NOT NULL DEFAULT '0', summary TEXT NOT NULL, created_at TEXT NOT NULL,
      FOREIGN KEY (challenge_id) REFERENCES sponsored_challenges(id) ON DELETE RESTRICT);
      CREATE INDEX IF NOT EXISTS campaign_revisions_challenge ON campaign_revisions(challenge_id, created_at)`);
  }
  get wallet() { return this.service.wallet; }
  today() { return this.service.iso().slice(0, 10); }

  own(user, challengeId) {
    const challenge = this.service.getChallenge(challengeId);
    if (challenge.sponsor_id !== user.id) throw forbidden('Only the organizer can manage this campaign.');
    return challenge;
  }

  facts(challenge) {
    const today = this.today();
    const places = Number(this.db.prepare('SELECT COUNT(*) c FROM reward_places WHERE challenge_id=?').get(challenge.id).c);
    const joined = Number(this.db.prepare('SELECT COUNT(*) c FROM challenge_participations WHERE challenge_id=?').get(challenge.id).c);
    const claims = Number(this.db.prepare("SELECT (SELECT COUNT(*) FROM reward_claims WHERE challenge_id=? AND status<>'failed')+(SELECT COUNT(*) FROM milestone_claims WHERE challenge_id=?) c").get(challenge.id, challenge.id).c);
    const reserved = challenge.allocation_mode === 'reserved-at-join';
    const started = challenge.starts_on <= today;
    const protectedTerms = joined > 0 || places > 0 || started;
    const escrow = this.wallet.balance(`campaign:${challenge.id}:escrow`);
    const milestones = this.db.prepare('SELECT idx,title,target_steps,reward_shannons FROM campaign_milestones WHERE challenge_id=? ORDER BY idx').all(challenge.id);
    return { today, places, joined, claims, reserved, started, protectedTerms, escrow, milestones };
  }

  /** What the organizer can and cannot change right now, with the reason for each restriction. Drives the Manage screen. */
  describe(user, challengeId) {
    const challenge = this.own(user, challengeId); const f = this.facts(challenge);
    const life = this.service.lifecycleFor(challenge, { userId: user.id });
    const open = challenge.funding_status === 'confirmed' && !['cancelled', 'closed', 'completed'].includes(life.state);
    const lock = (why) => ({ editable: false, reason: why });
    const ok = (note) => ({ editable: true, note: note ?? null });
    const prot = f.joined > 0 ? 'People have already joined, so this cannot change.' : 'The campaign has started, so this cannot change.';
    const fin = !f.reserved ? lock('This older campaign pays first-come and cannot be changed financially.') : f.escrow <= 0n ? lock('This campaign’s funds are held outside the Walk wallet ledger.') : null;
    const fields = {
      title: open ? ok() : lock('This campaign is closed.'),
      description: open ? ok() : lock('This campaign is closed.'),
      startsOn: !open ? lock('This campaign is closed.') : f.protectedTerms ? lock(prot) : ok(),
      endsOn: !open ? lock('This campaign is closed.') : ok(f.protectedTerms ? 'You can extend the end date, not shorten it.' : null),
      claimDeadline: !open ? lock('This campaign is closed.') : ok(f.protectedTerms ? 'You can extend the claim deadline, not shorten it.' : null),
      targetSteps: challenge.milestone_mode ? lock('Use the milestone targets.') : !open ? lock('This campaign is closed.') : ok(f.protectedTerms ? 'You can lower the target, not raise it.' : null),
      rewards: !open ? lock('This campaign is closed.') : fin ?? (f.protectedTerms ? lock(prot) : ok()),
      places: !open ? lock('This campaign is closed.') : fin ?? ok(f.places > 0 ? `You can add places, but not go below the ${f.places} already taken.` : null),
      cover: open ? ok('Artwork only. It does not change rewards, places or funding.') : lock('This campaign is closed.'),
      budget: !open ? lock('This campaign is closed.') : fin ?? ok('Adding funds comes from your wallet. Reducing returns only money no one is owed.'),
    };
    const canCancel = open && life.state === 'upcoming' && f.joined === 0 && f.places === 0 && f.escrow >= 0n && f.reserved;
    const canClose = ['ended_claims', 'completed'].includes(life.state);
    return {
      challengeId, lifecycle: life, fields, canCancel, cover: coverKey(challenge.cover, defaultCover(challenge)), pool: this.service.poolFor(challenge, f.places),
      cancelNote: canCancel ? 'Cancelling returns the full funding to your wallet.' : life.state === 'upcoming' ? 'People have joined, so it cannot be cancelled. You can close it after the claim deadline.' : f.started ? 'A campaign that has started cannot be cancelled. Close it after the claim deadline to recover unused funds.' : 'Not available.',
      canClose, closeNote: canClose ? 'Close the campaign and return unused funds.' : 'You can close the campaign after the claim deadline.',
      counts: { joined: f.joined, placesTaken: f.places, claims: f.claims },
      escrowShannons: f.escrow.toString(),
      revisions: this.history(challengeId), unsupported: ['Uploading your own cover image (planned)', 'Visibility changes', 'Invitation settings'],
    };
  }

  history(challengeId) {
    return this.db.prepare('SELECT id,kind,summary,changes,funding_delta_shannons,created_at FROM campaign_revisions WHERE challenge_id=? ORDER BY created_at DESC LIMIT 30').all(challengeId)
      .map(r => ({ id: r.id, kind: r.kind, summary: r.summary, changes: JSON.parse(r.changes), fundingDeltaShannons: r.funding_delta_shannons, at: r.created_at }));
  }

  /** What participants and visitors may see: plain-language updates only. */
  publicUpdates(challengeId) {
    return this.db.prepare("SELECT summary,created_at at FROM campaign_revisions WHERE challenge_id=? AND kind='edit' ORDER BY created_at DESC LIMIT 5").all(challengeId).map(r => ({ summary: r.summary, at: r.at }));
  }

  /** Validate a proposed edit against the current campaign. Returns the plan; throws nothing for rule violations (they are listed as problems). */
  plan(user, challengeId, input) {
    const challenge = this.own(user, challengeId); const f = this.facts(challenge);
    const life = this.service.lifecycleFor(challenge, { userId: user.id });
    const problems = []; const changes = []; const summaries = [];
    const ch = input?.changes ?? {};
    if (challenge.funding_status !== 'confirmed') throw conflict('Only a funded campaign can be edited here. An unpaid campaign can be cancelled and created again.');
    if (['cancelled', 'closed', 'completed'].includes(life.state)) throw conflict('This campaign is closed, so it can no longer be edited.');
    const note = (field, from, to, text) => { changes.push({ field, from, to }); if (text) summaries.push(text); };
    const next = { title: challenge.title, description: challenge.description, startsOn: challenge.starts_on, endsOn: challenge.ends_on, claimDeadline: challenge.claim_deadline ?? challenge.ends_on,
      targetSteps: challenge.target_steps, places: challenge.max_rewarded, budget: BigInt(challenge.budget_shannons), reward: BigInt(challenge.reward_per_user), maxPer: BigInt(challenge.max_per_participant ?? challenge.reward_per_user),
      milestones: f.milestones.map(m => ({ targetSteps: m.target_steps, rewardShannons: m.reward_shannons })) };
    const prot = f.joined > 0 || f.places > 0 ? 'People have already joined' : 'The campaign has started';

    if (ch.title !== undefined) { const t = String(ch.title).trim(); if (t.length < 3 || t.length > 80) problems.push('The name needs 3 to 80 characters.'); else if (t !== challenge.title) { next.title = t; note('title', challenge.title, t, null); } }
    if (ch.description !== undefined) { const d = String(ch.description).trim().slice(0, 500); if (d !== (challenge.description ?? '')) { next.description = d; note('description', challenge.description, d, null); } }
    if (ch.cover !== undefined) { const k = coverKey(ch.cover, null); if (!k) problems.push('Choose one of the built-in covers.'); else if (k !== coverKey(challenge.cover, defaultCover(challenge))) { next.cover = k; note('cover', challenge.cover ?? null, k, 'Cover artwork changed'); } }
    if (ch.startsOn !== undefined && ch.startsOn !== challenge.starts_on) {
      if (!validDay(ch.startsOn)) problems.push('The start date is not valid.');
      else if (f.protectedTerms) problems.push(`${prot}, so the start date cannot change.`);
      else if (ch.startsOn < f.today) problems.push('The start date cannot be in the past.');
      else { next.startsOn = ch.startsOn; note('startsOn', challenge.starts_on, ch.startsOn, `Start date moved to ${ch.startsOn}`); }
    }
    if (ch.endsOn !== undefined && ch.endsOn !== challenge.ends_on) {
      if (!validDay(ch.endsOn)) problems.push('The end date is not valid.');
      else if (ch.endsOn < challenge.ends_on && f.protectedTerms) problems.push(`${prot}, so the end date can only be extended.`);
      else if (ch.endsOn < next.startsOn) problems.push('The end date cannot be before the start date.');
      else { next.endsOn = ch.endsOn; note('endsOn', challenge.ends_on, ch.endsOn, `${ch.endsOn > challenge.ends_on ? 'Campaign extended' : 'End date moved'} to ${ch.endsOn}`); }
    }
    if (ch.claimDeadline !== undefined && ch.claimDeadline !== (challenge.claim_deadline ?? challenge.ends_on)) {
      if (!validDay(ch.claimDeadline)) problems.push('The claim deadline is not valid.');
      else if (ch.claimDeadline < (challenge.claim_deadline ?? challenge.ends_on) && f.protectedTerms) problems.push(`${prot}, so the claim deadline can only be extended.`);
      else { next.claimDeadline = ch.claimDeadline; note('claimDeadline', challenge.claim_deadline, ch.claimDeadline, `Claim deadline ${ch.claimDeadline > (challenge.claim_deadline ?? challenge.ends_on) ? 'extended' : 'moved'} to ${ch.claimDeadline}`); }
    }
    if (next.claimDeadline < next.endsOn) { if (ch.claimDeadline === undefined && ch.endsOn !== undefined) next.claimDeadline = next.endsOn; else problems.push('The claim deadline must be on or after the end date.'); }
    if (ch.targetSteps !== undefined && Number(ch.targetSteps) !== challenge.target_steps && !challenge.milestone_mode) {
      const n = Number(ch.targetSteps);
      if (!Number.isInteger(n) || n < 1 || n > 10_000_000) problems.push('The step target must be a whole number of steps.');
      else if (n > challenge.target_steps && f.protectedTerms) problems.push(`${prot}, so the step target can only be lowered.`);
      else { next.targetSteps = n; note('targetSteps', challenge.target_steps, n, `Step goal ${n < challenge.target_steps ? 'lowered' : 'changed'} to ${n.toLocaleString('en-US')}`); }
    }
    const touchesMoney = ch.rewardShannons !== undefined || ch.milestones !== undefined || ch.maxPlaces !== undefined || ch.budgetShannons !== undefined;
    let fundingDelta = 0n;
    if (touchesMoney) {
      if (!f.reserved) problems.push('This older campaign pays first-come and cannot be changed financially.');
      else if (f.escrow <= 0n) problems.push('This campaign’s funds are held outside the Walk wallet ledger, so its money cannot be changed here.');
      else try {
        if (ch.rewardShannons !== undefined || ch.milestones !== undefined) {
          if (f.protectedTerms) throw new Error(`${prot}, so rewards cannot change. Reward changes are only possible before anyone joins.`);
        }
        if (challenge.milestone_mode && ch.milestones !== undefined) {
          const plan = planMilestones({ milestones: ch.milestones, cumulative: challenge.milestone_mode === 'cumulative', maxRewardedParticipants: ch.maxPlaces ?? next.places, budget: next.budget });
          next.maxPer = plan.perParticipantMax; next.milestones = ch.milestones; next.targetSteps = plan.milestones[0].target;
          note('milestones', f.milestones.map(m => `${m.target_steps}:${m.reward_shannons}`).join(','), ch.milestones.map(m => `${m.targetSteps}:${m.rewardShannons}`).join(','), 'Milestone targets and rewards updated');
        } else if (!challenge.milestone_mode && ch.rewardShannons !== undefined) {
          const r = big(ch.rewardShannons, 'The reward'); next.reward = r; next.maxPer = r; if (r !== BigInt(challenge.reward_per_user)) note('reward', challenge.reward_per_user, r.toString(), `Reward changed to ${ckb(r)}`);
        }
        if (ch.maxPlaces !== undefined && Number(ch.maxPlaces) !== challenge.max_rewarded) {
          const n = Number(ch.maxPlaces);
          if (!Number.isInteger(n) || n < 1 || n > 100_000) throw new Error('Reward places must be a whole number.');
          if (n < f.places) throw new Error(`${f.places} places are already taken, so there cannot be fewer than that.`);
          next.places = n; note('places', challenge.max_rewarded, n, `Reward places ${n > challenge.max_rewarded ? 'increased' : 'changed'} to ${n}`);
        }
        const liability = next.maxPer * BigInt(next.places);
        if (ch.budgetShannons !== undefined) next.budget = big(ch.budgetShannons, 'The budget');
        else if (liability > next.budget) next.budget = liability; // the extra needed is shown as additional funding
        if (next.budget < liability) throw new Error(`These terms can cost up to ${ckb(liability)} (${next.places} places × ${ckb(next.maxPer)}), so the budget cannot be lower than that.`);
        fundingDelta = next.budget - BigInt(challenge.budget_shannons);
        if (fundingDelta !== 0n) note('budget', challenge.budget_shannons, next.budget.toString(), fundingDelta > 0n ? `Budget increased to ${ckb(next.budget)}` : `Budget reduced to ${ckb(next.budget)}`);
        if (fundingDelta < 0n && f.escrow + fundingDelta < BigInt(challenge.reserved_shannons)) throw new Error('That would release money already reserved for people who joined.');
        if (fundingDelta > 0n && this.wallet.available(user.id) < fundingDelta) problems.push(`Your wallet has ${ckb(this.wallet.available(user.id))} but ${ckb(fundingDelta)} more is needed. Deposit more testnet CKB first.`);
      } catch (error) { problems.push(error.message); }
    }
    if (!changes.length && !problems.length) problems.push('Nothing was changed.');
    const liability = next.maxPer * BigInt(next.places);
    return { challenge, facts: f, next, changes, summaries, problems, fundingDelta, liability, ok: problems.length === 0 };
  }

  preview(user, challengeId, input) {
    const p = this.plan(user, challengeId, input);
    return {
      ok: p.ok, problems: p.problems, changes: p.changes, summaries: p.summaries,
      before: { budgetShannons: p.challenge.budget_shannons, places: p.challenge.max_rewarded, maxPerPersonShannons: p.challenge.max_per_participant ?? p.challenge.reward_per_user },
      after: { budgetShannons: p.next.budget.toString(), places: p.next.places, maxPerPersonShannons: p.next.maxPer.toString(), liabilityShannons: p.liability.toString(), unallocatedShannons: (p.next.budget - p.liability).toString() },
      additionalFundingShannons: (p.fundingDelta > 0n ? p.fundingDelta : 0n).toString(), refundShannons: (p.fundingDelta < 0n ? -p.fundingDelta : 0n).toString(),
      walletAvailableShannons: this.wallet.available(user.id).toString(),
    };
  }

  async amend(user, challengeId, input) {
    if (input?.confirm !== true) return this.preview(user, challengeId, input);
    const first = this.plan(user, challengeId, input);
    if (!first.ok) throw conflict(first.problems[0]);
    if (first.fundingDelta !== 0n) { this.wallet.assertEnabled(user); await this.wallet.assertSafe(); }
    const revisionId = id('rev');
    transaction(this.db, () => {
      const p = this.plan(user, challengeId, input); // re-read inside the transaction: a join that landed in between is respected
      if (!p.ok) throw conflict(p.problems[0]);
      const { next, fundingDelta } = p; const c = p.challenge;
      if (next.cover) this.db.prepare('UPDATE sponsored_challenges SET cover=? WHERE id=?').run(next.cover, challengeId);
      this.db.prepare('UPDATE sponsored_challenges SET title=?,description=?,starts_on=?,ends_on=?,claim_deadline=?,target_steps=?,max_rewarded=?,budget_shannons=?,reward_per_user=?,max_per_participant=? WHERE id=?')
        .run(next.title, next.description, next.startsOn, next.endsOn, next.claimDeadline, next.targetSteps, next.places, next.budget.toString(), c.milestone_mode ? next.maxPer.toString() : next.reward.toString(), next.maxPer.toString(), challengeId);
      if (c.milestone_mode && p.changes.some(x => x.field === 'milestones')) {
        const plan = planMilestones({ milestones: next.milestones, cumulative: c.milestone_mode === 'cumulative', maxRewardedParticipants: next.places, budget: next.budget });
        this.db.prepare('DELETE FROM campaign_milestones WHERE challenge_id=?').run(challengeId);
        for (const m of plan.milestones) this.db.prepare('INSERT INTO campaign_milestones (challenge_id,idx,title,target_steps,reward_shannons) VALUES (?,?,?,?,?)').run(challengeId, m.index, m.title, m.target, m.reward.toString());
        this.db.prepare('UPDATE sponsored_challenges SET reward_per_user=? WHERE id=?').run(plan.milestones.reduce((m, r) => (r.reward > m ? r.reward : m), 0n).toString(), challengeId);
      }
      if (fundingDelta > 0n) {
        const grant = this.db.prepare('SELECT budget_cap_shannons,allocated_shannons,cap_mode FROM sponsor_grants WHERE user_id=?').get(user.id);
        if (grant && grant.cap_mode !== 'none' && BigInt(grant.allocated_shannons) + fundingDelta > BigInt(grant.budget_cap_shannons)) throw forbidden('The testnet sponsor budget cap has been reached.');
        if (grant) this.db.prepare('UPDATE sponsor_grants SET allocated_shannons=? WHERE user_id=?').run((BigInt(grant.allocated_shannons) + fundingDelta).toString(), user.id);
        this.wallet.post(`amend:${revisionId}:topup`, 'campaign_topup', challengeId, [{ account: `user:${user.id}:available`, delta: -fundingDelta }, { account: `campaign:${challengeId}:escrow`, delta: fundingDelta }]);
      } else if (fundingDelta < 0n) {
        this.service.releaseSponsorBudget(user.id, -fundingDelta);
        this.wallet.post(`amend:${revisionId}:release`, 'campaign_release', challengeId, [{ account: `campaign:${challengeId}:escrow`, delta: fundingDelta }, { account: `user:${user.id}:available`, delta: -fundingDelta }]);
      }
      const summary = p.summaries.length ? p.summaries.join('. ') : 'Details updated';
      this.db.prepare('INSERT INTO campaign_revisions (id,challenge_id,actor_id,kind,changes,funding_delta_shannons,summary,created_at) VALUES (?,?,?,?,?,?,?,?)')
        .run(revisionId, challengeId, user.id, 'edit', JSON.stringify(p.changes), fundingDelta.toString(), summary, this.service.iso());
      this.service.audit(user.id, 'campaign.amended', 'challenge', challengeId, { revisionId, fields: p.changes.map(x => x.field), fundingDelta: fundingDelta.toString() });
    });
    return { applied: true, revisionId, challenge: this.service.challengeDetail(user, challengeId) };
  }

  /** Cancel a funded campaign nobody has joined and that has not started; the whole funding returns to the wallet. */
  async cancel(user, challengeId, input) {
    const d = this.describe(user, challengeId);
    if (!d.canCancel) throw conflict(d.cancelNote);
    if (input?.confirm !== true) return { canCancel: true, refundShannons: d.escrowShannons, note: d.cancelNote };
    this.wallet.assertEnabled(user); await this.wallet.assertSafe();
    const revisionId = id('rev');
    transaction(this.db, () => {
      const c = this.own(user, challengeId); const f = this.facts(c);
      if (f.joined > 0 || f.places > 0 || f.started) throw conflict('Someone joined just now, so the campaign cannot be cancelled.');
      if (f.escrow > 0n) this.wallet.post(`amend:${revisionId}:cancel`, 'campaign_cancel_refund', challengeId, [{ account: `campaign:${challengeId}:escrow`, delta: -f.escrow }, { account: `user:${user.id}:available`, delta: f.escrow }]);
      this.service.releaseSponsorBudget(user.id, BigInt(c.budget_shannons));
      this.db.prepare("UPDATE sponsored_challenges SET status='cancelled',closed_at=? WHERE id=? AND closed_at IS NULL").run(this.service.iso(), challengeId);
      this.db.prepare('INSERT INTO campaign_revisions (id,challenge_id,actor_id,kind,changes,funding_delta_shannons,summary,created_at) VALUES (?,?,?,?,?,?,?,?)')
        .run(revisionId, challengeId, user.id, 'cancel', JSON.stringify([{ field: 'status', from: c.status, to: 'cancelled' }]), (-f.escrow).toString(), 'Campaign cancelled before it started', this.service.iso());
      this.service.audit(user.id, 'campaign.cancelled', 'challenge', challengeId, { refunded: f.escrow.toString() });
    });
    return { cancelled: true, refundedShannons: d.escrowShannons };
  }
}
