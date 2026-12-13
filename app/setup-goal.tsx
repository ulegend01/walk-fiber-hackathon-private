import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { getProfile } from '../src/data/database';
import { KeyboardAwareScrollView as ScrollView } from '../src/components/keyboard';
import { GoalPicker } from '../src/components/goal-picker';
import { ActionButton } from '../src/components/ui';
import { track } from '../src/data/analytics';
import { saveDailyGoal } from '../src/data/goal';
import { getOnboarding, setOnboarding } from '../src/data/onboarding';
import { getOrCreateLocalSubjectId } from '../src/data/session';
import { colors } from '../src/theme';

/** Setup step 2 of 3: the daily step goal. */
export default function SetupGoal() {
  const [goal, setGoal] = useState<number | null>(8000); const [initial, setInitial] = useState<number | null>(null); const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  useEffect(() => { track('onboarding_started'); }, []);
  useEffect(() => { void getOrCreateLocalSubjectId().then(getProfile).then(profile => setInitial(profile?.dailyStepGoal ?? 8000)); }, []);
  async function next() {
    if (!goal) return;
    try { setBusy(true); setError(''); await saveDailyGoal(goal); const state = await getOnboarding(); await setOnboarding({ ...state, step: 'tracking' }); router.replace('/setup-tracking'); }
    catch { setError('Could not save your goal. Try again.'); } finally { setBusy(false); }
  }
  if (initial === null) return <SafeAreaView style={styles.screen} />;
  return <SafeAreaView edges={['top', 'bottom']} style={styles.screen}><ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
    <Text style={styles.logo}>walk.</Text>
    <View style={styles.dots}>{[0, 1, 2].map(i => <View key={i} style={[styles.dot, i <= 1 && styles.dotOn]} />)}</View>
    <Text style={styles.title}>Your daily goal</Text>
    <Text style={styles.sub}>How many steps a day? You can change it any time.</Text>
    <GoalPicker initial={initial} onChange={setGoal} />
    {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
    <View style={styles.cta}><ActionButton busy={busy} disabled={!goal} label="Continue" onPress={next} /></View>
  </ScrollView></SafeAreaView>;
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.background, flex: 1 }, content: { padding: 24, paddingBottom: 32 },
  logo: { color: colors.forest, fontSize: 30, fontWeight: '900', letterSpacing: -2 },
  dots: { flexDirection: 'row', gap: 6, marginBottom: 24, marginTop: 14 }, dot: { backgroundColor: '#D5DCCB', borderRadius: 4, height: 6, width: 28 }, dotOn: { backgroundColor: colors.forest },
  title: { color: colors.ink, fontSize: 32, fontWeight: '900', letterSpacing: -1 }, sub: { color: colors.muted, fontSize: 16, lineHeight: 22, marginBottom: 22, marginTop: 6 },
  error: { color: '#9B2C2C', fontSize: 14, marginTop: 12 }, cta: { marginTop: 24 },
});
