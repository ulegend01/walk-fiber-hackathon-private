export type StepEvidenceRecord = {
  recordId: string;
  dataOrigin: string;
  recordingMethod: number;
  startTime: string;
  endTime: string;
  count: number;
};

export type EvidenceExclusion = 'manual-or-unknown' | 'missing-metadata' | 'crosses-midnight' | 'overlaps-other-record' | 'invalid-interval';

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
