import { router } from 'expo-router';
import { ArrowLeft } from 'lucide-react-native';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ckbText, niceDay, type Lifecycle, type RewardPool, type RewardSummary } from './campaign';
import { CoverArt } from './cover';
import { ActionButton, StatusPill } from './ui';
import { accountHref } from '../data/authPrompt';
import { rememberCampaignIntent } from '../data/campaignIntent';
import { track } from '../data/analytics';
import { colors } from '../theme';

export type PublicCampaign = {
  id: string; title: string; description: string; cover?: string; organizer?: string | null; startsOn: string; endsOn: string; claimDeadline?: string | null;
  lifecycle?: Lifecycle; rewardSummary?: RewardSummary; rewardPool?: RewardPool; targetSteps: number; rewardPerUser: string;
  milestoneMode?: 'cumulative' | 'highest' | null; milestones: { title: string; target_steps: number; reward_shannons: string }[];
};

/** What anyone can see about a public campaign without an account. Joining is the only thing that asks them to sign in, and they come straight back here afterwards. */
export function GuestCampaign({ card }: { card: PublicCampaign }) {
  const life = card.lifecycle; const pool = card.rewardPool;
  const canJoin = life?.canJoin !== false && life?.state === 'open';
  const go = (mode: 'register' | 'login') => { void rememberCampaignIntent(card.id).finally(() => { track('guest_campaign_viewed', { kind: mode }); router.push(accountHref('campaign', `/challenges/${card.id}`, mode)); }); };
  const places = pool?.known && pool.places ? (life && ['open', 'upcoming'].includes(life.state) ? `${pool.placesLeft ?? 0} of ${pool.places} places left` : `${pool.places} places`) : null;
  return <SafeAreaView edges={['top']} style={s.screen}><ScrollView contentContainerStyle={s.content}>
    <Pressable accessibilityRole="button" onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)/challenges'))} style={s.back}><ArrowLeft color={colors.forest} size={18} /><Text style={s.backText}>Challenges</Text></Pressable>
    <View style={s.hero}>
      <View style={s.row}><CoverArt cover={card.cover} size={52} /><View style={{ flex: 1 }}>{life ? <StatusPill label={life.label.toUpperCase()} tone={life.state === 'open' ? 'success' : 'warning'} /> : null}</View></View>
      <Text style={s.title}>{card.title}</Text>{card.organizer ? <Text style={s.by}>by {card.organizer}</Text> : null}
      {card.description ? <Text style={s.desc}>{card.description}</Text> : null}
      <Text style={s.poolLabel}>REWARD POOL</Text><Text adjustsFontSizeToFit numberOfLines={1} style={s.pool}>{pool?.known && pool.poolShannons ? ckbText(pool.poolShannons) : ckbText(card.rewardPerUser)}</Text>
      <Text style={s.sub}>{pool?.known ? `${pool.places} places · up to ${ckbText(pool.maxPerPerson)} each` : `${ckbText(card.rewardPerUser)} for everyone who reaches the goal`}</Text>
    </View>
    <View style={s.facts}>
      <View style={s.fact}><Text style={s.factLabel}>DATES</Text><Text style={s.factValue}>{niceDay(card.startsOn)} – {niceDay(card.endsOn)}</Text></View>
      {places ? <View style={s.fact}><Text style={s.factLabel}>PLACES</Text><Text style={s.factValue}>{places}</Text></View> : null}
    </View>
    {card.milestones.length ? <View style={s.card}><Text style={s.factLabel}>MILESTONE REWARDS</Text>{card.milestones.map((m, i) => <View key={i} style={s.ms}><View style={s.dot}><Text style={s.dotText}>{i + 1}</Text></View><Text style={s.msText}>{Number(m.target_steps).toLocaleString('en-US')} steps</Text><Text style={s.msReward}>{ckbText(m.reward_shannons)}</Text></View>)}<Text style={s.note}>{card.milestoneMode === 'cumulative' ? 'Every milestone you reach pays its own reward, once.' : 'Only the highest milestone you reach is paid.'}</Text></View> : null}
    {life && !canJoin ? <View style={s.banner}><Text style={s.bannerText}>{life.joinNote || life.label}</Text></View> : null}
    <View style={s.actions}>
      {canJoin ? <ActionButton label="Create an account to join" onPress={() => go('register')} /> : life?.state === 'upcoming' ? <ActionButton label="Create an account to be ready" onPress={() => go('register')} /> : null}
      <ActionButton label="I already have an account" tone="light" onPress={() => go('login')} />
    </View>
    <Text style={s.fine}>Test network rewards with no real-world value. You can look around without an account; one is needed only to join.</Text>
  </ScrollView></SafeAreaView>;
}

const s = StyleSheet.create({
  screen: { backgroundColor: colors.background, flex: 1 }, content: { padding: 20, paddingBottom: 40 }, back: { alignItems: 'center', flexDirection: 'row', gap: 7, minHeight: 44 }, backText: { color: colors.forest, fontSize: 13, fontWeight: '800' },
  hero: { backgroundColor: colors.forest, borderRadius: 22, marginTop: 6, padding: 20 }, row: { alignItems: 'center', flexDirection: 'row', gap: 12 },
  title: { color: '#FFFFFF', fontSize: 26, fontWeight: '900', letterSpacing: -0.6, lineHeight: 31, marginTop: 14 }, by: { color: '#B9CCC2', fontSize: 13, marginTop: 4 }, desc: { color: '#DAE4DE', fontSize: 14, lineHeight: 20, marginTop: 10 },
  poolLabel: { color: '#B9CCC2', fontSize: 10, fontWeight: '900', letterSpacing: 1.2, marginTop: 18 }, pool: { color: colors.lime, fontSize: 42, fontWeight: '900', letterSpacing: -1.4 }, sub: { color: '#DAE4DE', fontSize: 13, marginTop: 2 },
  facts: { gap: 10, marginTop: 12 }, fact: { backgroundColor: '#FFFEFA', borderColor: colors.border, borderRadius: 16, borderWidth: 1, padding: 14 }, factLabel: { color: colors.muted, fontSize: 10, fontWeight: '900', letterSpacing: 1 }, factValue: { color: colors.ink, fontSize: 15, fontWeight: '700', marginTop: 3 },
  card: { backgroundColor: '#FFFEFA', borderColor: colors.border, borderRadius: 18, borderWidth: 1, marginTop: 12, padding: 16 },
  ms: { alignItems: 'center', flexDirection: 'row', gap: 12, paddingVertical: 9 }, dot: { alignItems: 'center', backgroundColor: '#EAF0D7', borderRadius: 15, height: 30, justifyContent: 'center', width: 30 }, dotText: { color: colors.forest, fontSize: 13, fontWeight: '800' },
  msText: { color: colors.ink, flex: 1, fontSize: 15, fontWeight: '600' }, msReward: { color: colors.moss, fontSize: 15, fontWeight: '800' }, note: { color: colors.muted, fontSize: 12, marginTop: 6 },
  banner: { backgroundColor: '#F6E9C9', borderRadius: 14, marginTop: 12, padding: 14 }, bannerText: { color: '#5C3D08', fontSize: 14, fontWeight: '700' }, actions: { gap: 10, marginTop: 16 }, fine: { color: colors.muted, fontSize: 12, lineHeight: 17, marginTop: 16, textAlign: 'center' },
});
