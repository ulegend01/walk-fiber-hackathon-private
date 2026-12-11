import { Link, router } from 'expo-router';
import { useRefreshOn } from '../../src/data/refresh';
import { ChevronRight, Compass, Plus, Ticket, UserRoundPlus } from 'lucide-react-native';
import { useCallback, useRef, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { apiRequest, getSharedUser, type SharedUser } from '../../src/api/client';
import { formatSteps } from '../../src/components/charts';
import { SharingPanel } from '../../src/components/social';
import type { SharingState } from '../../src/data/social';
import { ActionButton, Avatar, SectionTitle, StatePanel, StatusPill } from '../../src/components/ui';
import { ACCOUNT_REASONS, accountHref } from '../../src/data/authPrompt';
import { getProfile, listUserCommunities, type LocalCommunity } from '../../src/data/database';
import { getOrCreateLocalSubjectId } from '../../src/data/session';
import { useActivity } from '../../src/data/useActivity';
import { dateKey, monthStart, weekStart } from '../../src/domain';
import { colors } from '../../src/theme';

type Card = {
  id: string; name: string; role: string; member_count: number; sharing_count: number; consenting_count?: number; no_data_count?: number; my_state?: 'not-sharing' | 'no-data' | 'recorded'; total_steps: number; today_steps: number;
  my_steps: number | null; my_rank: number | null; goal_steps: number | null;
  test_challenges: { id: string; title: string; kind: string; state: string; participantCount: number; joined: boolean }[];
  active_challenges: { id: string; title: string; target_steps: number; ends_on: string; participant_count: number }[];
};
type Overview = { from: string; to: string; sharing: boolean; unique_total_steps: number; communities: Card[] };
type Discoverable = { id: string; name: string; description: string; member_count: number; joined?: number };
type Period = 'today' | 'week' | 'month';
const PERIODS: { key: Period; label: string }[] = [{ key: 'today', label: 'Today' }, { key: 'week', label: 'This week' }, { key: 'month', label: 'This month' }];

export default function SocialRoute() {
  const activity = useActivity();
  const [shareState, setShareState] = useState<SharingState | null>(null);
  const [period, setPeriod] = useState<Period>('week');
  const [account, setAccount] = useState<SharedUser | null | undefined>(undefined);
  const [overview, setOverview] = useState<Overview | null>(null);
  const [discover, setDiscover] = useState<Discoverable[]>([]);
  const [friendsInfo, setFriendsInfo] = useState<{ friends: number; incoming: number } | null>(null);
  const [local, setLocal] = useState<LocalCommunity[]>([]);
  const [error, setError] = useState('');
  const [offline, setOffline] = useState(false);
  const [loading, setLoading] = useState(true);
  const lastAccountId = useRef<string | null | undefined>(undefined);

  const load = useCallback(async (which: Period) => {
    setLoading(true); setError(''); setOffline(false);
    try {
      const profile = await getProfile(await getOrCreateLocalSubjectId());
      setLocal(profile ? await listUserCommunities(profile.id) : []);
      const user = await getSharedUser(); setAccount(user);
      // A different account (or sign-out) must never keep showing the previous account's communities, even if the next fetch fails.
      if (lastAccountId.current !== (user?.id ?? null)) { lastAccountId.current = user?.id ?? null; setOverview(null); setDiscover([]); setFriendsInfo(null); }
      if (user) {
        const today = dateKey(new Date());
        const from = which === 'today' ? today : which === 'week' ? weekStart(today) : monthStart(today);
        const [mine, open, people] = await Promise.all([
          apiRequest<Overview>(`/v1/social/overview?from=${from}&to=${today}`),
          apiRequest<{ communities: Discoverable[] }>('/v1/community-discovery'),
          apiRequest<{ friends: unknown[]; incoming: unknown[] }>('/v1/friends'),
        ]);
        setFriendsInfo({ friends: people.friends.length, incoming: people.incoming.length });
        setOverview(mine); setDiscover(open.communities.filter(group => !group.joined));
      } else { setOverview(null); setDiscover([]); setFriendsInfo(null); }
    } catch (caught) { setOffline(!(caught as { status?: number }).status); setError(caught instanceof Error ? caught.message : 'Communities could not be refreshed.'); }
    finally { setLoading(false); }
  }, []);
  const reload = useCallback(() => load(period), [load, period]);
  useRefreshOn(reload, { topics: ['community', 'friends', 'activity'] });

  const cards = overview?.communities ?? [];
  const combined = overview?.unique_total_steps ?? 0;
  const periodLabel = PERIODS.find(item => item.key === period)!.label.toLowerCase();

  return <SafeAreaView edges={['top']} style={styles.screen}>
    <ScrollView contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void load(period)} tintColor={colors.forest} colors={[colors.forest]} />}>
      <View style={styles.head}>
        <Text style={styles.title}>Social</Text>
        <View style={styles.headActions}>
          <Pressable accessibilityRole="button" accessibilityLabel="Join with an invitation" onPress={() => router.push('/community/join')} style={styles.iconButton}><Ticket color={colors.forest} size={19} /></Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Create a community" onPress={() => router.push('/community/create')} style={[styles.iconButton, styles.iconPrimary]}><Plus color="#FFFFFF" size={19} /></Pressable>
        </View>
      </View>

      {account === undefined && !loading && offline ? <StatePanel title="Can’t reach Walk" body="Friends and communities need an internet connection. You are still signed in, and your steps, goals and challenges keep working. Try again when you’re back online." action={<ActionButton label="Try again" onPress={() => void load(period)} />} /> : account === undefined ? <StatePanel title="Loading your communities" body="Checking your account…" /> : !account ? <StatePanel title="Walk together" body={ACCOUNT_REASONS.community} action={<View style={{ gap: 10 }}><ActionButton label="Create account" onPress={() => router.push(accountHref('community', '/(tabs)/community'))} /><ActionButton label="Sign in" tone="light" onPress={() => router.push(accountHref('community', '/(tabs)/community', 'login'))} /></View>} /> : <>
        <Pressable accessibilityRole="button" accessibilityLabel={friendsInfo?.incoming ? `Friends, ${friendsInfo.incoming} requests waiting` : 'Friends'} onPress={() => router.push('/friends')} style={styles.friendsRow}>
          <View style={styles.friendsIcon}><UserRoundPlus color={colors.forest} size={20} /></View>
          <View style={{ flex: 1 }}><Text style={styles.friendsTitle}>Friends</Text><Text style={styles.friendsSub}>{friendsInfo ? `${friendsInfo.friends} friend${friendsInfo.friends === 1 ? '' : 's'} · find people by username` : 'Find people by username'}</Text></View>
          {friendsInfo?.incoming ? <View style={styles.friendsBadge}><Text style={styles.friendsBadgeText}>{friendsInfo.incoming} request{friendsInfo.incoming === 1 ? '' : 's'}</Text></View> : null}
          <ChevronRight color={colors.muted} size={20} />
        </Pressable>

        <SharingPanel activity={activity} onChange={() => void load(period)} onState={setShareState} />

        <View accessibilityRole="tablist" style={styles.segment}>{PERIODS.map(item => <Pressable key={item.key} accessibilityRole="tab" accessibilityState={{ selected: period === item.key }} onPress={() => setPeriod(item.key)} style={[styles.segItem, period === item.key && styles.segActive]}><Text style={[styles.segText, period === item.key && styles.segTextActive]}>{item.label}</Text></Pressable>)}</View>

        {cards.length ? <View style={styles.summary}>
          <Text style={styles.summaryNumber}>{formatSteps(combined)}</Text>
          <Text style={styles.summaryLabel}>steps from members who share, across your communities {periodLabel} (each person counted once)</Text>
        </View> : null}
        {error ? <StatePanel title="Couldn’t update" body={error} /> : null}

        <SectionTitle>My communities</SectionTitle>
        {cards.length === 0 && !loading ? <StatePanel title="No communities yet" body="Create one, join with an invitation, or find an open group below." /> : null}
        {cards.map(card => {
          const goalFraction = card.goal_steps ? Math.min(card.total_steps / card.goal_steps, 1) : null;
          return <Link key={card.id} href={{ pathname: '/community/[id]', params: { id: card.id } }} asChild>
            <Pressable accessibilityRole="button" style={styles.card}>
              <View style={styles.cardTop}><Avatar name={card.name} size={42} /><View style={styles.cardCopy}><Text style={styles.cardName}>{card.name}</Text><Text style={styles.cardSub}>{card.member_count} member{card.member_count === 1 ? '' : 's'} · {card.sharing_count} with steps this period{card.no_data_count ? ` · ${card.no_data_count} sharing, no steps yet` : ''}</Text></View>{card.my_rank ? <StatusPill label={`YOU’RE #${card.my_rank}`} tone="success" /> : null}</View>
              {card.sharing_count === 0 ? <Text style={styles.empty}>{card.consenting_count ? 'Some members have sharing on, but no steps have arrived for this period yet.' : 'Nobody is sharing steps here yet, so there are no totals to show.'}</Text> : <View style={styles.numbers}>
                <View style={{ flex: 1, flexShrink: 1 }}><Text style={styles.big}>{formatSteps(card.total_steps)}</Text><Text style={styles.label}>combined steps</Text></View>
                <View style={{ flex: 1, flexShrink: 1 }}><Text style={styles.big}>{card.my_steps === null ? '—' : formatSteps(card.my_steps)}</Text><Text style={styles.label}>{card.my_steps !== null ? 'your contribution' : shareState?.device === 'linked-elsewhere' ? 'your sharing is paused on this phone' : shareState && !shareState.enabled ? 'you’re not sharing' : card.my_state === 'no-data' ? 'sharing on, no steps arrived yet' : 'you’re not sharing'}</Text></View>
              </View>}
              {goalFraction !== null && period === 'week' ? <><View style={styles.track}><View style={[styles.fill, { width: `${Math.round(goalFraction * 100)}%` }]} /></View><Text style={styles.label}>{card.total_steps >= card.goal_steps! ? 'Goal reached: ' + formatSteps(card.total_steps) + ' steps this week, ' + formatSteps(card.total_steps - card.goal_steps!) + ' above the ' + formatSteps(card.goal_steps!) + ' goal' : 'Community goal: ' + formatSteps(card.total_steps) + ' of ' + formatSteps(card.goal_steps!) + ' steps this week'}</Text></> : null}
              {card.test_challenges.map(race => <Pressable key={race.id} accessibilityRole="button" onPress={() => router.push({ pathname: '/test-races/[id]', params: { id: race.id } })}><Text style={styles.challengeLine}>Test challenge · {race.title} · {race.participantCount} joined{race.joined ? ' · you’re in' : ''}</Text></Pressable>)}
              {card.active_challenges.map(challenge => <Text key={challenge.id} style={styles.challengeLine}>Challenge · {challenge.title} · {challenge.participant_count} joined · ends {challenge.ends_on}</Text>)}
            </Pressable>
          </Link>;
        })}

        <SectionTitle aside={<Compass color={colors.moss} size={17} />}>Discover</SectionTitle>
        {discover.length ? discover.map(item => <Link key={item.id} href={{ pathname: '/community/[id]', params: { id: item.id } }} asChild><Pressable accessibilityRole="button" style={styles.card}><View style={styles.cardTop}><Avatar name={item.name} size={38} /><View style={styles.cardCopy}><Text style={styles.cardName}>{item.name}</Text><Text style={styles.cardSub}>{item.member_count} members · open to join</Text></View></View>{item.description ? <Text style={styles.empty}>{item.description}</Text> : null}</Pressable></Link>) : <StatePanel title="No open groups yet" body="Public communities appear here when they exist." />}

      </>}

      {account === null && local.length ? <><SectionTitle>On this phone</SectionTitle>{local.map(item => <View key={item.id} style={styles.card}><Text style={styles.cardName}>{item.name}</Text><Text style={styles.cardSub}>{item.memberCount} member{item.memberCount === 1 ? '' : 's'} · local only</Text></View>)}</> : null}
    </ScrollView>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  friendsRow: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.card, borderColor: colors.border, borderWidth: 1, borderRadius: 18, padding: 14, minHeight: 64 },
  friendsIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.lime, alignItems: 'center', justifyContent: 'center' },
  friendsTitle: { color: colors.ink, fontSize: 16, fontWeight: '900' }, friendsSub: { color: colors.muted, fontSize: 13, marginTop: 2 },
  friendsBadge: { backgroundColor: colors.forest, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 5 }, friendsBadgeText: { color: '#FFFFFF', fontSize: 12, fontWeight: '900' },
  screen: { backgroundColor: colors.background, flex: 1 }, content: { paddingBottom: 36, paddingHorizontal: 20, paddingTop: 12 },
  head: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }, title: { color: colors.ink, fontSize: 28, fontWeight: '900', letterSpacing: -1 }, headActions: { flexDirection: 'row', gap: 8 },
  iconButton: { alignItems: 'center', backgroundColor: '#E8EBE3', borderRadius: 22, height: 44, justifyContent: 'center', width: 44 }, iconPrimary: { backgroundColor: colors.forest },
  link: { color: colors.forest, fontSize: 13, fontWeight: '900', textDecorationLine: 'underline' },
  segment: { backgroundColor: '#E8EBE3', borderRadius: 12, flexDirection: 'row', marginTop: 14, padding: 3 }, segItem: { alignItems: 'center', borderRadius: 9, flex: 1, justifyContent: 'center', minHeight: 40 }, segActive: { backgroundColor: '#FFFEFA' },
  segText: { color: colors.muted, fontSize: 12, fontWeight: '800' }, segTextActive: { color: colors.forest },
  summary: { backgroundColor: colors.forest, borderRadius: 18, marginTop: 14, padding: 18 }, summaryNumber: { color: '#FFFFFF', fontSize: 34, fontWeight: '900', letterSpacing: -1 }, summaryLabel: { color: colors.lime, fontSize: 12, fontWeight: '700', marginTop: 2 },
  card: { backgroundColor: '#FFFEFA', borderColor: colors.border, borderRadius: 16, borderWidth: 1, marginBottom: 10, padding: 14 }, cardTop: { alignItems: 'center', flexDirection: 'row', gap: 10 }, cardCopy: { flex: 1 },
  cardName: { color: colors.ink, fontSize: 16, fontWeight: '900' }, cardSub: { color: colors.muted, fontSize: 12, marginTop: 2 }, empty: { color: colors.muted, fontSize: 12, lineHeight: 17, marginTop: 10 },
  numbers: { flexDirection: 'row', gap: 28, marginTop: 14 }, big: { color: colors.ink, fontSize: 22, fontWeight: '900' }, label: { color: colors.muted, fontSize: 11, marginTop: 2 },
  track: { backgroundColor: '#E3E8DD', borderRadius: 4, height: 7, marginTop: 12, overflow: 'hidden' }, fill: { backgroundColor: colors.moss, height: '100%' },
  challengeLine: { color: colors.forest, fontSize: 12, fontWeight: '800', marginTop: 8 },
});
