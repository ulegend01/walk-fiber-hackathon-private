// One definition of "what state is this campaign in", used by the API, the public share page and (through the API) every app screen.
// Funding and lifecycle are separate: a campaign can be funded and still be upcoming, or open and full.
//
// funding:   unfunded | awaiting_payment | funded
// lifecycle: awaiting_funding | upcoming | open | full | ended_claims | completed | closed | cancelled
//   upcoming      funded, start date not reached. Places CANNOT be reserved before the start date: people can join from the first day.
//   open          running, a place (and reward capacity) is available
//   full          running, but all places are taken or the reward pool is used up
//   ended_claims  walking window over, rewards can still be claimed until the claim deadline
//   completed     claim period over (or sponsor-marked complete), funds not yet settled
//   closed        sponsor closed it and unused funds were released
//   cancelled     never funded or cancelled before it started

export function claimEnd(challenge) {
  return challenge.claim_deadline && challenge.claim_deadline > challenge.ends_on ? challenge.claim_deadline : challenge.ends_on;
}

/** @param {{challenge:object, today:string, placesTaken:number, rewardRoom:boolean, isSponsor?:boolean, joined?:boolean, claimed?:boolean, expiredUnpaid?:boolean}} input */
export function campaignLifecycle({ challenge, today, placesTaken = 0, rewardRoom = true, isSponsor = false, joined = false, claimed = false, expiredUnpaid = false }) {
  const funded = challenge.funding_status === 'confirmed';
  const funding = funded ? 'funded' : (challenge.status === 'cancelled' || challenge.funding_status === 'failed' || expiredUnpaid) ? 'unfunded' : 'awaiting_payment';
  let state;
  if (challenge.status === 'cancelled') state = 'cancelled';
  else if (!funded) state = funding === 'unfunded' ? 'cancelled' : 'awaiting_funding';
  else if (challenge.closed_at) state = 'closed';
  else if (challenge.status === 'completed') state = 'completed';
  else if (challenge.starts_on > today) state = 'upcoming';
  else if (challenge.ends_on >= today) {
    const placesFull = challenge.max_rewarded != null && placesTaken >= challenge.max_rewarded;
    state = placesFull || !rewardRoom ? 'full' : 'open';
  } else state = claimEnd(challenge) >= today ? 'ended_claims' : 'completed';

  const reason = state === 'full' ? ((challenge.max_rewarded != null && placesTaken >= challenge.max_rewarded) ? 'places_full' : 'pool_exhausted') : null;
  const labels = { awaiting_funding: 'Awaiting payment', upcoming: 'Starts soon', open: 'Open', full: reason === 'pool_exhausted' ? 'Reward pool used up' : 'Full', ended_claims: 'Ended, claims open', completed: 'Completed', closed: 'Closed', cancelled: 'Cancelled' };
  const label = labels[state];

  let role = isSponsor ? 'organizer' : claimed ? 'completed_by_you' : joined ? 'participant' : 'visitor';
  let canJoin = false; let joinNote;
  if (isSponsor) joinNote = 'You organize this campaign. Organizers cannot take part in their own rewards.';
  else if (joined) joinNote = 'You have joined this campaign.';
  else if (claimed) joinNote = 'You already earned a reward here.';
  else if (state === 'open') { canJoin = true; joinNote = 'Join to reserve your reward place. Only steps after you join count.'; }
  else if (state === 'upcoming') joinNote = `Places cannot be reserved early. Joining opens on ${challenge.starts_on}.`;
  else if (state === 'full') joinNote = reason === 'pool_exhausted' ? 'The reward pool is used up, so joining would not earn a reward.' : 'All reward places for this campaign are taken, so joining is closed.';
  else if (state === 'ended_claims' || state === 'completed' || state === 'closed') joinNote = 'This campaign has ended. Joining is closed.';
  else if (state === 'cancelled') joinNote = 'This campaign was cancelled.';
  else joinNote = 'This campaign is not open yet.';
  return { funding, state, label, reason, role, canJoin, joinNote };
}

/** Legacy field kept for older app versions: they only understand these words. */
export function legacyPhase(life) {
  return { awaiting_funding: 'funding', upcoming: 'upcoming', open: 'active', full: 'active', ended_claims: 'completed', completed: 'completed', closed: 'completed', cancelled: 'cancelled' }[life.state];
}

/** One-line description of the reward for a card: never the whole budget, and a milestone ladder is not described by its first step. */
export function rewardSummary({ milestones = [], mode = null, targetSteps, rewardPerUser, maxPerPerson }) {
  if (milestones.length) {
    const steps = milestones.map(m => Number(m.target_steps));
    return { kind: 'milestones', count: milestones.length, firstSteps: Math.min(...steps), finalSteps: Math.max(...steps), maxPerPerson: String(maxPerPerson), cumulative: mode === 'cumulative',
      headline: `${milestones.length} milestone${milestones.length === 1 ? '' : 's'} · ${Math.min(...steps).toLocaleString('en-US')}–${Math.max(...steps).toLocaleString('en-US')} steps` };
  }
  return { kind: 'fixed', targetSteps: Number(targetSteps), maxPerPerson: String(rewardPerUser), cumulative: false, headline: `${Number(targetSteps).toLocaleString('en-US')} steps` };
}

/** Built-in cover artwork. A cover is presentation only: it never touches money, places or rewards, so it stays editable while a campaign is running. */
export const COVER_TEMPLATES = [
  { key: 'walking', label: 'Walking and outdoors', hue: 'green' },
  { key: 'community', label: 'Community event', hue: 'blue' },
  { key: 'milestones', label: 'Milestone challenge', hue: 'amber' },
  { key: 'workplace', label: 'Workplace wellness', hue: 'teal' },
  { key: 'personal', label: 'Personal fitness', hue: 'violet' },
  { key: 'sponsored', label: 'Sponsored rewards', hue: 'coral' },
];
export const coverKey = (value, fallback) => (COVER_TEMPLATES.some(t => t.key === value) ? value : fallback);
export const defaultCover = challenge => (challenge.milestone_mode ? 'milestones' : 'sponsored');

/**
 * What participants can actually win in total, from authoritative integer amounts: places x the most one person can earn.
 * This is not the funding. Funding may be larger (unallocated money stays with the organizer) and is only shown on financial screens.
 */
export function rewardPool({ places, placesTaken = 0, maxPerPerson, budget, reserved = 0n, paid = 0n }) {
  const per = BigInt(maxPerPerson ?? 0); const n = places == null ? null : BigInt(places);
  if (n === null) return { known: false, maxPerPerson: per.toString(), places: null };
  const pool = n * per; const bud = BigInt(budget ?? 0); const res = BigInt(reserved); const pd = BigInt(paid);
  const left = pool - res - pd;
  return { known: true, places: Number(n), placesTaken: Number(placesTaken), placesLeft: Math.max(0, Number(n) - Number(placesTaken)), maxPerPerson: per.toString(), poolShannons: pool.toString(),
    reservedShannons: res.toString(), distributedShannons: pd.toString(), remainingShannons: (left > 0n ? left : 0n).toString(), fundingShannons: bud.toString(), unallocatedShannons: (bud > pool ? bud - pool : 0n).toString() };
}
