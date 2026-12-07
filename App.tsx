import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import Svg, { Circle } from 'react-native-svg';
import { aggregateRecord, getGrantedPermissions, initialize, requestPermission } from 'react-native-health-connect';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ActionButton, SectionTitle, StatusPill } from './src/components/ui';
import { getProfile, getVerifiedActivity, upsertVerifiedActivity } from './src/data/database';
import { getOrCreateLocalSubjectId } from './src/data/session';
import { colors } from './src/theme';

type DailyActivity = { date: string; label: string; steps: number; isToday: boolean };
const WINDOW = 7;

function localKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}
function dayRanges(now: Date) {
  return Array.from({ length: WINDOW }, (_, offset) => {
    const start = new Date(now); start.setHours(0, 0, 0, 0); start.setDate(start.getDate() - offset);
    const end = new Date(start); end.setDate(end.getDate() + 1);
    return { date: localKey(start), start, end: offset === 0 ? now : end, isToday: offset === 0, label: start.toLocaleDateString(undefined, { weekday: 'short' }) };
  });
}

export default function App() {
  const [history, setHistory] = useState<DailyActivity[]>([]);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [message, setMessage] = useState('');
  const [lastSync, setLastSync] = useState<number | null>(null);
  const [dailyGoal, setDailyGoal] = useState(8000);
  const [name, setName] = useState('');
  const profileId = useRef<string | null>(null);
  const inFlight = useRef(false);
  const lastAutoSync = useRef(0);

  const restoreLocal = useCallback(async () => {
    const subjectId = await getOrCreateLocalSubjectId();
    const profile = await getProfile(subjectId);
    if (!profile) return;
    profileId.current = profile.id;
    setName(profile.displayName);
    setDailyGoal(profile.dailyStepGoal);
    const ranges = dayRanges(new Date());
    const saved = await getVerifiedActivity(profile.id, ranges.at(-1)!.date, ranges[0].date);
    if (saved.length) setHistory(ranges.map(range => ({ date: range.date, label: range.label, isToday: range.isToday, steps: saved.find(row => row.local_date === range.date)?.steps ?? 0 })));
  }, []);

  const sync = useCallback(async (requestAccess = false, automatic = false) => {
    if (inFlight.current) return;
    if (automatic && Date.now() - lastAutoSync.current < 60_000) return;
    inFlight.current = true;
    if (automatic) lastAutoSync.current = Date.now();
    setLoading(!automatic);
    setRefreshing(true);
    try {
      if (!(await initialize())) throw new Error('Activity reading is unavailable on this device.');
      let permissions = await getGrantedPermissions();
      const allowed = () => permissions.some(permission => permission.recordType === 'Steps' && permission.accessType === 'read');
      if (!allowed() && requestAccess) {
        await requestPermission([{ accessType: 'read', recordType: 'Steps' }]);
        permissions = await getGrantedPermissions();
      }
      if (!allowed()) {
        if (!automatic) setMessage('Allow step access to see your activity here. Your activity stays on this phone.');
        return;
      }
      const ranges = dayRanges(new Date());
      const rows = await Promise.all(ranges.map(async range => {
        const result = await aggregateRecord({ recordType: 'Steps', timeRangeFilter: { operator: 'between', startTime: range.start.toISOString(), endTime: range.end.toISOString() } });
        return { date: range.date, label: range.label, isToday: range.isToday, steps: result.COUNT_TOTAL ?? 0 };
      }));
      setHistory(rows);
      if (profileId.current) await upsertVerifiedActivity(profileId.current, rows.map(row => ({ localDate: row.date, steps: row.steps })));
      setLastSync(Date.now());
      setMessage('');
    } catch (error) {
      const detail = error instanceof Error ? error.message : '';
      setMessage(detail.includes('permission') ? 'Step access is off. You can reconnect it in Settings.' : 'Could not refresh activity. Check Health Connect and try again.');
    } finally {
      inFlight.current = false;
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { void restoreLocal().then(() => sync(false, true)); }, [restoreLocal, sync]);
  useFocusEffect(useCallback(() => { void restoreLocal().then(() => sync(false, true)); }, [restoreLocal, sync]));
  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => { if (state === 'active') void sync(false, true); });
    return () => subscription.remove();
  }, [sync]);

  const today = history[0]?.steps;
  const completedPercent = today === undefined ? 0 : Math.round(today / dailyGoal * 100);
  const weeklyTotal = useMemo(() => history.reduce((sum, row) => sum + row.steps, 0), [history]);
  const average = history.length ? Math.round(weeklyTotal / WINDOW) : null;
  const personalBest = history.length ? Math.max(...history.map(row => row.steps)) : 0;
  const reached = history.filter(row => row.steps >= dailyGoal).length;
  const chartMax = Math.max(dailyGoal, personalBest, 1);

  return <SafeAreaView edges={['top']} style={styles.screen}>
    <ScrollView contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => sync(false)} tintColor={colors.forest} colors={[colors.forest]} />}>
      <View style={styles.brandRow}><Text style={styles.logo}>walk.</Text><StatusPill label={lastSync ? 'UP TO DATE' : 'YOUR ACTIVITY'} tone={lastSync ? 'success' : 'neutral'} /></View>
      <Text style={styles.greeting}>{greeting()}{name ? `, ${name.split(' ')[0]}` : ''}</Text>
      <Text style={styles.heading}>A little further, every day.</Text>

      <View style={styles.todayPanel}>
        <View style={styles.todayText}><Text style={styles.kicker}>TODAY</Text><Text style={styles.steps}>{today === undefined ? '—' : today.toLocaleString()}</Text><Text style={styles.goalText}>{today === undefined ? 'steps from your phone' : `of ${dailyGoal.toLocaleString()} steps`}</Text></View>
        <ProgressRing progress={today === undefined ? 0 : today / dailyGoal} label={today === undefined ? '—' : `${completedPercent}%`} />
        {today !== undefined && today > dailyGoal ? <Text style={styles.overGoal}>You’re { (today - dailyGoal).toLocaleString() } steps past your goal</Text> : null}
      </View>

      <View style={styles.quickStats}>
        <View><Text style={styles.statNumber}>{average === null ? '—' : average.toLocaleString()}</Text><Text style={styles.statLabel}>7 day average</Text></View>
        <View style={styles.statDivider} />
        <View><Text style={styles.statNumber}>{history.length ? personalBest.toLocaleString() : '—'}</Text><Text style={styles.statLabel}>best this week</Text></View>
        <View style={styles.statDivider} />
        <View><Text style={styles.statNumber}>{history.length ? `${reached}/7` : '—'}</Text><Text style={styles.statLabel}>goals reached</Text></View>
      </View>

      <SectionTitle aside={<Text style={styles.weekTotal}>{weeklyTotal ? `${weeklyTotal.toLocaleString()} steps` : ''}</Text>}>Your week</SectionTitle>
      {history.length === 0 ? <View style={styles.emptyChart}><Text style={styles.emptyTitle}>Your week starts here</Text><Text style={styles.emptyCopy}>Connect Health Connect to see your real daily steps. Nothing is guessed or filled in.</Text></View> : <View style={styles.chart}>
        <View style={styles.barRow}>{[...history].reverse().map(day => {
          const height = Math.max(day.steps ? 5 : 3, Math.round(day.steps / chartMax * 86));
          return <View key={day.date} style={styles.barItem}><View style={styles.barArea}><View accessible accessibilityRole="image" accessibilityLabel={`${day.label}: ${day.steps.toLocaleString()} steps`} style={[styles.bar, { height, backgroundColor: day.isToday ? colors.forest : day.steps >= dailyGoal ? colors.moss : '#B8C8B4' }]} /></View><Text style={[styles.barLabel, day.isToday && styles.todayLabel]}>{day.label}</Text></View>;
        })}</View>
        <View style={styles.chartLegend}><View style={styles.legendLine}/><Text style={styles.legendText}>{dailyGoal.toLocaleString()} step goal</Text><Text style={styles.chartDays}>{reached} goal{reached === 1 ? '' : 's'} reached</Text></View>
      </View>}

      <View style={styles.syncRow}><View style={styles.syncCopy}><Text style={styles.syncTitle}>{lastSync ? `Last updated ${new Date(lastSync).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : 'Connect your step activity'}</Text><Text style={styles.syncSubtitle}>{message || 'Your Health Connect activity stays on this device.'}</Text></View><ActionButton busy={loading} label={lastSync ? 'Refresh' : 'Connect'} onPress={() => sync(true)} tone="light" /></View>
    </ScrollView>
  </SafeAreaView>;
}

function ProgressRing({ progress, label }: { progress: number; label: string }) {
  const radius = 37; const circumference = 2 * Math.PI * radius; const visible = Math.min(progress, 1);
  return <View style={styles.ring}><Svg height="92" width="92" viewBox="0 0 92 92"><Circle cx="46" cy="46" fill="none" r={radius} stroke="#3C6252" strokeWidth="8"/><Circle cx="46" cy="46" fill="none" r={radius} rotation="-90" origin="46,46" stroke={colors.lime} strokeDasharray={`${circumference} ${circumference}`} strokeDashoffset={circumference * (1 - visible)} strokeLinecap="round" strokeWidth="8"/></Svg><Text style={styles.ringText}>{label}</Text></View>;
}
function greeting() { const hour = new Date().getHours(); return hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'; }

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background }, content: { paddingHorizontal: 22, paddingTop: 12, paddingBottom: 34 },
  brandRow: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginBottom: 22 }, logo: { color: colors.forest, fontSize: 28, fontWeight: '900', letterSpacing: -2 }, greeting: { color: colors.moss, fontSize: 12, fontWeight: '800' }, heading: { color: colors.ink, fontSize: 25, fontWeight: '900', letterSpacing: -0.7, marginTop: 4, marginBottom: 18 },
  todayPanel: { backgroundColor: colors.forest, borderRadius: 22, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 144, padding: 20, flexWrap: 'wrap' }, todayText: { flex: 1 }, kicker: { color: colors.lime, fontSize: 10, fontWeight: '900', letterSpacing: 1.5 }, steps: { color: '#FFFFFF', fontSize: 42, fontWeight: '900', letterSpacing: -2, marginTop: 5 }, goalText: { color: '#D4E0D9', fontSize: 13, marginTop: 1 }, ring: { alignItems: 'center', height: 92, justifyContent: 'center', width: 92 }, ringText: { color: '#FFFFFF', fontSize: 13, fontWeight: '900', position: 'absolute' }, overGoal: { color: colors.lime, fontSize: 12, fontWeight: '800', marginTop: 9, width: '100%' },
  quickStats: { alignItems: 'center', backgroundColor: '#FFFEFA', borderColor: colors.border, borderRadius: 17, borderWidth: 1, flexDirection: 'row', justifyContent: 'space-around', marginTop: 12, paddingVertical: 15 }, statNumber: { color: colors.ink, fontSize: 16, fontWeight: '900', textAlign: 'center' }, statLabel: { color: colors.muted, fontSize: 10, marginTop: 3, textAlign: 'center' }, statDivider: { backgroundColor: colors.border, height: 32, width: 1 },
  weekTotal: { color: colors.muted, fontSize: 11, fontWeight: '700' }, chart: { backgroundColor: '#FFFEFA', borderColor: colors.border, borderRadius: 17, borderWidth: 1, padding: 16 }, barRow: { flexDirection: 'row', gap: 8, justifyContent: 'space-between' }, barItem: { alignItems: 'center', flex: 1 }, barArea: { alignItems: 'center', height: 96, justifyContent: 'flex-end', width: '100%' }, bar: { borderRadius: 7, minWidth: 16, width: '65%' }, barLabel: { color: colors.muted, fontSize: 10, fontWeight: '700', marginTop: 9 }, todayLabel: { color: colors.forest, fontWeight: '900' }, chartLegend: { alignItems: 'center', flexDirection: 'row', marginTop: 14 }, legendLine: { backgroundColor: colors.sand, height: 1, marginRight: 7, width: 22 }, legendText: { color: colors.muted, fontSize: 10 }, chartDays: { color: colors.forest, fontSize: 10, fontWeight: '800', marginLeft: 'auto' }, emptyChart: { backgroundColor: '#FFFEFA', borderColor: colors.border, borderRadius: 17, borderWidth: 1, padding: 19 }, emptyTitle: { color: colors.ink, fontSize: 16, fontWeight: '900' }, emptyCopy: { color: colors.muted, fontSize: 13, lineHeight: 20, marginTop: 6 },
  syncRow: { alignItems: 'center', flexDirection: 'row', gap: 8, marginTop: 20 }, syncCopy: { flex: 1 }, syncTitle: { color: colors.ink, fontSize: 13, fontWeight: '800' }, syncSubtitle: { color: colors.muted, fontSize: 11, lineHeight: 16, marginTop: 3 },
});
