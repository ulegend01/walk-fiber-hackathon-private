import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';

import {
  aggregateRecord,
  getGrantedPermissions,
  initialize,
  requestPermission,
} from 'react-native-health-connect';

import { getProfile, upsertVerifiedActivity } from './src/data/database';
import { getOrCreateLocalSubjectId } from './src/data/session';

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
      <StatusBar barStyle="dark-content" backgroundColor="#F3F5EF" />

      <Text style={styles.logo}>walk.</Text>
      <Text style={styles.caption}>HEALTH CONNECT ACTIVITY</Text>
      <Text style={styles.heading}>Your movement, clearly.</Text>

      <View style={styles.mainCard}>
        <Text style={styles.cardLabel}>TODAY&apos;S STEPS</Text>
        <Text style={styles.stepCount}>
          {todaySteps === null ? '—' : todaySteps.toLocaleString()}
        </Text>
        <Text style={styles.cardLabel}>
          Daily goal: {dailyGoal.toLocaleString()} steps
        </Text>
        <View
          accessibilityRole="progressbar"
          accessibilityValue={{ min: 0, max: 100, now: Math.round(progress * 100) }}
          style={styles.progressTrack}
        >
          <View style={[styles.progressFill, { width: `${progress * 100}%` }]} />
        </View>
        <Text style={styles.cardLabel}>
          {todaySteps === null
            ? 'Waiting for activity data'
            : `${Math.round(progress * 100)}% completed`}
        </Text>
      </View>

      {history.length > 0 && (
        <View style={styles.metricsRow}>
          <View style={styles.metricCard}>
            <Text style={styles.metricValue}>{weeklyTotal.toLocaleString()}</Text>
            <Text style={styles.metricLabel}>7-day steps</Text>
          </View>
          <View style={styles.metricCard}>
            <Text style={styles.metricValue}>{streak}</Text>
            <Text style={styles.metricLabel}>day streak</Text>
          </View>
          <View style={styles.metricCard}>
            <Text style={styles.metricValue}>{goalDays}/7</Text>
            <Text style={styles.metricLabel}>goals met</Text>
          </View>
        </View>
      )}

      <View style={styles.statusCard}>
        <Text style={styles.sectionTitle}>Connection status</Text>
        <Text accessibilityLiveRegion="polite" style={styles.muted}>
          {status}
        </Text>
        {lastSync !== '' && <Text style={styles.muted}>Last sync: {lastSync}</Text>}
      </View>

      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={
          todaySteps === null ? 'Connect Health Connect' : 'Refresh activity'
        }
        activeOpacity={0.8}
        disabled={loading}
        onPress={connectAndRead}
        style={[styles.button, loading && styles.buttonDisabled]}
      >
        {loading ? (
          <ActivityIndicator color="#FFFFFF" />
        ) : (
          <Text style={styles.buttonText}>
            {todaySteps === null ? 'Connect Health Connect' : 'Refresh activity'}
          </Text>
        )}
      </TouchableOpacity>

      <Text style={styles.sectionTitle}>Last 7 days</Text>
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

      <Text style={styles.disclaimer}>
        Steps are aggregated on-device by Health Connect. Walk does not create simulated
        activity, claim rewards, or upload health data in this build.
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#F3F5EF' },
  content: {
    padding: 24,
    paddingTop: (StatusBar.currentHeight ?? 24) + 24,
    paddingBottom: 50,
  },
  logo: {
    fontSize: 34,
    fontWeight: '900',
    color: '#173F30',
    letterSpacing: -2,
    marginBottom: 25,
  },
  caption: { fontSize: 11, fontWeight: '700', letterSpacing: 2, color: '#65776C' },
  heading: {
    fontSize: 30,
    fontWeight: '800',
    color: '#173F30',
    marginTop: 8,
    marginBottom: 24,
  },
  mainCard: {
    backgroundColor: '#173F30',
    borderRadius: 26,
    padding: 30,
    alignItems: 'center',
    marginBottom: 16,
  },
  cardLabel: { fontSize: 13, color: '#D6EF99' },
  stepCount: { fontSize: 60, fontWeight: '800', color: '#FFFFFF', marginVertical: 18 },
  progressTrack: {
    width: '100%',
    height: 10,
    backgroundColor: '#365B4D',
    borderRadius: 10,
    overflow: 'hidden',
    marginVertical: 22,
  },
  progressFill: { height: '100%', backgroundColor: '#D6EF99', borderRadius: 10 },
  metricsRow: { flexDirection: 'row', gap: 8, marginBottom: 16 },
  metricCard: {
    flex: 1,
    minHeight: 92,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 12,
    justifyContent: 'center',
  },
  metricValue: { color: '#173F30', fontSize: 19, fontWeight: '800' },
  metricLabel: { color: '#65776C', fontSize: 11, marginTop: 5 },
  statusCard: { backgroundColor: '#FFFFFF', padding: 20, borderRadius: 16, marginBottom: 16 },
  sectionTitle: { fontSize: 17, fontWeight: '700', color: '#173F30', marginBottom: 12 },
  muted: { fontSize: 14, color: '#65776C', lineHeight: 22 },
  button: {
    backgroundColor: '#173F30',
    minHeight: 56,
    padding: 18,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 28,
  },
  buttonDisabled: { opacity: 0.65 },
  buttonText: { color: '#FFFFFF', fontWeight: '700', fontSize: 15 },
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
