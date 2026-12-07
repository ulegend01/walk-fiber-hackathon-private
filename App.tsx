import React, { useEffect, useMemo, useState } from 'react';
import { LinearGradient } from 'expo-linear-gradient';
import { CalendarDays, Flame, RefreshCw, ShieldCheck } from 'lucide-react-native';
import {
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import {
  aggregateRecord,
  getGrantedPermissions,
  initialize,
  requestPermission,
} from 'react-native-health-connect';

import { getProfile, upsertVerifiedActivity } from './src/data/database';
import { getOrCreateLocalSubjectId } from './src/data/session';
import { ActionButton, SectionTitle, StatusPill } from './src/components/ui';
import { colors } from './src/theme';

type DailyActivity = {
  date: string;
  isToday: boolean;
  label: string;
  steps: number;
};

const HISTORY_DAYS = 7;

function startOfLocalDay(date: Date) {
  const start = new Date(date);
  start.setHours(0, 0, 0, 0);
  return start;
}

function localDateKey(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function buildDayRanges(now: Date) {
  return Array.from({ length: HISTORY_DAYS }, (_, offset) => {
    const start = startOfLocalDay(now);
    start.setDate(start.getDate() - offset);
    const end = new Date(start);
    end.setDate(end.getDate() + 1);

    return {
      date: localDateKey(start),
      end: offset === 0 ? now : end,
      isToday: offset === 0,
      label: start.toLocaleDateString('en-GB', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
      }),
      start,
    };
  });
}

function calculateStreak(activity: DailyActivity[], dailyGoal: number) {
  if (activity.length === 0) return 0;

  const firstCompletedDay = activity[0].steps >= dailyGoal ? 0 : 1;
  let streak = 0;

  for (let index = firstCompletedDay; index < activity.length; index++) {
    if (activity[index].steps < dailyGoal) break;
    streak += 1;
  }

  return streak;
}

export default function App() {
  const [history, setHistory] = useState<DailyActivity[]>([]);
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState('Health Connect not connected');
  const [lastSync, setLastSync] = useState('');
  const [dailyGoal, setDailyGoal] = useState(8000);
  const [profileId, setProfileId] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    void getOrCreateLocalSubjectId()
      .then(getProfile)
      .then(profile => {
        if (!mounted || !profile) return;
        setDailyGoal(profile.dailyStepGoal);
        setProfileId(profile.id);
      });
    return () => { mounted = false; };
  }, []);

  const todaySteps = history[0]?.steps ?? null;
  const progress = Math.min((todaySteps ?? 0) / dailyGoal, 1);
  const weeklyTotal = useMemo(
    () => history.reduce((total, day) => total + day.steps, 0),
    [history]
  );
  const goalDays = useMemo(
    () => history.filter(day => day.steps >= dailyGoal).length,
    [dailyGoal, history]
  );
  const streak = useMemo(
    () => calculateStreak(history, dailyGoal),
    [dailyGoal, history]
  );

  async function connectAndRead() {
    setLoading(true);

    try {
      if (!(await initialize())) {
        throw new Error('Health Connect is unavailable on this device.');
      }

      let permissions = await getGrantedPermissions();
      const hasStepPermission = () =>
        permissions.some(
          permission =>
            permission.recordType === 'Steps' &&
            permission.accessType === 'read'
        );

      if (!hasStepPermission()) {
        await requestPermission([{ accessType: 'read', recordType: 'Steps' }]);
        permissions = await getGrantedPermissions();
      }

      if (!hasStepPermission()) {
        throw new Error('Step reading permission was not granted.');
      }

      setStatus('Reading activity…');
      const ranges = buildDayRanges(new Date());
      const activity = await Promise.all(
        ranges.map(async range => {
          const result = await aggregateRecord({
            recordType: 'Steps',
            timeRangeFilter: {
              operator: 'between',
              startTime: range.start.toISOString(),
              endTime: range.end.toISOString(),
            },
          });

          return {
            date: range.date,
            isToday: range.isToday,
            label: range.label,
            steps: result.COUNT_TOTAL ?? 0,
          };
        })
      );

      setHistory(activity);
      if (profileId) {
        await upsertVerifiedActivity(
          profileId,
          activity.map(day => ({ localDate: day.date, steps: day.steps }))
        );
      }
      setStatus('Connected to Health Connect');
      setLastSync(
        new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      );
    } catch (error) {
      setHistory([]);
      setLastSync('');
      setStatus(error instanceof Error ? error.message : String(error));
    } finally {
      setLoading(false);
    }
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <StatusBar barStyle="dark-content" backgroundColor={colors.background} />

      <View style={styles.brandRow}><Text style={styles.logo}>walk.</Text><StatusPill label={lastSync ? `SYNCED ${lastSync}` : 'PRIVATE'} tone={lastSync ? 'success' : 'neutral'} /></View>
      <Text style={styles.caption}>{greeting().toUpperCase()}</Text>
      <Text style={styles.heading}>Find your rhythm.</Text>

      <LinearGradient colors={['#194A39', '#0E3025']} end={{ x: 1, y: 1 }} style={styles.mainCard}>
        <View><Text style={styles.cardLabel}>TODAY</Text><Text style={styles.stepCount}>{todaySteps === null ? '—' : todaySteps.toLocaleString()}</Text><Text style={styles.goalCopy}>of {dailyGoal.toLocaleString()} steps</Text></View>
        <ProgressRing progress={progress} />
      </LinearGradient>

      {history.length > 0 && (
        <View style={styles.metricsRow}>
          <View style={styles.metric}><Flame color={colors.peach} size={20}/><Text style={styles.metricValue}>{streak} days</Text><Text style={styles.metricLabel}>current streak</Text></View>
          <View style={styles.metric}><CalendarDays color={colors.moss} size={20}/><Text style={styles.metricValue}>{goalDays} of 7</Text><Text style={styles.metricLabel}>goals reached</Text></View>
        </View>
      )}

      <View style={styles.connection}><View style={styles.connectionIcon}>{todaySteps === null ? <RefreshCw color={colors.forest} size={20}/> : <ShieldCheck color={colors.forest} size={20}/>}</View><View style={styles.connectionCopy}><Text style={styles.connectionTitle}>{todaySteps === null ? 'Connect your activity' : 'Health Connect active'}</Text><Text accessibilityLiveRegion="polite" style={styles.muted}>{status}</Text></View></View>
      <ActionButton busy={loading} label={todaySteps === null ? 'Connect Health Connect' : 'Refresh today'} onPress={connectAndRead} />

      <SectionTitle aside={history.length ? <Text style={styles.weekTotal}>{weeklyTotal.toLocaleString()} total</Text> : undefined}>This week</SectionTitle>
      {history.length === 0 ? (
        <Text style={styles.muted}>Connect Health Connect to see your activity.</Text>
      ) : (
        history.map(day => {
          const completion = Math.min(day.steps / dailyGoal, 1);
          return (
            <View key={day.date} style={styles.historyRow}>
              <View style={styles.historyCopy}>
                <Text style={styles.historyText}>
                  {day.isToday ? 'Today' : day.label}
                </Text>
                <View style={styles.historyTrack}>
                  <View
                    style={[styles.historyFill, { width: `${completion * 100}%` }]}
                  />
                </View>
              </View>
              <Text style={styles.historySteps}>{day.steps.toLocaleString()}</Text>
            </View>
          );
        })
      )}

      <Text style={styles.disclaimer}>Your device reads activity through Health Connect. Reward progress is shared only after device verification succeeds.</Text>
    </ScrollView>
  );
}

