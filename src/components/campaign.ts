// Shared campaign display helpers so every screen says the same thing about the same campaign.
export type Lifecycle = { funding: 'unfunded' | 'awaiting_payment' | 'funded'; state: 'awaiting_funding' | 'upcoming' | 'open' | 'full' | 'ended_claims' | 'completed' | 'closed' | 'cancelled'; label: string; reason: string | null; role: 'organizer' | 'participant' | 'completed_by_you' | 'visitor'; canJoin: boolean; joinNote: string };
export type RewardSummary = { kind: 'milestones' | 'fixed'; count?: number; firstSteps?: number; finalSteps?: number; targetSteps?: number; maxPerPerson: string; cumulative: boolean; headline: string };

export function ckbText(shannons: string | number | bigint | null | undefined): string {
  try {
    const n = BigInt(shannons ?? 0); const whole = n / 100000000n; const frac = (n % 100000000n).toString().padStart(8, '0').replace(/0+$/, '');
    return `${whole.toLocaleString('en-US')}${frac ? '.' + frac : ''} CKB`;
  } catch { return '0 CKB'; }
}

/** "3 milestones · 100–300 steps" or "300 steps". */
export function goalLine(summary: RewardSummary | undefined, targetSteps: number): string { return summary?.headline ?? `${targetSteps.toLocaleString('en-US')} steps`; }

/** "Earn up to 0.1 CKB" for ladders, "Earn 0.1 CKB for finishing" for fixed rewards. Never the campaign budget. */
export function earnLine(summary: RewardSummary | undefined, rewardPerUser?: string): string {
  if (!summary) return rewardPerUser ? `Earn ${ckbText(rewardPerUser)}` : '';
  return summary.kind === 'milestones' ? `Earn up to ${ckbText(summary.maxPerPerson)}${summary.cumulative ? ' (each milestone pays)' : ' (highest milestone pays)'}` : `Earn ${ckbText(summary.maxPerPerson)} for finishing`;
}

export function lifecycleTone(l?: Lifecycle): 'success' | 'warning' | 'neutral' { return !l ? 'neutral' : l.state === 'open' ? 'success' : ['upcoming', 'awaiting_funding', 'full'].includes(l.state) ? 'warning' : 'neutral'; }

/** One date format everywhere: "11 Dec 2026". */
export function niceDay(day: string): string { return new Date(`${day}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }); }
export function niceDateTime(iso: string): string { return new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }); }
