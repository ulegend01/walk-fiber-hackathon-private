import { Link, useFocusEffect } from 'expo-router';
import { Award, ChevronRight, Users } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { apiRequest, getSharedUser, type SharedUser } from '../../src/api/client';
import { ActionButton, PageHeader, SectionTitle, StatePanel, StatusPill } from '../../src/components/ui';
import { listLocalChallenges, type LocalChallenge } from '../../src/data/database';
import { FREE_CHALLENGES } from '../../src/domain';
import { colors } from '../../src/theme';

type Phase = 'active' | 'upcoming' | 'completed' | 'funding' | 'cancelled';
type SponsoredChallenge = {
  id: string; title: string; description: string; target_steps: number; reward_per_user: string;
  budget_shannons: string; paid_shannons: string; funding_status: 'pending' | 'confirmed' | 'failed';
  status: 'draft' | 'active' | 'completed' | 'cancelled'; phase: Phase; sponsor_name: string;
  participant_count: number; joined: number; claimed: number; can_manage_funding?: boolean;
  starts_on: string; ends_on: string; verified_steps: number;
};
type Filter = 'active' | 'upcoming' | 'completed';

export default function ChallengesRoute() {
  const [freeChallenges, setFreeChallenges] = useState<LocalChallenge[]>([]);
  const [sponsored, setSponsored] = useState<SponsoredChallenge[]>([]);
  const [account, setAccount] = useState<SharedUser | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<Filter>('active');

  const refresh = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const [local, user] = await Promise.all([listLocalChallenges(), getSharedUser()]);
      setFreeChallenges(local); setAccount(user);
      if (user) {
        const result = await apiRequest<{ challenges: SponsoredChallenge[] }>('/v1/challenges');
        setSponsored(result.challenges);
      } else setSponsored([]);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Challenges could not be refreshed.');
    } finally { setLoading(false); }
  }, []);
  useFocusEffect(useCallback(() => { void refresh(); }, [refresh]));

  const results = sponsored.filter(challenge => challenge.phase === filter);
  const pendingFunding = account?.role === 'sponsor' ? sponsored.filter(challenge => challenge.phase === 'funding' && challenge.can_manage_funding) : [];
  const statusFor = (phase: Phase) => phase === 'active' ? 'IN PROGRESS' : phase === 'upcoming' ? 'COMING UP' : phase === 'completed' ? 'COMPLETED' : 'FUNDING';
  const createLink = account?.role === 'sponsor' ? <Link href="/sponsor" style={styles.createLink}>Sponsor a challenge</Link> : undefined;

  return <SafeAreaView edges={['top']} style={styles.screen}>
    <ScrollView contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void refresh()} tintColor={colors.forest} colors={[colors.forest]} />}>
      <PageHeader eyebrow="MOVE WITH PURPOSE" title="Challenges" intro="Small goals feel better together. Choose a free challenge or follow a funded one." />
      <View style={styles.filters} accessibilityRole="tablist">
        {(['active', 'upcoming', 'completed'] as const).map(value => <Pressable key={value} accessibilityRole="tab" accessibilityState={{ selected: filter === value }} onPress={() => setFilter(value)} style={[styles.filter, filter === value && styles.filterActive]}><Text style={[styles.filterText, filter === value && styles.filterTextActive]}>{value[0].toUpperCase() + value.slice(1)}</Text></Pressable>)}
      </View>

      {filter === 'active' && pendingFunding.length ? <><SectionTitle>Needs funding</SectionTitle>{pendingFunding.map(challenge => <Link key={challenge.id} href={{ pathname: '/challenges/[id]', params: { id: challenge.id } }} asChild><Pressable accessibilityRole="button" style={styles.challengeCard}><StatusPill label="WAITING FOR PAYMENT" tone="warning"/><Text style={styles.title}>{challenge.title}</Text><Text style={styles.body}>The full pool hasn’t been received. Open this challenge to check payment status.</Text></Pressable></Link>)}</> : null}

      {filter === 'active' ? <>
        <SectionTitle>Start for free</SectionTitle>
        {freeChallenges.map(challenge => <Link key={challenge.id} href={{ pathname: '/challenges/[id]', params: { id: challenge.id } }} asChild><Pressable accessibilityRole="button" style={styles.freeCard}><View style={styles.cardTop}><View style={styles.icon}><Award color={colors.forest} size={19} /></View><StatusPill label={challenge.joinedAt ? 'JOINED' : (FREE_CHALLENGES.find(item => item.id === challenge.id)?.tag ?? 'FREE').toUpperCase()} tone="success" /></View><Text style={styles.freeTitle}>{challenge.title}</Text><Text style={styles.body}>{challenge.description}</Text><View style={styles.cardFooter}><Text style={styles.goal}>{challenge.targetSteps.toLocaleString()} {FREE_CHALLENGES.find(item => item.id === challenge.id)?.unit ?? 'steps'} · {challenge.durationDays} days · free, tracked on this phone</Text><ChevronRight color={colors.forest} size={19} /></View></Pressable></Link>)}
      </> : null}

      {filter === 'active' ? <Link href="/test-challenges" asChild><Pressable accessibilityRole="button" style={styles.challengeCard}><StatusPill label="TEST CHALLENGES · DEV ONLY" tone="warning" /><Text style={styles.title}>Quick test challenges</Text><Text style={styles.body}>100 to 1,000 steps in minutes, to try the whole lifecycle. Kept separate from your real goals and achievements.</Text></Pressable></Link> : null}

      <SectionTitle aside={createLink}>With a sponsor</SectionTitle>
      {error ? <StatePanel title="Couldn’t load challenges" body={error} action={<ActionButton label="Try again" onPress={refresh} tone="light" />} /> : loading && sponsored.length === 0 ? <StatePanel title="Finding your next challenge" body="Refreshing activity and reward details…" /> : !account ? <StatePanel title="Walk on your terms" body="Free challenges are ready on this phone. Sign in to see sponsor rewards and shared progress." /> : results.length === 0 ? <StatePanel title={filter === 'active' ? 'A clear path ahead' : filter === 'upcoming' ? 'Nothing scheduled yet' : 'Your history is ready'} body={filter === 'active' ? 'There are no funded challenges in progress right now.' : filter === 'upcoming' ? 'New sponsor challenges will appear here before they begin.' : 'Completed funded challenges will show up here.'} /> : results.map(challenge => <Link key={challenge.id} href={{ pathname: '/challenges/[id]', params: { id: challenge.id } }} asChild><Pressable accessibilityRole="button" style={styles.challengeCard}>
        <View style={styles.cardTop}><StatusPill label={statusFor(challenge.phase)} tone={challenge.phase === 'active' ? 'success' : challenge.phase === 'upcoming' ? 'warning' : 'neutral'} /><Text style={styles.sponsor}>by {challenge.sponsor_name}</Text></View>
        <Text style={styles.title}>{challenge.title}</Text><Text style={styles.body}>{challenge.description}</Text>
        <View style={styles.stats}><View><Text style={styles.statValue}>{Number(challenge.target_steps).toLocaleString()}</Text><Text style={styles.statLabel}>STEP GOAL</Text></View><View><Text style={styles.statValue}>{formatCkb(challenge.budget_shannons)} CKB</Text><Text style={styles.statLabel}>REWARD POOL</Text></View><View style={styles.participants}><Users color={colors.muted} size={15}/><Text style={styles.statValue}>{challenge.participant_count}</Text></View></View>
        <View style={styles.cardFooter}><Text style={styles.goal}>{shortDate(challenge.starts_on)} — {shortDate(challenge.ends_on)}</Text><ChevronRight color={colors.forest} size={19} /></View>
      </Pressable></Link>)}
      <Text style={styles.privacy}>Reward progress uses shared activity only after device verification. Steps entered by hand never qualify.</Text>
    </ScrollView>
  </SafeAreaView>;
}

