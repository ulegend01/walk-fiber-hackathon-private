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
  requesting: { title: 'Waiting for Android…', body: 'Choose Allow in the Android permission window.' },
  checking: { title: 'Checking step access…', body: 'One moment.' },
  connected: { title: 'Connected', body: 'Walk is reading your steps from Health Connect. Distance and calories are estimated from steps.' },
  'no-activity': { title: 'Connected, no steps recorded yet today', body: 'Health Connect has no step records for today yet. Days without records show as "no data", not zero.' },
  'permission-required': { title: 'Allow step access', body: 'Walk needs to read your steps from Health Connect to show your day, goals and streaks. It reads step totals only, and your steps stay on this phone unless you choose to share them.' },
  'access-revoked': { title: 'Step access was turned off', body: 'Walk can no longer read new steps, so recent days are unknown, not zero. Your saved history is kept. Turn step access back on to continue.' },
  unavailable: { title: 'Health Connect is not available', body: 'This phone needs Health Connect to read steps. On Android 13 and older install "Health Connect" from the Play Store, then come back and pull down to refresh.' },
  'sync-failed': { title: 'Could not refresh', body: 'Walk could not read Health Connect just now. Your saved history is untouched. Try again in a moment.' },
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
    <StatePanel title={title} body={activity.permissionError || (activity.requestDenied && needsAccess ? 'Step access is still off. Open Health Connect, choose App permissions, then Walk, and allow Steps. Then return here.' : body)} action={action} />
    {!compact && activity.lastSync ? <Text style={styles.updated}>Last updated {new Date(activity.lastSync).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</Text> : null}
  </View>;
}

const styles = StyleSheet.create({ actions: { gap: 10 }, updated: { color: colors.muted, fontSize: 12, marginTop: 8 } });

/** Drop-in notice for any screen that depends on step access: shows nothing when access works, otherwise the same panel and recovery action everywhere. */
export function ActivityAccessNotice() {
  const activity = useActivity();
  return <HealthAccessPanel activity={activity} compact />;
}
