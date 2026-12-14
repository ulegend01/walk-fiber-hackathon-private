import { router } from 'expo-router';
import { Footprints } from 'lucide-react-native';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ActionButton } from '../src/components/ui';
import { track } from '../src/data/analytics';
import { getOnboarding, setOnboarding } from '../src/data/onboarding';
import { requestAccess, useActivity } from '../src/data/useActivity';
import { colors } from '../src/theme';

/** Setup step 3 of 3: connect step tracking, then Home. Skipping is fine: the app works and asks again later. */
export default function SetupTracking() {
  const activity = useActivity(); const [busy, setBusy] = useState(false);
  const finish = useCallback(async () => {
    const state = await getOnboarding(); await setOnboarding({ step: 'done' });
    if (state.step !== 'done') track('onboarding_completed', { status: activity.access === 'granted' ? 'connected' : 'skipped' });
    router.replace((state.returnTo ?? '/(tabs)') as never);
  }, [activity.access]);
  useEffect(() => { if (activity.access === 'granted') void finish(); }, [activity.access, finish]);
  async function connect() { setBusy(true); try { await requestAccess(); } finally { setBusy(false); } }
  return <SafeAreaView edges={['top', 'bottom']} style={styles.screen}><View style={styles.content}>
    <Text style={styles.logo}>walk.</Text>
    <View style={styles.dots}>{[0, 1, 2].map(i => <View key={i} style={[styles.dot, styles.dotOn]} />)}</View>
    <View style={styles.icon}><Footprints color={colors.forest} size={34} /></View>
    <Text style={styles.title}>Count your steps</Text>
    <Text style={styles.sub}>Walk reads step totals from Health Connect. They stay on your phone unless you share them.</Text>
    {activity.permissionError ? <Text accessibilityRole="alert" style={styles.error}>{activity.permissionError}</Text> : null}
    <View style={styles.cta}>
      <ActionButton busy={busy || activity.requesting} label="Connect Health Connect" onPress={connect} />
      <Pressable accessibilityRole="button" onPress={() => void finish()} style={styles.skip}><Text style={styles.skipText}>Not now</Text></Pressable>
    </View>
  </View></SafeAreaView>;
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.background, flex: 1 }, content: { flex: 1, padding: 24 },
  logo: { color: colors.forest, fontSize: 30, fontWeight: '900', letterSpacing: -2 },
  dots: { flexDirection: 'row', gap: 6, marginBottom: 40, marginTop: 14 }, dot: { backgroundColor: '#D5DCCB', borderRadius: 4, height: 6, width: 28 }, dotOn: { backgroundColor: colors.forest },
  icon: { alignItems: 'center', backgroundColor: colors.lime, borderRadius: 36, height: 72, justifyContent: 'center', marginBottom: 22, width: 72 },
  title: { color: colors.ink, fontSize: 32, fontWeight: '900', letterSpacing: -1 }, sub: { color: colors.muted, fontSize: 16, lineHeight: 23, marginTop: 8 },
  error: { color: '#9B2C2C', fontSize: 14, marginTop: 14 }, cta: { gap: 6, marginTop: 'auto' },
  skip: { alignItems: 'center', minHeight: 48, justifyContent: 'center' }, skipText: { color: colors.forest, fontSize: 15, fontWeight: '800' },
});
