import { ActivityAccessNotice } from '../../src/components/healthAccess';
import { router } from 'expo-router';
import { useRefreshOn } from '../../src/data/refresh';
import { ChevronRight, Footprints, Heart, Plus, Ticket, Users, Wallet } from 'lucide-react-native';
import { useCallback, useRef, useState } from 'react';
import { Pressable, RefreshControl, StyleSheet, Text, TextInput, View } from 'react-native';
import { KeyboardAwareScrollView as ScrollView } from '../../src/components/keyboard';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StepSourceNotice } from '../../src/components/StepSourceNotice';

import { apiRequest, getSharedUser, hasSavedSession, type SharedUser } from '../../src/api/client';
import { ChallengeArt } from '../../src/components/challengeArt';
import { ActionButton, PageHeader, StatePanel, StatusPill } from '../../src/components/ui';
import { loadLocalChallengeViews, type LocalChallengeView } from '../../src/data/localChallenges';
import { colors } from '../../src/theme';

type Phase = 'active' | 'upcoming' | 'completed' | 'funding' | 'cancelled';
import { ckbText, earnLine, goalLine, type Lifecycle, type RewardPool, type RewardSummary } from '../../src/components/campaign';
import { CoverArt } from '../../src/components/cover';
import type { PublicCampaign } from '../../src/components/guest-campaign';
import { peekCampaignIntent } from '../../src/data/campaignIntent';
type SponsoredChallenge = {
  id: string; title: string; description: string; target_steps: number; reward_per_user: string; max_reward_per_person?: string; reward_model?: string;
  visibility?: 'public' | 'unlisted' | 'development'; budget_shannons: string; paid_shannons: string; funding_status: 'pending' | 'confirmed' | 'failed';
  status: 'draft' | 'active' | 'completed' | 'cancelled'; phase: Phase; sponsor_name: string;
  participant_count: number; joined: number; claimed: number; can_manage_funding?: boolean;
  starts_on: string; ends_on: string; verified_steps: number;
  lifecycle?: Lifecycle; reward_summary?: RewardSummary; reward_pool?: RewardPool; cover?: string;
};
type Others = { id: string; title: string; template: string; kind: 'total' | 'days'; target: number; state: string; participantCount: number; joined: boolean; progress: number; participation: string; endsOn: string };
type Tab = 'discover' | 'mine';
type Filter = 'active' | 'upcoming' | 'completed';
type Category = 'personal' | 'social' | 'sponsored';
type Rich = { cover?: string; organizer: string; pool: string | null; earn: string; places: string | null; goal: string; dates: string };
type Item = { rich?: Rich; key: string; category: Category; title: string; art: string; meta: string; joined: boolean; state: Filter; pill: string; tone: 'success' | 'warning' | 'neutral'; progress?: number; progressText?: string; reward?: string; people?: number; onPress: () => void };

const CATEGORY_LABEL: Record<Category, string> = { personal: 'Personal challenges', social: 'Friends and communities', sponsored: 'Sponsored' };

