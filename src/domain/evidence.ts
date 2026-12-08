export type StepEvidenceRecord = {
  recordId: string;
  dataOrigin: string;
  recordingMethod: number;
  startTime: string;
  endTime: string;
  count: number;
};

export type EvidenceExclusion = 'other-source' | 'manual-or-unknown' | 'missing-metadata' | 'crosses-midnight' | 'overlaps-other-record' | 'invalid-interval';

export type EvidencePartition = {
  eligible: StepEvidenceRecord[];
  excluded: { record: StepEvidenceRecord; reason: EvidenceExclusion }[];
};

/**
 * Splits raw Health Connect step records into those that may be submitted unchanged and those
 * that are ambiguous. Records are never edited or apportioned: a record that crosses local
 * midnight or overlaps any other record (same or different source) is excluded entirely, because
 * its steps cannot be attributed to one day or de-duplicated without inventing an allocation.
 * Excluding records can only lower a participant's total, never raise it.
 */
export function partitionStepEvidence(
  raw: readonly { metadata?: { id?: string; dataOrigin?: string; recordingMethod?: number }; startTime: string; endTime: string; count: number }[],
  localDay: (ms: number) => string
): EvidencePartition {
  const excluded: EvidencePartition['excluded'] = [];
  const candidates: (StepEvidenceRecord & { startMs: number; endMs: number })[] = [];
  for (const item of raw) {
    const placeholder = (): StepEvidenceRecord => ({
      recordId: item.metadata?.id ?? '', dataOrigin: item.metadata?.dataOrigin ?? '',
      recordingMethod: Number(item.metadata?.recordingMethod), startTime: item.startTime, endTime: item.endTime, count: Number(item.count),
    });
    if (![1, 2].includes(Number(item.metadata?.recordingMethod))) { excluded.push({ record: placeholder(), reason: 'manual-or-unknown' }); continue; }
    if (!item.metadata?.id || !item.metadata.dataOrigin) { excluded.push({ record: placeholder(), reason: 'missing-metadata' }); continue; }
    const record = placeholder();
    const startMs = Date.parse(item.startTime);
    const endMs = Date.parse(item.endTime);
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs || !Number.isInteger(record.count) || record.count < 1) {
      excluded.push({ record, reason: 'invalid-interval' }); continue;
    }
    if (localDay(startMs) !== localDay(endMs - 1)) { excluded.push({ record, reason: 'crosses-midnight' }); continue; }
    candidates.push({ ...record, startMs, endMs });
  }
  const overlapping = new Set<number>();
  const order = candidates.map((_, index) => index).sort((a, b) => candidates[a].startMs - candidates[b].startMs || candidates[a].endMs - candidates[b].endMs);
  let reach = -1;
  let reachIndex = -1;
  for (const index of order) {
    const current = candidates[index];
    if (reachIndex >= 0 && current.startMs < reach) { overlapping.add(index); overlapping.add(reachIndex); }
    if (current.endMs > reach) { reach = current.endMs; reachIndex = index; }
  }
  const eligible: StepEvidenceRecord[] = [];
  candidates.forEach(({ startMs: _s, endMs: _e, ...record }, index) => {
    if (overlapping.has(index)) excluded.push({ record, reason: 'overlaps-other-record' });
    else eligible.push(record);
  });
  return { eligible, excluded };
}

export type SourceSelection = EvidencePartition & {
  chosenOrigin: string | null;
  candidates: { origin: string; eligibleCount: number; eligibleSteps: number }[];
};

/**
 * Health Connect de-duplicates overlapping sources by priority rather than adding them. Walk does the
 * conservative equivalent: each source is evaluated on its own and only the single source with the most
 * unambiguous steps is submitted, exactly as recorded. Other sources' records are left out (never merged,
 * edited or apportioned), which can only lower the total.
 */
export function selectSingleSourceEvidence(
  raw: Parameters<typeof partitionStepEvidence>[0],
  localDay: (ms: number) => string
): SourceSelection {
  const groups = new Map<string, typeof raw[number][]>();
  for (const item of raw) {
    const origin = item.metadata?.dataOrigin ?? '';
    groups.set(origin, [...(groups.get(origin) ?? []), item]);
  }
  const results = [...groups].map(([origin, items]) => ({ origin, partition: partitionStepEvidence(items, localDay) }));
  const steps = (result: (typeof results)[number]) => result.partition.eligible.reduce((total, record) => total + record.count, 0);
  const usable = results.filter(result => result.origin && result.partition.eligible.length);
  usable.sort((a, b) => steps(b) - steps(a) || a.origin.localeCompare(b.origin));
  const chosen = usable[0];
  const candidates = usable.map(result => ({ origin: result.origin, eligibleCount: result.partition.eligible.length, eligibleSteps: steps(result) }));
  const excluded: EvidencePartition['excluded'] = [];
  for (const result of results) {
    excluded.push(...result.partition.excluded);
    if (result !== chosen) for (const record of result.partition.eligible) excluded.push({ record, reason: 'other-source' });
  }
  return { eligible: chosen ? chosen.partition.eligible : [], excluded, chosenOrigin: chosen?.origin ?? null, candidates };
}
