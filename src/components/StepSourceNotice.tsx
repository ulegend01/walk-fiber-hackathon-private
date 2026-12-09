import { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { getApiToken } from '../api/client';
import { getSharing, type SharingState } from '../data/social';
import { useRefreshOn } from '../data/refresh';
import { colors } from '../theme';

/**
 * Challenge and community progress counts only steps that the signed-in account has shared. This explains, in place,
 * why that can differ from the step counter on Home: the counter is this phone's own activity; progress is per account.
 */
export function StepSourceNotice() {
  const [state, setState] = useState<SharingState | null>(null);
  const load = useCallback(async () => {
    try { setState((await getApiToken()) ? await getSharing() : null); } catch { setState(null); }
  }, []);
  useRefreshOn(load, { topics: ['account'] });
  let message: string | null = null;
  if (state?.device === 'linked-elsewhere') message = 'Challenge progress only counts steps shared by this account. This phone’s activity is connected to a different Walk account, so progress here can stay at 0 even though Home shows your steps. You can change the connection in Social.';
  else if (state && !state.enabled) message = 'Step sharing is off, so challenge progress for this account will not update. Turn it on in Social when you want your daily totals counted.';
  if (!message) return null;
  return <View accessibilityRole="alert" style={styles.box}><Text style={styles.text}>{message}</Text></View>;
}

const styles = StyleSheet.create({
  box: { backgroundColor: '#FFF5DC', borderRadius: 14, padding: 14, marginBottom: 14 },
  text: { color: colors.ink ?? '#142c23', fontSize: 14, lineHeight: 20 },
});