export default function ChallengesRoute() {
  const [freeChallenges, setFreeChallenges] = useState<LocalChallengeView[]>([]);
  const [sponsored, setSponsored] = useState<SponsoredChallenge[]>([]);
  const [others, setOthers] = useState<Others[]>([]);
  const [code, setCode] = useState('');
  const [codeOpen, setCodeOpen] = useState(false);
  const [codeError, setCodeError] = useState('');
  // undefined = still restoring the session; null = signed out. Sign-in prompts appear only for null.
  const [account, setAccount] = useState<SharedUser | null | undefined>(undefined);
  const [error, setError] = useState('');
  const [publicList, setPublicList] = useState<PublicCampaign[]>([]);
  const [intent, setIntent] = useState<{ id: string; title: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<Tab>('discover');
  const [filter, setFilter] = useState<Filter>('active');
  const lastAccountId = useRef<string | null | undefined>(undefined);

  const refresh = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const saved = await hasSavedSession();
      if (!saved) setAccount(null);
      // With a saved session the lists are requested at the same time as the account check instead of after it: one round trip less on a slow link.
      const sponsoredReq = saved ? apiRequest<{ challenges: SponsoredChallenge[] }>('/v1/challenges') : null;
      const othersReq = saved ? apiRequest<{ challenges: Others[] }>('/v1/free-challenges') : null;
      sponsoredReq?.catch(() => undefined); othersReq?.catch(() => undefined);
      const [local, user] = await Promise.all([loadLocalChallengeViews(), getSharedUser()]);
      setFreeChallenges(local); setAccount(user);
      if (lastAccountId.current !== (user?.id ?? null)) { lastAccountId.current = user?.id ?? null; setSponsored([]); setOthers([]); }
      if (user) {
        const result = await (sponsoredReq ?? apiRequest<{ challenges: SponsoredChallenge[] }>('/v1/challenges'));
        setSponsored(result.challenges);
        (othersReq ?? apiRequest<{ challenges: Others[] }>('/v1/free-challenges')).then(r => setOthers(r.challenges)).catch(() => setOthers([]));
      } else {
        setSponsored([]); setOthers([]);
        apiRequest<{ campaigns: PublicCampaign[] }>('/v1/public/campaigns').then(r => setPublicList(r.campaigns)).catch(() => setPublicList([]));
      }
      const wanted = await peekCampaignIntent();
      if (wanted && user) { const c = await apiRequest<{ campaign: PublicCampaign }>(`/v1/public/campaigns/${wanted}`).catch(() => null); setIntent(c ? { id: wanted, title: c.campaign.title } : null); } else setIntent(null);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Challenges could not be refreshed.');
    } finally { setLoading(false); }
  }, []);
  useRefreshOn(refresh, { topics: ['challenges', 'friends'] });

  const isSponsor = account?.role === 'sponsor';
  const items: Item[] = [];
  for (const view of freeChallenges) {
    const c = view.challenge; const st = view.status; const isDays = st?.unit === 'days';
    const unit = isDays ? 'days' : 'steps';
    const state: Filter = st ? (st.state === 'active' ? 'active' : 'completed') : 'active';
    const pill = !st ? 'FREE' : st.state === 'completed' ? 'COMPLETED' : st.state === 'expired' ? 'NOT COMPLETED' : 'IN PROGRESS';
    items.push({ key: `p-${c.id}`, category: 'personal', title: c.title, art: 'forest', joined: view.joined, state,
      meta: st ? (st.state === 'completed' ? `Completed ${st.completedOn ? shortDate(st.completedOn) : ''} · ${c.targetSteps.toLocaleString()} ${unit}` : st.state === 'expired' ? `Ended ${shortDate(st.endsOn)} · ${st.value.toLocaleString()} of ${st.target.toLocaleString()} ${unit}` : `${st.remaining.toLocaleString()} ${unit} to go · ${st.daysLeft} day${st.daysLeft === 1 ? '' : 's'} left`) : `${c.targetSteps.toLocaleString()} ${isDays || view.template?.kind === 'goal-streak' ? 'days in a row' : 'steps'} · ${c.durationDays} days · just you`,
      pill, tone: !st ? 'neutral' : st.state === 'completed' ? 'success' : st.state === 'expired' ? 'neutral' : 'success',
      progress: st ? st.fraction : undefined, progressText: st ? `${st.value.toLocaleString()} of ${st.target.toLocaleString()} ${unit} · ${Math.round(st.fraction * 100)}%` : undefined,
      onPress: () => router.push({ pathname: '/challenges/[id]', params: { id: c.id } }) });
  }
  for (const c of others) {
    const state: Filter = c.state === 'upcoming' ? 'upcoming' : c.state === 'active' ? 'active' : 'completed';
    const done = c.joined && c.progress >= c.target;
    items.push({ key: `s-${c.id}`, category: 'social', title: c.title, art: c.template, joined: c.joined, state,
      meta: `${c.target.toLocaleString()} ${c.kind === 'total' ? 'steps' : 'days'} · ${c.participation === 'community' ? 'community together' : 'individual'} · ends ${c.endsOn}`,
      pill: done ? 'TARGET REACHED' : c.joined ? (state === 'completed' ? 'ENDED' : 'JOINED') : state === 'upcoming' ? 'COMING UP' : state === 'completed' ? 'ENDED' : 'OPEN', tone: done ? 'success' : c.joined ? 'success' : 'neutral',
      progress: c.joined ? Math.min(1, c.progress / Math.max(1, c.target)) : undefined, progressText: c.joined ? `${c.progress.toLocaleString()} of ${c.target.toLocaleString()} ${c.kind === 'total' ? 'steps' : 'days'}` : undefined,
      people: c.participantCount, onPress: () => router.push({ pathname: '/community-challenges/[id]', params: { id: c.id } }) });
  }
  for (const c of sponsored) {
    if (c.phase === 'funding' || c.phase === 'cancelled') continue;
    const joined = Boolean(c.joined);
    const places = (c as unknown as { allocation?: { places?: { available?: number } } }).allocation?.places;
    const full = !joined && places?.available === 0; // every guaranteed place is reserved: joining is closed
    const reached = joined && c.verified_steps >= c.target_steps;
    const life = c.lifecycle;
    const state: Filter = life ? (life.state === 'upcoming' ? 'upcoming' : ['ended_claims', 'completed', 'closed'].includes(life.state) ? 'completed' : 'active') : c.phase === 'upcoming' ? 'upcoming' : c.phase === 'completed' ? 'completed' : 'active';
    const pill = Number(c.claimed) > 0 ? 'REWARD CLAIMED' : reached ? 'TARGET REACHED' : joined ? (state === 'completed' ? 'ENDED' : 'IN PROGRESS') : life ? life.label.toUpperCase() : state === 'upcoming' ? 'COMING UP' : state === 'completed' ? 'ENDED' : full ? 'FULL' : 'OPEN';
    const mine = life?.role === 'organizer';
    const placesText = places?.available !== undefined && life && ['open', 'upcoming'].includes(life.state) ? ` · ${places.available} place${places.available === 1 ? '' : 's'} left` : '';
    const pl = c.reward_pool;
    items.push({ key: `r-${c.id}`, category: 'sponsored', title: c.title, art: 'summit', joined, state,
      rich: { cover: c.cover, organizer: mine ? 'you' : (c.sponsor_name ?? 'an organizer'), pool: pl?.known && pl.poolShannons ? ckbText(pl.poolShannons) : null, earn: c.reward_summary ? `up to ${ckbText(c.reward_summary.maxPerPerson)} each` : earnLine(c.reward_summary, c.reward_per_user), places: pl?.known && pl.places ? (life && ['open', 'upcoming', 'full'].includes(life.state) ? `${pl.placesLeft ?? 0} of ${pl.places} places left` : `${pl.places} places`) : null, goal: `${goalLine(c.reward_summary, Number(c.target_steps))}${c.reward_summary?.kind === 'milestones' ? (c.reward_summary.cumulative ? ' · each pays' : ' · highest pays') : ''}`, dates: `${shortDate(c.starts_on)} – ${shortDate(c.ends_on)}` },
      meta: `${c.visibility === 'development' ? 'DEVELOPMENT TEST · ' : ''}${goalLine(c.reward_summary, Number(c.target_steps))} · ${shortDate(c.starts_on)} to ${shortDate(c.ends_on)} · by ${mine ? 'you' : c.sponsor_name}`,
      pill, tone: Number(c.claimed) > 0 || reached ? 'success' : joined ? 'success' : life?.state === 'open' ? 'success' : life && ['upcoming', 'full'].includes(life.state) ? 'warning' : 'neutral',
      progress: joined ? Math.min(1, c.verified_steps / Math.max(1, c.target_steps)) : undefined, progressText: joined ? `${Number(c.verified_steps).toLocaleString()} of ${Number(c.target_steps).toLocaleString()} verified steps` : undefined,
      reward: `${earnLine(c.reward_summary, c.reward_per_user)}${placesText}`, people: c.participant_count, onPress: () => router.push({ pathname: '/challenges/[id]', params: { id: c.id } }) });
  }
  const pendingFunding = isSponsor ? sponsored.filter(challenge => challenge.phase === 'funding' && challenge.can_manage_funding) : [];
  const shown = items.filter(item => (tab === 'mine' ? item.joined : !item.joined) && item.state === filter);
  const counts = (value: Filter) => items.filter(item => (tab === 'mine' ? item.joined : !item.joined) && item.state === value).length;
  const categories: Category[] = ['personal', 'social', 'sponsored'];

  async function joinWithCode() {
    try {
      const joined = await apiRequest<{ id: string }>('/v1/free-challenges/join-code', { method: 'POST', body: JSON.stringify({ inviteCode: code.trim() }) });
      setCode(''); setCodeOpen(false); router.push({ pathname: '/community-challenges/[id]', params: { id: joined.id } });
    } catch (caught) { setCodeError(caught instanceof Error ? caught.message : 'That code did not work.'); }
  }

  return <SafeAreaView edges={['top']} style={styles.screen}>
    <ScrollView contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void refresh()} tintColor={colors.forest} colors={[colors.forest]} />}>
      <ActivityAccessNotice />
      <PageHeader title="Challenges" />
      <View style={styles.actions}>
        <Pressable accessibilityRole="button" accessibilityLabel="Create a challenge" onPress={() => router.push(account === null ? '/auth' : '/community-challenges/new')} style={[styles.action, styles.actionPrimary]}><Plus color="#FFFFFF" size={18} /><Text style={styles.actionPrimaryText}>Create</Text></Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Join with an invite code" onPress={() => setCodeOpen(open => !open)} style={styles.action}><Ticket color={colors.forest} size={18} /><Text style={styles.actionText}>Join with code</Text></Pressable>
        {isSponsor ? <Pressable accessibilityRole="button" accessibilityLabel="Sponsor a walk" onPress={() => router.push('/sponsor')} style={[styles.action, styles.actionSponsor]}><Wallet color={colors.forest} size={18} /><Text style={styles.actionText}>Sponsor a walk</Text></Pressable> : null}
      </View>
      {isSponsor ? <Pressable accessibilityRole="link" onPress={() => router.push('/sponsor-dashboard')} style={styles.dashLink}><Text style={styles.dashLinkText}>Open sponsor dashboard</Text><ChevronRight color={colors.forest} size={16} /></Pressable> : null}
      {codeOpen && account ? <View style={styles.codeBox}><Text style={styles.cardTitle}>Join with a code</Text><View style={styles.codeRow}><TextInput accessibilityLabel="Invite code" value={code} onChangeText={value => { setCode(value); setCodeError(''); }} autoCapitalize="none" autoCorrect={false} placeholder="Invite code" placeholderTextColor={colors.muted} style={styles.codeInput} /><ActionButton label="Join" disabled={code.trim().length < 4} onPress={joinWithCode} /></View>{codeError ? <Text accessibilityRole="alert" style={styles.codeError}>{codeError}</Text> : null}</View> : null}
      {codeOpen && account === null ? <StatePanel title="Sign in to join with a code" body="Invite codes belong to Walk accounts." action={<ActionButton label="Sign in" onPress={() => router.push('/auth')} />} /> : null}

      <View style={styles.tabs} accessibilityRole="tablist">
        {(['discover', 'mine'] as const).map(value => <Pressable key={value} accessibilityRole="tab" accessibilityState={{ selected: tab === value }} onPress={() => setTab(value)} style={[styles.tab, tab === value && styles.tabActive]}><Text style={[styles.tabText, tab === value && styles.tabTextActive]}>{value === 'discover' ? 'Discover' : 'My challenges'}</Text></Pressable>)}
      </View>
      <View style={styles.chips}>
        {(['active', 'upcoming', 'completed'] as const).map(value => <Pressable key={value} accessibilityRole="button" accessibilityState={{ selected: filter === value }} onPress={() => setFilter(value)} style={[styles.chip, filter === value && styles.chipActive]}><Text style={[styles.chipText, filter === value && styles.chipTextActive]}>{value === 'active' ? 'Active' : value === 'upcoming' ? 'Upcoming' : 'Completed'} · {counts(value)}</Text></Pressable>)}
      </View>

      <StepSourceNotice />
      {pendingFunding.length ? <View style={styles.notice}><Text style={styles.noticeTitle}>Needs funding</Text>{pendingFunding.map(c => <Pressable key={c.id} accessibilityRole="button" onPress={() => router.push({ pathname: '/campaign-funding', params: { id: c.id } })}><Text style={styles.noticeLink}>{c.title} · fund</Text></Pressable>)}</View> : null}
      {error ? <StatePanel title="Couldn’t load challenges" body={error} action={<ActionButton label="Try again" onPress={refresh} tone="light" />} /> : null}
      {intent ? <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: '/challenges/[id]', params: { id: intent.id } })} style={styles.notice}><Text style={styles.noticeTitle}>Continue</Text><Text style={styles.noticeLink}>{intent.title}</Text></Pressable> : null}
      {account === null && publicList.length ? <View><Text style={styles.sectionLabel}>Open campaigns</Text>{publicList.map(c => <Pressable key={c.id} accessibilityRole="button" accessibilityLabel={`${c.title}. ${c.lifecycle?.label ?? ''}`} onPress={() => router.push({ pathname: '/challenges/[id]', params: { id: c.id } })} style={styles.card}><View style={styles.cardRow}><CoverArt cover={c.cover} size={46} /><View style={styles.cardCopy}><Text style={styles.cardTitle} numberOfLines={2}>{c.title}</Text><Text style={styles.cardMeta}>{c.rewardPool?.known && c.rewardPool.poolShannons ? `${ckbText(c.rewardPool.poolShannons)} total rewards` : ckbText(c.rewardPerUser)} · {c.lifecycle?.label}</Text></View></View></Pressable>)}</View> : null}
      {account === null ? <StatePanel title="Sign in for challenges with others" body="Friends, communities and sponsored challenges need an account." action={<ActionButton label="Sign in" onPress={() => router.push('/auth')} />} /> : null}
      {loading && !items.length ? <StatePanel title="Loading…" body="" /> : null}
      {categories.map(category => {
        const group = shown.filter(item => item.category === category);
        if (!group.length) return null;
        return <View key={category}>
          <Text style={styles.sectionLabel}>{CATEGORY_LABEL[category]}</Text>
          {group.map(item => <Pressable key={item.key} accessibilityRole="button" accessibilityLabel={`${item.title}. ${item.pill}. ${item.meta}`} onPress={item.onPress} style={styles.card}>
            {item.rich ? <View>
              <View style={styles.cardRow}><CoverArt cover={item.rich.cover} size={46} /><View style={styles.cardCopy}><Text style={styles.cardTitle} numberOfLines={2}>{item.title}</Text><Text style={styles.cardMeta} numberOfLines={1}>by {item.rich.organizer}</Text></View><StatusPill label={item.pill} tone={item.tone} /></View>
              {item.rich.pool ? <View style={styles.poolRow}><Text style={styles.poolBig}>{item.rich.pool}</Text><Text style={styles.poolCap}>rewards</Text></View> : null}
              <View style={styles.chipsRow}><View style={styles.infoChip}><Heart color={colors.forest} size={13} /><Text style={styles.infoChipText}>{item.rich.earn}</Text></View>{item.rich.places ? <View style={styles.infoChip}><Users color={colors.forest} size={13} /><Text style={styles.infoChipText}>{item.rich.places}</Text></View> : null}</View>
              <Text style={styles.cardMeta}>{item.rich.goal} · {item.rich.dates}{item.people !== undefined ? ` · ${item.people} joined` : ''}</Text>
            </View> : <View style={styles.cardRow}>
              {item.category === 'personal' ? <View style={styles.personalIcon}><Footprints color={colors.forest} size={22} /></View> : <ChallengeArt template={item.art} size={46} />}
              <View style={styles.cardCopy}><Text style={styles.cardTitle} numberOfLines={2}>{item.title}</Text><Text style={styles.cardMeta}>{item.meta}</Text></View>
              <StatusPill label={item.pill} tone={item.tone} />
            </View>}
            {item.progress !== undefined ? <View><View style={styles.track}><View style={[styles.fill, { width: `${Math.round(item.progress * 100)}%` as `${number}%` }]} /></View><Text style={styles.cardMeta}>{item.progressText}</Text></View> : null}
            {!item.rich && (item.reward || item.people !== undefined) ? <View style={styles.chipsRow}>{item.reward ? <View style={styles.infoChip}><Heart color={colors.forest} size={13} /><Text style={styles.infoChipText}>{item.reward}</Text></View> : null}{item.people !== undefined ? <View style={styles.infoChip}><Users color={colors.forest} size={13} /><Text style={styles.infoChipText}>{item.people} taking part</Text></View> : null}</View> : null}
          </Pressable>)}
        </View>;
      })}
      {!shown.length && !loading && account ? <StatePanel title={tab === 'mine' ? 'No challenges yet' : 'Nothing to discover yet'} body="" action={<ActionButton label="Create a challenge" onPress={() => router.push('/community-challenges/new')} />} /> : null}
      {isSponsor && __DEV__ ? <Pressable accessibilityRole="button" onPress={() => router.push('/test-challenges')} style={styles.devLink}><Text style={styles.devLinkText}>Test challenges</Text></Pressable> : null}
    </ScrollView>
  </SafeAreaView>;
}