function ProgressRing({ progress }: { progress: number }) {
  const radius = 42; const circumference = 2 * Math.PI * radius;
  return <View style={styles.ring}><Svg height="104" width="104" viewBox="0 0 104 104"><Circle cx="52" cy="52" fill="none" r={radius} stroke="#315D4D" strokeWidth="9"/><Circle cx="52" cy="52" fill="none" r={radius} rotation="-90" origin="52,52" stroke={colors.lime} strokeDasharray={`${circumference} ${circumference}`} strokeDashoffset={circumference * (1 - progress)} strokeLinecap="round" strokeWidth="9"/></Svg><Text style={styles.ringText}>{Math.round(progress * 100)}%</Text></View>;
}

function greeting() { const hour = new Date().getHours(); return hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'; }

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: {
    padding: 24,
    paddingTop: (StatusBar.currentHeight ?? 24) + 24,
    paddingBottom: 50,
  },
  brandRow: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginBottom: 34 }, logo: { fontSize: 30, fontWeight: '900', color: colors.forest, letterSpacing: -2 },
  caption: { fontSize: 10, fontWeight: '900', letterSpacing: 2, color: colors.moss },
  heading: {
    fontSize: 30,
    fontWeight: '800',
    color: colors.ink,
    marginTop: 8,
    marginBottom: 24,
  },
  mainCard: { alignItems: 'center', borderRadius: 30, flexDirection: 'row', justifyContent: 'space-between', marginBottom: 14, padding: 25 },
  cardLabel: { fontSize: 10, fontWeight: '900', letterSpacing: 1.8, color: colors.lime },
  stepCount: { fontSize: 52, fontWeight: '900', color: '#FFFFFF', letterSpacing: -2.5, marginTop: 8 }, goalCopy: { color: '#C4D2CC', fontSize: 13, marginTop: 2 },
  ring: { alignItems: 'center', height: 104, justifyContent: 'center', width: 104 }, ringText: { color: '#FFFFFF', fontSize: 14, fontWeight: '900', position: 'absolute' },
  progressTrack: {
    width: '100%',
    height: 10,
    backgroundColor: '#365B4D',
    borderRadius: 10,
    overflow: 'hidden',
    marginVertical: 22,
  },
  progressFill: { height: '100%', backgroundColor: '#D6EF99', borderRadius: 10 },
  metricsRow: { flexDirection: 'row', gap: 10, marginBottom: 14 }, metric: { backgroundColor: '#FFFEFA', borderRadius: 19, flex: 1, padding: 17 }, metricValue: { color: colors.ink, fontSize: 18, fontWeight: '900', marginTop: 11 }, metricLabel: { color: colors.muted, fontSize: 11, marginTop: 3 },
  connection: { alignItems: 'center', backgroundColor: colors.sand, borderRadius: 19, flexDirection: 'row', gap: 13, marginBottom: 12, padding: 16 }, connectionIcon: { alignItems: 'center', backgroundColor: colors.lime, borderRadius: 14, height: 43, justifyContent: 'center', width: 43 }, connectionCopy: { flex: 1 }, connectionTitle: { color: colors.ink, fontSize: 14, fontWeight: '900' },
  muted: { fontSize: 14, color: '#65776C', lineHeight: 22 },
  weekTotal: { color: colors.muted, fontSize: 12, fontWeight: '700' },
  historyRow: {
    backgroundColor: '#FFFFFF',
    padding: 17,
    borderRadius: 12,
    marginBottom: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
  historyCopy: { flex: 1 },
  historyText: { color: '#173F30', fontWeight: '600', marginBottom: 8 },
  historySteps: { color: '#173F30', fontWeight: '700', fontVariant: ['tabular-nums'] },
  historyTrack: {
    height: 5,
    backgroundColor: '#E5EAE3',
    borderRadius: 5,
    overflow: 'hidden',
  },
  historyFill: { height: '100%', backgroundColor: '#7D9C45', borderRadius: 5 },
  disclaimer: { color: '#65776C', fontSize: 12, lineHeight: 19, marginTop: 25 },
});
