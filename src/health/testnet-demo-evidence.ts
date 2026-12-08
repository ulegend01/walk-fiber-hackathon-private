import { aggregateRecord, getGrantedPermissions, initialize, readRecords, requestPermission } from 'react-native-health-connect';
import { apiRequest } from '../api/client';
import { partitionStepEvidence, type EvidenceExclusion } from '../domain/evidence';

type HealthConnectStepsRecord = {
  startTime: string;
  endTime: string;
  count: number;
  metadata?: {
    id?: string;
    dataOrigin?: string;
    recordingMethod?: number;
  };
};

export type EvidenceSubmission = {
  id: string;
  challengeId: string;
  totalSteps: number;
  evidenceHash: string;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: string;
  excludedCount: number;
  excludedReasons: Partial<Record<EvidenceExclusion, number>>;
};

export async function submitChallengeActivityForTestnetReview(
  challengeId: string,
  startsOn: string,
  endsOn: string,
): Promise<EvidenceSubmission> {
  if (!(await initialize())) throw new Error('Health Connect is not available on this device.');
  let permissions = await getGrantedPermissions();
  const canReadSteps = () => permissions.some(permission => permission.accessType === 'read' && permission.recordType === 'Steps');
  if (!canReadSteps()) {
    await requestPermission([{ accessType: 'read', recordType: 'Steps' }]);
    permissions = await getGrantedPermissions();
  }
  if (!canReadSteps()) throw new Error('Allow Walk to read steps in Health Connect, then try again.');

  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  const startTime = localMidnight(startsOn);
  const endTime = localMidnight(addLocalDay(endsOn));
  const rawRecords: HealthConnectStepsRecord[] = [];
  let pageToken: string | undefined;
  let pages = 0;
  do {
    const result = await readRecords('Steps', {
      timeRangeFilter: { operator: 'between', startTime, endTime },
      ascendingOrder: true,
      pageSize: 500,
      ...(pageToken ? { pageToken } : {}),
    });
    pages += 1;
    if (pages > 10) throw new Error('This date range has too many activity records to review safely.');
    rawRecords.push(...(result.records as HealthConnectStepsRecord[]));
    pageToken = result.pageToken || undefined;
  } while (pageToken);

  // Records are submitted exactly as Health Connect returned them. Ambiguous ones (manual or unknown
  // source, crossing local midnight, or overlapping another record) are left out, never adjusted.
  const dayFormatter = new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' });
  const { eligible: records, excluded } = partitionStepEvidence(rawRecords, ms => dayFormatter.format(new Date(ms)));
  if (records.length > 500) throw new Error('This date range has too many source records to review safely. Try again after choosing a single step source in Health Connect.');
  if (!records.length) throw new Error('No unambiguous step records from an automatic or actively recorded source were found in this challenge’s dates.');

  // Health Connect's own aggregation de-duplicates sources by priority. If the raw records we would
  // submit add up to more than that de-duplicated total, the data is ambiguous and nothing is sent.
  const aggregate = await aggregateRecord({ recordType: 'Steps', timeRangeFilter: { operator: 'between', startTime, endTime } });
  const submittedTotal = records.reduce((total, record) => total + record.count, 0);
  if (submittedTotal > Number(aggregate.COUNT_TOTAL)) {
    throw new Error('Your step sources overlap in a way Walk cannot safely separate. Choose one step source in Health Connect and try again.');
  }

  const base = '/v1/testnet-demo/challenges/' + encodeURIComponent(challengeId);
  const request = await apiRequest<{ nonce: string }>(base + '/activity/nonce', { method: 'POST', body: '{}' });
  const submitted = await apiRequest<Omit<EvidenceSubmission, 'excludedCount' | 'excludedReasons'>>(base + '/activity', {
    method: 'POST',
    body: JSON.stringify({ nonce: request.nonce, timezone, records }),
  });
  const excludedReasons: EvidenceSubmission['excludedReasons'] = {};
  for (const item of excluded) excludedReasons[item.reason] = (excludedReasons[item.reason] ?? 0) + 1;
  return { ...submitted, excludedCount: excluded.length, excludedReasons };
}

function localMidnight(day: string) {
  const match = day.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) throw new Error('Challenge dates are not valid.');
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 0, 0, 0, 0).toISOString();
}

function addLocalDay(day: string) {
  const match = day.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) throw new Error('Challenge dates are not valid.');
  const next = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]) + 1);
  return `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}-${String(next.getDate()).padStart(2, '0')}`;
}
