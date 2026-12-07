export type IsoDate = string;
export type IsoDateTime = string;

export type UserProfile = {
  id: string;
  authSubjectId: string;
  handle: string;
  displayName: string;
  bio: string;
  avatarUri: string | null;
  dailyStepGoal: number;
  createdAt: IsoDateTime;
  updatedAt: IsoDateTime;
};

export type ProfileInput = Pick<
  UserProfile,
  'handle' | 'displayName' | 'bio' | 'dailyStepGoal'
> & { avatarUri?: string | null };

export type VerifiedDailyActivity = {
  userId: string;
  localDate: IsoDate;
  steps: number;
  source: 'health-connect';
  verification: 'verified';
  capturedAt: IsoDateTime;
};

export type Community = {
  id: string;
  slug: string;
  name: string;
  description: string;
  visibility: 'public' | 'private';
  ownerId: string;
  memberCount: number;
  createdAt: IsoDateTime;
};

export type CommunityMembership = {
  communityId: string;
  userId: string;
  role: 'owner' | 'moderator' | 'member';
  joinedAt: IsoDateTime;
};

export type ChallengeKind = 'free' | 'sponsored' | 'community';
export type ChallengeMetric = 'steps-total' | 'goal-days';

type ChallengeBase = {
  id: string;
  title: string;
  description: string;
  kind: ChallengeKind;
  metric: ChallengeMetric;
  target: number;
  startsOn: IsoDate;
  endsOn: IsoDate;
  status: 'draft' | 'open' | 'active' | 'completed' | 'cancelled';
  communityId: string | null;
};

export type FreeChallenge = ChallengeBase & {
  kind: 'free' | 'community';
  sponsor: null;
};

export type SponsoredChallenge = ChallengeBase & {
  kind: 'sponsored';
  sponsor: {
    name: string;
    fundingAmountShannons: string;
    fundingStatus: 'unfunded' | 'pending' | 'confirmed' | 'failed';
    fundingTransactionHash: string | null;
  };
};

export type Challenge = FreeChallenge | SponsoredChallenge;

export type ChallengeParticipation = {
  challengeId: string;
  userId: string;
  joinedAt: IsoDateTime;
  progress: number;
  completionStatus: 'in-progress' | 'completed';
  verification: 'pending' | 'verified' | 'rejected';
};

export type RewardClaim = {
  id: string;
  challengeId: string;
  userId: string;
  amountShannons: string;
  status: 'eligible' | 'queued' | 'paying' | 'paid' | 'failed';
  fiberPaymentHash: string | null;
  createdAt: IsoDateTime;
  paidAt: IsoDateTime | null;
};

export type DashboardSnapshot = {
  todaySteps: number;
  dailyGoal: number;
  dailyProgress: number;
  sevenDaySteps: number;
  goalDays: number;
  currentStreak: number;
};

export type LeaderboardEntry = {
  rank: number;
  userId: string;
  displayName: string;
  handle: string;
  steps: number;
  goalDays: number;
};
