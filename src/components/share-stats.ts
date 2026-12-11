/** Personal records computed on the phone from stored day totals. Returns null when there is not enough recorded data (never a made-up zero). */
export function personalStats(totals: readonly { localDate: string; steps: number; goal?: number | null }[], today: string, goal: number) {
  const recorded = totals.filter(t => t.steps > 0); if (!recorded.length) return null;
  const best = recorded.reduce((a, b) => (b.steps > a.steps ? b : a));
  const byDay = new Map(totals.map(t => [t.localDate, t])); const prev = (d: string) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() - 1); return x.toISOString().slice(0, 10); };
  const hit = (d: string) => { const t = byDay.get(d); return Boolean(t) && t!.steps >= (t!.goal ?? goal); };
  let day = hit(today) ? today : prev(today); let streak = 0; const start = day;
  while (hit(day)) { streak += 1; day = prev(day); }
  const recent: boolean[] = []; let d = start; for (let i = 0; i < 7; i += 1) { recent.unshift(hit(d)); d = prev(d); }
  const labels = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa']; const week: { label: string; steps: number }[] = []; let w = today; for (let i = 0; i < 7; i += 1) { week.unshift({ label: labels[new Date(`${w}T12:00:00Z`).getUTCDay()], steps: byDay.get(w)?.steps ?? 0 }); w = prev(w); }
  const short = (k: string) => new Date(`${k}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  return { best, streak, recent, week, weekRange: `${short(w === today ? today : prev(w) && (() => { let x = today; for (let i = 0; i < 6; i += 1) x = prev(x); return x; })())} – ${short(today)}` };
}
