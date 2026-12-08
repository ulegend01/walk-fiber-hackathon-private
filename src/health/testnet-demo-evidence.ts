import { getGrantedPermissions, initialize, readRecords, requestPermission } from 'react-native-health-connect';
import { apiRequest } from '../api/client';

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

type DemoEvidenceRecord = {
  recordId: string;
  dataOrigin: string;
  recordingMethod: number;
  startTime: string;
  endTime: string;
  count: number;
};

export async function submitChallengeActivityForTestnetReview(
  challengeId: string,
  startsOn: string,
  endsOn: string,
) {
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
  const records: DemoEvidenceRecord[] = [];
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
    for (const raw of result.records as HealthConnectStepsRecord[]) {
      const metadata = raw.metadata;
      if (![1, 2].includes(Number(metadata?.recordingMethod))) continue;
      if (!metadata?.id || !metadata.dataOrigin) continue;
      records.push({
        recordId: metadata.id,
        dataOrigin: metadata.dataOrigin,
        recordingMethod: Number(metadata.recordingMethod),
        startTime: raw.startTime,
        endTime: raw.endTime,
        count: Number(raw.count),
      });
      if (records.length > 500) throw new Error('This date range has too many source records to review safely. Try again after choosing a single step source in Health Connect.');
    }
    pageToken = result.pageToken || undefined;
  } while (pageToken);

  if (!records.length) throw new Error('No recorded step activity from an automatic or actively recorded source was found in this challenge’s dates.');
  const request = await apiRequest<{ nonce: string }>('/v1/testnet-demo/challenges/' + encodeURIComponent(challengeId) + '/activity/nonce', {
    method: 'POST',
    body: '{}',
  });
  return apiRequest<{
    id: string;
    challengeId: string;
    totalSteps: number;
    evidenceHash: string;
    status: 'pending' | 'approved' | 'rejected';
    createdAt: string;
  }>('/v1/testnet-demo/challenges/' + encodeURIComponent(challengeId) + '/activity', {
    method: 'POST',
    body: JSON.stringify({ nonce: request.nonce, timezone, records }),
  });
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
