import { Link, router } from 'expo-router';
import { WalletCards } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BarChart, formatSteps } from './src/components/charts';
import { ActionButton, SectionTitle, StatePanel } from './src/components/ui';
import { getSharedUser } from './src/api/client';
import { useRefreshOn } from './src/data/refresh';
import { useWalletStatus } from './src/data/walletAccess';
import { listLocalChallenges, type LocalChallenge } from './src/data/database';
import { useAchievements } from './src/data/useAchievements';
import { useActivity } from './src/data/useActivity';
import { currentStreak, dateKey, estimateDistanceKm, estimateKcal, FREE_CHALLENGES, freeChallengeProgress, lastDays, summarize } from './src/domain';
import { colors } from './src/theme';

function Ring({ fraction, size = 188 }: { fraction: number; size?: number }) {
  const stroke = 16; const radius = (size - stroke) / 2; const circumference = 2 * Math.PI * radius;
  return <Svg width={size} height={size} accessibilityElementsHidden>
    <Circle cx={size / 2} cy={size / 2} r={radius} stroke="#2F5A49" strokeWidth={stroke} fill="none" />
    <Circle cx={size / 2} cy={size / 2} r={radius} stroke={colors.lime} strokeWidth={stroke} fill="none" strokeLinecap="round" strokeDasharray={`${circumference * Math.min(fraction, 1)} ${circumference}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
  </Svg>;
}

export default function Home() {
  const activity = useActivity();
  const { items } = useAchievements(activity);
  const [challenges, setChallenges] = useState<LocalChallenge[]>([]);
  const { profile, totals, today, goal, access, syncing, error, refresh } = activity;
  const wallet = useWalletStatus();
  const [accountName, setAccountName] = useState<string | null>(null);
  useRefreshOn(async () => { const u = await getSharedUser(); setAccountName(u?.displayName ?? null); }, { topics: ['account'] });
  useEffect(() => { void listLocalChallenges().then(setChallenges); }, [totals.length]);

  const todayRow = totals.find(row => row.localDate === today);
  const steps = todayRow?.steps ?? 0;
  const fraction = goal > 0 ? steps / goal : 0;
  const week = lastDays(totals, today, 7);
  const weekSummary = summarize(week, goal);
  const streak = currentStreak(totals, goal, today);
  const yesterday = totals.find(row => row.localDate === lastDays(totals, today, 2)[0].localDate);
  const active = challenges.filter(challenge => challenge.joinedAt).map(challenge => {
    const template = FREE_CHALLENGES.find(item => item.id === challenge.id);
    return template && challenge.joinedAt ? { challenge, template, progress: freeChallengeProgress(template, dateKey(new Date(challenge.joinedAt)), totals, goal, today) } : null;
  }).filter(Boolean) as { challenge: LocalChallenge; template: (typeof FREE_CHALLENGES)[number]; progress: ReturnType<typeof freeChallengeProgress> }[];
  const nextAchievement = items.filter(item => !item.earned).sort((a, b) => b.progress - a.progress)[0];
  const noAccess = access === 'denied' || access === 'unavailable';

  return <SafeAreaView edges={['top']} style={styles.screen}>
    <ScrollView contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={syncing} onRefresh={() => void refresh()} tintColor={colors.forest} colors={[colors.forest]} />}>
      <View style={styles.headerRow}><View style={{ flex: 1 }}>
      <Text style={styles.hello}>{(accountName ?? profile?.displayName) ? `Hi, ${(accountName ?? profile?.displayName ?? '').split(' ')[0]}` : 'Walk'}</Text>
      <Text style={styles.date}>{new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}</Text>
      </View>{wallet.enabled ? <Pressable accessibilityRole="button" accessibilityLabel="Open Walk Wallet" hitSlop={8} onPress={() => router.push('/wallet')} style={styles.walletButton}><WalletCards color={colors.forest} size={22} />{wallet.attention ? <View style={styles.walletDot} /> : null}</Pressable> : null}</View>

      {noAccess ? <View style={{ marginTop: 16 }}><StatePanel title={access === 'unavailable' ? 'Health Connect is not available' : 'Step access is off'} body={access === 'unavailable' ? 'Install or update Health Connect, then pull down to refresh. Your saved history stays on this phone.' : 'Walk cannot read new steps, so today and the days since your last sync are unknown, not zero. Allow step access to continue. Your saved history is kept.'} action={<ActionButton label="Allow step access" onPress={() => refresh(true)} />} /></View> : null}
      {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}

      <View style={styles.hero}>
        <View style={styles.ringWrap}>
          <Ring fraction={fraction} />
          <View style={styles.ringCenter} accessible accessibilityLabel={`${formatSteps(steps)} steps today, ${Math.round(fraction * 100)} percent of your ${formatSteps(goal)} goal`}>
            <Text style={styles.steps}>{todayRow ? formatSteps(steps) : '—'}</Text>
            <Text style={styles.stepsLabel}>steps today</Text>
          </View>
        </View>
        <Text style={styles.goalLine}>{!todayRow ? (noAccess ? 'Walk cannot read your steps right now' : access === 'granted' ? 'Health Connect has no steps for today yet' : 'Waiting for your first sync') : steps >= goal ? `Goal reached${steps > goal ? ` · ${formatSteps(steps - goal)} over` : ''}` : `${formatSteps(goal - steps)} to go · ${Math.round(fraction * 100)}% of ${formatSteps(goal)}`}</Text>
        {todayRow && yesterday ? <Text style={styles.compare}>{steps >= yesterday.steps ? `${formatSteps(steps - yesterday.steps)} more than all of yesterday (${formatSteps(yesterday.steps)})` : `Yesterday you took ${formatSteps(yesterday.steps)} steps in total`}</Text> : null}
      </View>

      <View style={styles.tiles}>
        <Tile label="Day streak" value={String(streak)} sub={streak ? 'meeting your goal' : 'meet your goal today'} />
        <Tile label="Distance" value={todayRow ? `≈ ${estimateDistanceKm(steps).toLocaleString(undefined, { maximumFractionDigits: 1 })} km` : '—'} sub="estimated from steps" />
        <Tile label="Energy" value={todayRow ? `≈ ${estimateKcal(steps)}` : '—'} sub="kcal, estimated" />
      </View>

      <SectionTitle aside={<Link href="/activity" style={styles.link}>See all</Link>}>Last 7 days</SectionTitle>
      <View style={styles.card}>
        <BarChart height={110} goal={goal} selected={today} bars={week.map(day => ({ key: day.localDate, label: new Date(`${day.localDate}T12:00:00`).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' }), sublabel: new Date(`${day.localDate}T12:00:00`).toLocaleDateString(undefined, { weekday: 'narrow' }), value: day.steps, recorded: day.recorded, goalMet: day.recorded && day.steps >= (day.goal ?? goal) }))} />
        <Text style={styles.cardNote}>{weekSummary.knownDays ? `${formatSteps(weekSummary.total)} steps · avg ${formatSteps(weekSummary.average)}/day · goal reached ${weekSummary.goalDays} of ${weekSummary.knownDays} days` : 'No steps stored yet this week.'}</Text>
      </View>

      <SectionTitle aside={<Link href="/challenges" style={styles.link}>Browse</Link>}>Your challenges</SectionTitle>
      {active.length ? active.map(({ challenge, template, progress }) => <View key={challenge.id} style={styles.card}>
        <Text style={styles.cardTitle}>{challenge.title}</Text>
        <View style={styles.track}><View style={[styles.fill, { width: `${Math.round(progress.fraction * 100)}%` }]} /></View>
        <Text style={styles.cardNote}>{progress.done ? 'Completed' : progress.expired ? 'Ended without reaching the target' : `${formatSteps(progress.value)} of ${formatSteps(progress.target)} ${template.unit} · ${progress.daysLeft} day${progress.daysLeft === 1 ? '' : 's'} left`}</Text>
      </View>) : <StatePanel title="No active challenge" body="Pick a free challenge or join a sponsored one." action={<Link href="/challenges" style={styles.link}>Find a challenge</Link>} />}

      {nextAchievement ? <>
        <SectionTitle aside={<Link href="/profile" style={styles.link}>All</Link>}>Next achievement</SectionTitle>
        <View style={styles.card}><Text style={styles.cardTitle}>{nextAchievement.title}</Text><Text style={styles.cardNote}>{nextAchievement.body} · {nextAchievement.hint}</Text><View style={styles.track}><View style={[styles.fill, { width: `${Math.round(nextAchievement.progress * 100)}%` }]} /></View></View>
      </> : null}
    </ScrollView>
  </SafeAreaView>;
}

function Tile({ label, value, sub }: { label: string; value: string; sub: string }) {
  return <View style={styles.tile}><Text style={styles.tileValue}>{value}</Text><Text style={styles.tileLabel}>{label}</Text><Text style={styles.tileSub}>{sub}</Text></View>;
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.background, flex: 1 }, content: { paddingBottom: 36, paddingHorizontal: 20, paddingTop: 12 },
  headerRow: { flexDirection: 'row', alignItems: 'center' },
  walletButton: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#E4EBDD', alignItems: 'center', justifyContent: 'center' },
  walletDot: { position: 'absolute', top: 9, right: 9, width: 10, height: 10, borderRadius: 5, backgroundColor: '#C9E255', borderWidth: 2, borderColor: '#E4EBDD' },
  hello: { color: colors.ink, fontSize: 28, fontWeight: '900', letterSpacing: -1 }, date: { color: colors.muted, fontSize: 13, fontWeight: '700', marginTop: 2 },
  error: { color: colors.danger, fontSize: 12, marginTop: 8 },
  hero: { alignItems: 'center', backgroundColor: colors.forest, borderRadius: 24, marginTop: 16, paddingBottom: 20, paddingTop: 22 },
  ringWrap: { alignItems: 'center', justifyContent: 'center' }, ringCenter: { alignItems: 'center', position: 'absolute' },
  steps: { color: '#FFFFFF', fontSize: 40, fontWeight: '900', letterSpacing: -1.5 }, stepsLabel: { color: colors.lime, fontSize: 12, fontWeight: '800' },
  goalLine: { color: '#FFFFFF', fontSize: 14, fontWeight: '800', marginTop: 14 }, compare: { color: '#BCD0C4', fontSize: 12, marginTop: 4 },
  tiles: { flexDirection: 'row', gap: 8, marginTop: 12 }, tile: { backgroundColor: '#FFFEFA', borderColor: colors.border, borderRadius: 14, borderWidth: 1, flex: 1, padding: 12 },
  tileValue: { color: colors.ink, fontSize: 16, fontWeight: '900' }, tileLabel: { color: colors.ink, fontSize: 11, fontWeight: '800', marginTop: 2 }, tileSub: { color: colors.muted, fontSize: 9, marginTop: 2 },
  card: { backgroundColor: '#FFFEFA', borderColor: colors.border, borderRadius: 16, borderWidth: 1, marginBottom: 10, padding: 14 }, cardTitle: { color: colors.ink, fontSize: 15, fontWeight: '900' }, cardNote: { color: colors.muted, fontSize: 12, lineHeight: 17, marginTop: 8 },
  track: { backgroundColor: '#E3E8DD', borderRadius: 4, height: 7, marginTop: 10, overflow: 'hidden' }, fill: { backgroundColor: colors.moss, height: '100%' },
  link: { color: colors.forest, fontSize: 13, fontWeight: '900', textDecorationLine: 'underline' },
});