function formatCkb(shannons: string) { return (Number(shannons) / 100_000_000).toLocaleString(undefined, { maximumFractionDigits: 2 }); }
function shortDate(date: string) { return new Date(`${date}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }); }

const styles = StyleSheet.create({
  poolRow: { alignItems: 'baseline', flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 }, poolBig: { color: colors.forest, fontSize: 26, fontWeight: '900', letterSpacing: -0.8 }, poolCap: { color: colors.muted, fontSize: 12, fontWeight: '700' },
  screen: { flex: 1, backgroundColor: colors.background }, content: { paddingHorizontal: 22, paddingTop: 14, paddingBottom: 34 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 },
  action: { alignItems: 'center', backgroundColor: '#FFFFFF', borderColor: colors.border, borderRadius: 13, borderWidth: 1, flexDirection: 'row', gap: 7, minHeight: 46, paddingHorizontal: 14 },
  actionPrimary: { backgroundColor: colors.forest, borderColor: colors.forest }, actionSponsor: { backgroundColor: colors.lime, borderColor: colors.lime },
  actionText: { color: colors.forest, fontSize: 14, fontWeight: '800' }, actionPrimaryText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  dashLink: { alignItems: 'center', flexDirection: 'row', minHeight: 40 }, dashLinkText: { color: colors.forest, fontSize: 13, fontWeight: '800', textDecorationLine: 'underline' },
  codeBox: { backgroundColor: colors.sand, borderRadius: 16, marginBottom: 12, padding: 14 }, codeRow: { alignItems: 'center', flexDirection: 'row', gap: 10, marginTop: 10 },
  codeInput: { backgroundColor: colors.card, borderRadius: 12, color: colors.ink, flex: 1, fontSize: 15, minHeight: 46, paddingHorizontal: 12 }, codeError: { color: colors.danger, fontSize: 13, marginTop: 8 },
  tabs: { backgroundColor: '#E8EBE3', borderRadius: 13, flexDirection: 'row', marginTop: 4, padding: 4 }, tab: { alignItems: 'center', borderRadius: 10, flex: 1, justifyContent: 'center', minHeight: 42 },
  tabActive: { backgroundColor: colors.forest }, tabText: { color: colors.forest, fontSize: 14, textAlign: 'center', fontWeight: '800' }, tabTextActive: { color: '#FFFFFF' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 6, marginTop: 10 }, chip: { alignItems: 'center', borderColor: colors.border, borderRadius: 18, borderWidth: 1, justifyContent: 'center', minHeight: 40, paddingHorizontal: 12 },
  chipActive: { backgroundColor: colors.lime, borderColor: colors.lime }, chipText: { color: colors.ink, fontSize: 13, fontWeight: '700' }, chipTextActive: { color: colors.forest, fontWeight: '900' },
  notice: { backgroundColor: '#FFF6DD', borderRadius: 12, marginVertical: 8, padding: 12 }, noticeTitle: { color: '#5C4A12', fontSize: 13, fontWeight: '900' }, noticeLink: { color: colors.forest, fontSize: 14, fontWeight: '800', minHeight: 40, paddingTop: 10 },
  sectionLabel: { color: colors.forest, fontSize: 13, fontWeight: '900', marginBottom: 8, marginTop: 16 },
  card: { backgroundColor: '#FFFFFF', borderColor: colors.border, borderRadius: 18, borderWidth: 1, gap: 10, marginBottom: 10, padding: 14 },
  cardRow: { alignItems: 'center', flexDirection: 'row', gap: 12 }, cardCopy: { flex: 1 }, cardTitle: { color: colors.ink, fontSize: 16, fontWeight: '900' }, cardMeta: { color: '#4A5A53', fontSize: 13, lineHeight: 18, marginTop: 2 },
  personalIcon: { alignItems: 'center', backgroundColor: colors.lime, borderRadius: 14, height: 46, justifyContent: 'center', width: 46 },
  track: { backgroundColor: '#E3E8E0', borderRadius: 4, height: 8, overflow: 'hidden' }, fill: { backgroundColor: colors.forestSoft, borderRadius: 4, height: 8 },
  chipsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 }, infoChip: { alignItems: 'center', backgroundColor: '#EEF3E4', borderRadius: 12, flexDirection: 'row', gap: 6, paddingHorizontal: 10, paddingVertical: 6 }, infoChipText: { color: colors.forest, fontSize: 12, fontWeight: '700' },
  devLink: { marginTop: 22, minHeight: 44, justifyContent: 'center' }, devLinkText: { color: '#4A5A53', fontSize: 12, textDecorationLine: 'underline' },
  privacy: { color: '#4A5A53', fontSize: 12, lineHeight: 17, marginTop: 14 },
});
