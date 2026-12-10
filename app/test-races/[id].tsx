import { ActivityAccessNotice } from '../../src/components/healthAccess';
import { router, useLocalSearchParams } from 'expo-router';
import { ArrowLeft } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { apiRequest } from '../../src/api/client';
import { formatSteps } from '../../src/components/charts';
import { ActionButton, StatePanel, StatusPill } from '../../src/components/ui';
import { getInstallId } from '../../src/data/install';
import { stepAccess, stepsBetween } from '../../src/health/activity';
import { colors } from '../../src/theme';

type Race = {
  id: string; kind: 'race' | 'team'; title: string; label: string; targetSteps: number; durationMinutes: number; endsAt: string;
  state: 'active' | 'completed' | 'expired'; joined: boolean; createdByYou?: boolean; teamSteps?: number; rules: string;
  participants: { userId: string; displayName: string; handle: string; steps: number; finishedAt: string | null; joinedAt: string; isYou: boolean; rank: number }[];
  winner: { displayName: string } | null;
};

export default function TestRace() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [race, setRace] = useState<Race | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const raceRef = useRef<Race | null>(null);

  useEffect(() => {
    let live = true;
    const tick = async () => {
      try {
        let current = await apiRequest<Race>(`/v1/test-races/${id}`);
        const mine = current.participants.find(p => p.isYou);
        // While taking part, report the steps this phone recorded since joining (Health Connect aggregate).
        if (mine && current.state === 'active' && (await stepAccess(false)) === 'granted') {
          const steps = await stepsBetween(Date.parse(mine.joinedAt), Math.min(Date.now(), Date.parse(current.endsAt)));
          if (steps !== null && steps !== mine.steps && !mine.finishedAt) current = await apiRequest<Race>(`/v1/test-races/${id}/progress`, { method: 'PUT', body: JSON.stringify({ steps: Math.min(steps, 20000) }) });
        }
        if (live) { raceRef.current = current; setRace(current); setNow(Date.now()); setError(''); }
      } catch (caught) { if (live) setError(caught instanceof Error ? caught.message : 'Could not load this test challenge.'); }
    };
    void tick();
    const timer = setInterval(() => void tick(), 10_000);
    return () => { live = false; clearInterval(timer); };
  }, [id]);

  async function join() {
    setBusy(true); setError('');
    try {
      if ((await stepAccess(true)) !== 'granted') { setError('Allow step access in Health Connect to take part.'); return; }
      setRace(await apiRequest<Race>(`/v1/test-races/${id}/join`, { method: 'POST', body: JSON.stringify({ deviceId: await getInstallId() }) }));
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'Could not join.'); }
    finally { setBusy(false); }
  }

  const remaining = race ? Math.max(0, Date.parse(race.endsAt) - now) : 0;
  const mins = Math.floor(remaining / 60000); const secs = Math.floor((remaining % 60000) / 1000);
  const total = race?.kind === 'team' ? race.teamSteps ?? 0 : Math.max(0, ...(race?.participants.map(p => p.steps) ?? [0]));

  return <SafeAreaView edges={['top']} style={styles.screen}>
    <ScrollView contentContainerStyle={styles.content}>
      <ActivityAccessNotice />
      <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => router.back()} style={styles.back}><ArrowLeft color={colors.forest} size={20} /></Pressable>
      {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
      {!race && !error ? <StatePanel title="Loading" body="Fetching this test challenge…" /> : null}
      {race ? <>
        <StatusPill label="TEST CHALLENGE · DEVELOPMENT ONLY" tone="warning" />
        <Text style={styles.title}>{race.title}</Text>
        <Text style={styles.sub}>{race.kind === 'team' ? `Team goal: ${formatSteps(race.targetSteps)} combined steps` : `First to ${formatSteps(race.targetSteps)} steps`} · {race.durationMinutes} min</Text>
        <View style={styles.hero}>
          <Text style={styles.heroNumber}>{formatSteps(total)}<Text style={styles.heroOf}> / {formatSteps(race.targetSteps)}</Text></Text>
          <View style={styles.track}><View style={[styles.fill, { width: `${Math.min(100, Math.round((total / race.targetSteps) * 100))}%` }]} /></View>
          <Text style={styles.heroNote}>{race.state === 'completed' ? (race.kind === 'team' ? 'Team goal reached' : `Finished · winner ${race.winner?.displayName ?? '—'}`) : race.state === 'expired' ? 'Time is up' : `${mins}:${String(secs).padStart(2, '0')} left`}</Text>
        </View>
        {!race.joined && race.state === 'active' ? <View style={{ marginTop: 12 }}><ActionButton label="Join this test challenge" busy={busy} onPress={join} /></View> : null}
        {race.createdByYou && race.state === 'active' ? <View style={{ marginTop: 10 }}><ActionButton label="End this test challenge now" tone="light" busy={busy} onPress={async () => { setBusy(true); try { setRace(await apiRequest<Race>(`/v1/test-races/${id}/end`, { method: 'POST', body: '{}' })); } catch (caught) { setError(caught instanceof Error ? caught.message : 'Could not end it.'); } finally { setBusy(false); } }} /></View> : null}
        <Text style={styles.section}>{race.kind === 'team' ? 'Contributions' : 'Standings'}</Text>
        {race.participants.length === 0 ? <StatePanel title="Nobody has joined yet" body="Be the first. Only steps you record after joining count." /> : race.participants.map(p => <View key={p.userId} style={[styles.row, p.isYou && styles.rowYou]}>
          <Text style={styles.rank}>{p.rank}</Text><View style={{ flex: 1 }}><Text style={styles.name}>{p.displayName}{p.isYou ? ' (you)' : ''}</Text><Text style={styles.sub}>@{p.handle}{p.finishedAt ? ' · finished' : ''}</Text></View><Text style={styles.steps}>{formatSteps(p.steps)}</Text>
        </View>)}
        <Text style={styles.rules}>{race.rules}</Text>
      </> : null}
    </ScrollView>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.background, flex: 1 }, content: { padding: 20, paddingBottom: 40 }, back: { height: 44, justifyContent: 'center', width: 44 }, error: { color: colors.danger, fontSize: 13, marginVertical: 8 },
  title: { color: colors.ink, fontSize: 26, fontWeight: '900', letterSpacing: -0.8, marginTop: 10 }, sub: { color: colors.muted, fontSize: 12, marginTop: 3 },
  hero: { backgroundColor: colors.forest, borderRadius: 18, marginTop: 14, padding: 18 }, heroNumber: { color: '#FFFFFF', fontSize: 38, fontWeight: '900', letterSpacing: -1.5 }, heroOf: { color: colors.lime, fontSize: 16, fontWeight: '800' },
  track: { backgroundColor: '#3C6252', borderRadius: 4, height: 7, marginTop: 12, overflow: 'hidden' }, fill: { backgroundColor: colors.lime, height: '100%' }, heroNote: { color: '#D8E4DB', fontSize: 13, fontWeight: '700', marginTop: 10 },
  section: { color: colors.ink, fontSize: 18, fontWeight: '900', marginBottom: 6, marginTop: 24 },
  row: { alignItems: 'center', borderBottomColor: colors.border, borderBottomWidth: 1, flexDirection: 'row', gap: 10, minHeight: 56, paddingHorizontal: 6 }, rowYou: { backgroundColor: '#EEF3DD', borderRadius: 12 },
  rank: { color: colors.forest, fontSize: 16, fontWeight: '900', textAlign: 'center', width: 24 }, name: { color: colors.ink, fontSize: 14, fontWeight: '800' }, steps: { color: colors.ink, fontSize: 15, fontWeight: '900' },
  rules: { color: colors.muted, fontSize: 11, lineHeight: 16, marginTop: 20 },
});
