import type {
  Challenge,
  ChallengeParticipation,
  RewardClaim,
  SponsoredChallenge,
  VerifiedDailyActivity,
} from './models';

export function calculateChallengeProgress(
  challenge: Challenge,
  activity: readonly VerifiedDailyActivity[],
  dailyGoal: number
) {
  const eligibleDays = activity.filter(
    day => day.localDate >= challenge.startsOn && day.localDate <= challenge.endsOn
  );
  return challenge.metric === 'goal-days'
    ? eligibleDays.filter(day => day.steps >= dailyGoal).length
    : eligibleDays.reduce((total, day) => total + day.steps, 0);
}

export function isSponsorFundingConfirmed(
  challenge: Challenge
): challenge is SponsoredChallenge {
  return (
    challenge.kind === 'sponsored' &&
    challenge.sponsor.fundingStatus === 'confirmed' &&
    challenge.sponsor.fundingTransactionHash !== null
  );
}

type ClaimInput = {
  id: string;
  challenge: Challenge;
  participation: ChallengeParticipation;
  amountShannons: string;
  createdAt: string;
};

export function createEligibleRewardClaim(input: ClaimInput): RewardClaim {
  if (input.challenge.kind !== 'sponsored') {
    throw new Error('Free and community challenges do not create financial reward claims.');
  }
  if (!isSponsorFundingConfirmed(input.challenge)) {
    throw new Error('Sponsor funding must be confirmed on-chain before claims are created.');
  }
  if (
    input.participation.challengeId !== input.challenge.id ||
    input.participation.completionStatus !== 'completed' ||
    input.participation.verification !== 'verified'
  ) {
    throw new Error('Only verified challenge completions are eligible for rewards.');
  }
  if (!/^\d+$/.test(input.amountShannons) || BigInt(input.amountShannons) <= 0n) {
    throw new Error('Reward amount must be a positive integer number of shannons.');
  }

  return {
    id: input.id,
    challengeId: input.challenge.id,
    userId: input.participation.userId,
    amountShannons: input.amountShannons,
    status: 'eligible',
    fiberPaymentHash: null,
    createdAt: input.createdAt,
    paidAt: null,
  };
}

export function markRewardPaid(
  claim: RewardClaim,
  fiberPaymentHash: string,
  paidAt: string
): RewardClaim {
  if (claim.status !== 'paying') {
    throw new Error('A reward must be in the paying state before it can be marked paid.');
  }
  if (!/^0x[0-9a-fA-F]{64}$/.test(fiberPaymentHash)) {
    throw new Error('A real 32-byte Fiber payment hash is required.');
  }
  return { ...claim, status: 'paid', fiberPaymentHash, paidAt };
}
