/**
 * Single-flight gate for Health Connect syncs. Only one sync runs at a time. A manual request that arrives mid-sync is remembered and
 * runs exactly once afterwards (keeping a permission request); automatic requests mid-sync are dropped because the running sync already
 * covers them. Automatic requests are also rate-limited. A follow-up never queues another follow-up on its own, so no loop is possible.
 */
export function createSyncGate(run: (requestAccess: boolean) => Promise<void>, now: () => number = Date.now, autoIntervalMs = 60_000) {
  let busy = false; let queued = false; let queuedAccess = false; let lastAuto = -Infinity;
  const gate = {
    get busy() { return busy; },
    async request(requestAccess = false, automatic = false): Promise<'ran' | 'queued' | 'skipped'> {
      if (busy) { if (automatic) return 'skipped'; queued = true; queuedAccess = queuedAccess || requestAccess; return 'queued'; }
      if (automatic && now() - lastAuto < autoIntervalMs) return 'skipped';
      busy = true; if (automatic) lastAuto = now();
      try { await run(requestAccess); } catch { /* the runner reports its own errors; the gate must always release */ }
      finally { busy = false; }
      if (queued) { const access = queuedAccess; queued = false; queuedAccess = false; await gate.request(access, false); }
      return 'ran';
    },
  };
  return gate;
}