function formatCkb(shannons: string) { return (Number(shannons) / 100_000_000).toLocaleString(undefined, { maximumFractionDigits: 2 }); }
function shortDate(date: string) { return new Date(`${date}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }); }

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background }, content: { paddingHorizontal: 22, paddingTop: 14, paddingBottom: 34 },
  filters: { backgroundColor: '#E8EBE3', borderRadius: 13, flexDirection: 'row', padding: 4 }, filter: { alignItems: 'center', borderRadius: 10, flex: 1, justifyContent: 'center', minHeight: 38 }, filterActive: { backgroundColor: '#FFFEFA' }, filterText: { color: colors.muted, fontSize: 12, fontWeight: '800' }, filterTextActive: { color: colors.forest },
  createLink: { color: colors.forest, fontSize: 12, fontWeight: '800' }, freeCard: { backgroundColor: colors.forest, borderRadius: 19, marginBottom: 10, padding: 18 }, cardTop: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }, icon: { alignItems: 'center', backgroundColor: colors.lime, borderRadius: 14, height: 37, justifyContent: 'center', width: 37 }, freeTitle: { color: '#FFFFFF', fontSize: 19, fontWeight: '900', marginTop: 14 }, body: { color: colors.muted, fontSize: 13, lineHeight: 19, marginTop: 6 },
  challengeCard: { backgroundColor: '#FFFEFA', borderColor: colors.border, borderRadius: 18, borderWidth: 1, marginBottom: 10, padding: 17 }, sponsor: { color: colors.muted, fontSize: 11, fontWeight: '700' }, title: { color: colors.ink, fontSize: 18, fontWeight: '900', marginTop: 10 }, stats: { alignItems: 'center', borderBottomColor: colors.border, borderBottomWidth: 1, flexDirection: 'row', justifyContent: 'space-between', marginTop: 15, paddingBottom: 13 }, statValue: { color: colors.forest, fontSize: 14, fontWeight: '900' }, statLabel: { color: colors.muted, fontSize: 9, fontWeight: '800', marginTop: 3 }, participants: { alignItems: 'center', flexDirection: 'row', gap: 5 }, cardFooter: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginTop: 12 }, goal: { color: colors.muted, fontSize: 11, fontWeight: '700' }, privacy: { color: colors.muted, fontSize: 11, lineHeight: 17, marginTop: 16 },
});
