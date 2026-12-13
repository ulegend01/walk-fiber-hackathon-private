import { StyleSheet, Text, View } from 'react-native';

import { useActivity, type ActivityState } from '../data/useActivity';
import { colors } from '../theme';
import { ActionButton, StatePanel } from './ui';

export type HealthStatus = 'requesting' | 'connected' | 'no-activity' | 'permission-required' | 'access-revoked' | 'unavailable' | 'sync-failed' | 'checking';

/** One honest status for Health Connect, from the real granted-permission result, not a cached flag. */
export function healthStatus(activity: Pick<ActivityState, 'access' | 'error' | 'totals' | 'today' | 'requestDenied' | 'requesting'>): HealthStatus {
  if (activity.requesting) return 'requesting';
  if (activity.access === 'unknown') return 'checking';
  if (activity.access === 'unavailable') return 'unavailable';
  if (activity.access === 'denied') return activity.totals.length > 0 && !activity.requestDenied ? 'access-revoked' : 'permission-required';
  if (activity.error) return 'sync-failed';
  return activity.totals.some(row => row.localDate === activity.today) ? 'connected' : 'no-activity';
}

const COPY: Record<HealthStatus, { title: string; body: string }> = {
  requesting: { title: 'Waiting for Android…', body: 'Tap Allow' },
  checking: { title: 'Checking…', body: '' },
  connected: { title: 'Connected', body: '' },
  'no-activity': { title: 'No steps yet today', body: '' },
  'permission-required': { title: 'Allow step access', body: 'Walk reads step totals only. They stay on your phone unless you share them.' },
  'access-revoked': { title: 'Step access is off', body: 'New steps can’t be read. Your history is kept.' },
  unavailable: { title: 'Health Connect needed', body: 'Install it from the Play Store, then pull down to refresh.' },
  'sync-failed': { title: 'Couldn’t refresh', body: 'Your history is safe.' },
};

export function HealthAccessPanel({ activity, compact = false }: { activity: ActivityState; compact?: boolean }) {
  const status = healthStatus(activity);
  if (compact && (status === 'connected' || status === 'checking' || status === 'no-activity')) return null;
  const { title, body } = COPY[status];
  const needsAccess = status === 'permission-required' || status === 'access-revoked';
  // After a request that was refused, Android may not show its dialog again; point to Health Connect's own settings instead of re-asking.
  const action = needsAccess ? <View style={styles.actions}>
    {activity.requestDenied
      ? <ActionButton label="Open Health Connect settings" onPress={() => activity.openSettings()} />
      : <ActionButton busy={activity.requesting} label="Allow step access" onPress={() => activity.refresh(true)} />}
    {activity.requestDenied ? <ActionButton label="Check again" tone="light" onPress={() => activity.refresh(false)} /> : null}
  </View>
    : status === 'sync-failed' ? <ActionButton label="Try again" onPress={() => activity.refresh(false)} />
    : status === 'unavailable' ? <ActionButton label="Check again" tone="light" onPress={() => activity.refresh(false)} />
    : undefined;
  return <View>
    <StatePanel title={title} body={activity.permissionError || (activity.requestDenied && needsAccess ? 'Still off. In Health Connect: App permissions → Walk → Steps.' : body)} action={action} />
    {!compact && activity.lastSync ? <Text style={styles.updated}>Last updated {new Date(activity.lastSync).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</Text> : null}
  </View>;
}

const styles = StyleSheet.create({ actions: { gap: 10 }, updated: { color: colors.muted, fontSize: 12, marginTop: 8 } });

/** Drop-in notice for any screen that depends on step access: shows nothing when access works, otherwise the same panel and recovery action everywhere. */
export function ActivityAccessNotice() {
  const activity = useActivity();
  return <HealthAccessPanel activity={activity} compact />;
}
