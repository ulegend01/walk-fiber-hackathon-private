import { router } from 'expo-router';
import { ArrowLeft } from 'lucide-react-native';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ActionButton, StatePanel, StatusPill } from '../src/components/ui';
import { getProfile, listTestAttempts, startTestAttempt, updateTestAttempt, type TestAttempt } from '../src/data/database';
import { getOrCreateLocalSubjectId } from '../src/data/session';
import { TEST_CHALLENGES, testAttemptStatus } from '../src/domain';
import { stepAccess, stepsBetween } from '../src/health/activity';
import { colors } from '../src/theme';

const fmtRemaining = (ms: number) => { const total = Math.ceil(ms / 1000); const m = Math.floor(total / 60); return `${m}:${String(total % 60).padStart(2, '0')}`; };

export default function TestChallenges() {
  const [userId, setUserId] = useState<string | null>(null);
  const [attempts, setAttempts] = useState<TestAttempt[]>([]);
  const [now, setNow] = useState(() => Date.now());
  const [message, setMessage] = useState('');
  const busy = useRef(false);

  const reload = useCallback(async (id: string) => {
    if (busy.current) return; busy.current = true;
    try {
      const nowMs = Date.now();
      for (const attempt of await listTestAttempts(id)) {
        if (attempt.state !== 'active') continue;
        const template = TEST_CHALLENGES.find(item => item.id === attempt.templateId); if (!template) continue;
        const endMs = attempt.startedAt + template.minutes * 60_000;
        // Only steps recorded after the challenge was started, up to its deadline, are counted.
        const steps = await stepsBetween(attempt.startedAt, Math.min(nowMs, endMs));
        if (steps === null) continue;
        await updateTestAttempt(attempt.id, steps, testAttemptStatus(template, attempt.startedAt, steps, nowMs).state);
      }
      setAttempts(await listTestAttempts(id)); setNow(Date.now());
    } finally { busy.current = false; }
  }, []);

  useEffect(() => {
    let live = true; let timer: ReturnType<typeof setInterval> | undefined;
    void (async () => {
      const profile = await getProfile(await getOrCreateLocalSubjectId());
      if (!live || !profile) return;
      setUserId(profile.id); await reload(profile.id);
      timer = setInterval(() => void reload(profile.id), 10_000);
    })();
    return () => { live = false; if (timer) clearInterval(timer); };
  }, [reload]);

  async function start(templateId: string) {
    if (!userId) return;
    setMessage('');
    if ((await stepAccess(true)) !== 'granted') { setMessage('Allow step access in Health Connect to take part.'); return; }
    if (attempts.some(item => item.templateId === templateId && item.state === 'active')) { setMessage('That test challenge is already running.'); return; }
    await startTestAttempt(userId, templateId); await reload(userId);
  }

  return <SafeAreaView edges={['top']} style={styles.screen}>
    <ScrollView contentContainerStyle={styles.content}>
      <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => router.back()} style={styles.back}><ArrowLeft color={colors.forest} size={20} /></Pressable>
      <StatusPill label="TEST CHALLENGES · DEVELOPMENT ONLY" tone="warning" />
      <Text style={styles.title}>Quick test challenges</Text>
      <Text style={styles.intro}>Short, low-step challenges for trying the full lifecycle. Only steps recorded after you tap Start count. They are kept apart from your goals, records, streaks, achievements and rewards, and you can repeat them with new steps.</Text>
      {message ? <Text accessibilityRole="alert" style={styles.error}>{message}</Text> : null}

      {TEST_CHALLENGES.map(template => {
        const running = attempts.find(item => item.templateId === template.id && item.state === 'active');
        const status = running ? testAttemptStatus(template, running.startedAt, running.steps, now) : null;
        return <View key={template.id} style={styles.card}>
          <Text style={styles.cardTitle}>{template.title}</Text>
          <Text style={styles.body}>{template.description}</Text>
          {running && status ? <>
            <View style={styles.track}><View style={[styles.fill, { width: `${Math.round(status.fraction * 100)}%` }]} /></View>
            <Text style={styles.body}>{running.steps} of {template.target} steps · {fmtRemaining(status.remainingMs)} left</Text>
          </> : <View style={{ marginTop: 12 }}><ActionButton label="Start" onPress={() => start(template.id)} /></View>}
        </View>;
      })}

      <Text style={styles.section}>Attempts</Text>
      {attempts.filter(item => item.state !== 'active').length === 0 ? <StatePanel title="No finished attempts" body="Completed and expired attempts appear here." /> : attempts.filter(item => item.state !== 'active').map(item => {
        const template = TEST_CHALLENGES.find(entry => entry.id === item.templateId);
        return <View key={item.id} style={styles.row}><View style={{ flex: 1 }}><Text style={styles.rowTitle}>{template?.title ?? item.templateId}</Text><Text style={styles.body}>{new Date(item.startedAt).toLocaleString()} · {item.steps} steps</Text></View><StatusPill label={item.state === 'completed' ? 'COMPLETED' : 'EXPIRED'} tone={item.state === 'completed' ? 'success' : 'neutral'} /></View>;
      })}
    </ScrollView>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.background, flex: 1 }, content: { padding: 20, paddingBottom: 40 }, back: { height: 44, justifyContent: 'center', width: 44 },
  title: { color: colors.ink, fontSize: 26, fontWeight: '900', letterSpacing: -0.8, marginTop: 10 }, intro: { color: colors.muted, fontSize: 13, lineHeight: 19, marginTop: 8 },
  error: { color: colors.danger, fontSize: 12, marginTop: 10 },
  card: { backgroundColor: '#FFFEFA', borderColor: colors.border, borderRadius: 16, borderWidth: 1, marginTop: 12, padding: 16 }, cardTitle: { color: colors.ink, fontSize: 17, fontWeight: '900' }, body: { color: colors.muted, fontSize: 12, lineHeight: 18, marginTop: 4 },
  track: { backgroundColor: '#E3E8DD', borderRadius: 4, height: 7, marginTop: 12, overflow: 'hidden' }, fill: { backgroundColor: colors.moss, height: '100%' },
  section: { color: colors.ink, fontSize: 18, fontWeight: '900', marginBottom: 10, marginTop: 26 }, row: { alignItems: 'center', borderBottomColor: colors.border, borderBottomWidth: 1, flexDirection: 'row', gap: 8, paddingVertical: 12 }, rowTitle: { color: colors.ink, fontSize: 14, fontWeight: '800' },
});
