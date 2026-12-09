/**
 * Account-generation guard. Every sign-in, sign-out or expired-session clearing bumps the generation. A read request records the generation
 * when it starts; if the generation changed before the response arrives, the response belongs to a previous account and must be discarded.
 */
export function createAccountEpoch() {
  let generation = 0;
  return {
    current: () => generation,
    bump: () => { generation += 1; return generation; },
    isStale: (startedAt: number) => startedAt !== generation,
  };
}
