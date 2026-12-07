import { Link, useFocusEffect } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { Sparkles, Users } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';

import { apiRequest, getSharedUser, type SharedUser } from '../../src/api/client';
import { ActionButton, PageHeader, SectionTitle, StatePanel, StatusPill } from '../../src/components/ui';
import { joinLocalChallenge, listLocalChallenges, type LocalChallenge } from '../../src/data/database';
import { colors, spacing } from '../../src/theme';

type SponsoredChallenge = {
  id: string;
  title: string;
  description: string;
  target_steps: number;
  reward_per_user: string;
  budget_shannons: string;
  paid_shannons: string;
  funding_status: 'pending' | 'confirmed' | 'failed';
  status: 'draft' | 'active' | 'completed' | 'cancelled';
  sponsor_name: string;
  participant_count: number;
  sponsor_id: string;
  joined: number;
  claimed: number;
};

export default function ChallengesRoute() {
  const [challenges, setChallenges] = useState<LocalChallenge[]>([]);
  const [sponsored, setSponsored] = useState<SponsoredChallenge[]>([]);
  const [account, setAccount] = useState<SharedUser | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const refresh = useCallback(() => {
    setLoading(true);
    setError('');
    void listLocalChallenges().then(setChallenges);
    void (async () => {
      const shared = await getSharedUser();
      setAccount(shared);
      if (!shared) { setSponsored([]); setLoading(false); return; }
      try {
        const result = await apiRequest<{ challenges: SponsoredChallenge[] }>('/v1/challenges');
        setSponsored(result.challenges);
      } catch (caught) {
        setError(caught instanceof Error ? caught.message : 'Could not load sponsored challenges.');
      } finally { setLoading(false); }
    })();
  }, []);
  useFocusEffect(refresh);

  async function joinFree(id: string) {
    await joinLocalChallenge(id);
    refresh();
  }
  async function joinSponsored(id: string) {
    try {
      setBusyId(id);
      setError('');
      await apiRequest(`/v1/challenges/${id}/join`, { method: 'POST', body: '{}' });
      refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not join challenge.');
    } finally { setBusyId(null); }
  }
  async function verifyFunding(id: string) {
    try {
      setBusyId(id); setError('');
      await apiRequest(`/v1/challenges/${id}/verify-funding`, { method: 'POST', body: '{}' });
      refresh();
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'Funding could not be verified.'); }
    finally { setBusyId(null); }
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <PageHeader eyebrow="MOVE WITH PURPOSE" title="Challenges" intro="Join for the momentum. A few challenges include sponsor-funded rewards, but movement always comes first." />

      <SectionTitle>For you</SectionTitle>
      {challenges.slice(0, 1).map(challenge => <LinearGradient colors={['#174536', '#0D2E24']} end={{ x: 1, y: 1 }} key={challenge.id} style={styles.freeCard}>
        <View style={styles.freeIcon}><Sparkles color={colors.lime} size={19} /></View><Text style={styles.freeBadge}>NO REWARD · JUST MOMENTUM</Text><Text style={styles.darkTitle}>{challenge.title}</Text><Text style={styles.darkBody}>{challenge.description}</Text>
        <ActionButton disabled={challenge.joinedAt !== null} label={challenge.joinedAt ? 'You’re in' : 'Join challenge'} onPress={() => joinFree(challenge.id)} tone="lime" />
      </LinearGradient>)}

      <SectionTitle aside={account && ['sponsor', 'admin'].includes(account.role) ? <Link href="/sponsor" style={styles.createLink}>Create challenge</Link> : undefined}>With rewards</SectionTitle>
      {error ? <StatePanel title="Couldn’t refresh challenges" body={error} action={<ActionButton label="Try again" onPress={refresh} tone="light" />} /> : null}
      {loading ? <View style={styles.loading}><ActivityIndicator color={colors.forest} /><Text style={styles.body}>Finding active challenges…</Text></View> : !account ? <StatePanel title="Rewards, when you want them" body="Sign in to see confirmed sponsor challenges. Your private fitness experience stays available either way." action={<Link href="/auth" style={styles.signIn}>Sign in</Link>} /> : sponsored.length === 0 ? <StatePanel title="A quiet moment" body="There are no sponsor challenges to join right now. Free challenges remain available above." /> : sponsored.map(challenge => {
        const funded = challenge.funding_status === 'confirmed' && challenge.status === 'active';
        return <View key={challenge.id} style={styles.sponsorCard}>
          <View style={styles.badgeRow}><StatusPill label={funded ? 'REWARD READY' : 'FUNDING PENDING'} tone={funded ? 'success' : 'warning'} /><Text style={styles.sponsorName}>by {challenge.sponsor_name}</Text></View>
          <Text style={styles.cardTitle}>{challenge.title}</Text>
          <Text style={styles.body}>{challenge.description}</Text>
          <View style={styles.statsRow}><View><Text style={styles.statValue}>{challenge.target_steps.toLocaleString()}</Text><Text style={styles.statLabel}>STEP TARGET</Text></View><View><Text style={styles.statValue}>{formatCkb(challenge.reward_per_user)} CKB</Text><Text style={styles.statLabel}>PER FINISHER</Text></View><View style={styles.people}><Users color={colors.muted} size={14}/><Text style={styles.statValue}>{challenge.participant_count}</Text></View></View>
          {challenge.sponsor_id === account.id && !funded ? <ActionButton busy={busyId === challenge.id} label="Check funding status" onPress={() => verifyFunding(challenge.id)} tone="light" /> : funded && !challenge.joined ? <ActionButton busy={busyId === challenge.id} label="Join challenge" onPress={() => joinSponsored(challenge.id)} /> : funded ? <Link href={{ pathname: '/claims', params: { challengeId: challenge.id, title: challenge.title } }} style={styles.claimLink}>{challenge.claimed ? 'View reward status' : 'View progress'}  →</Link> : null}
        </View>;
      })}
      <Text style={styles.disclaimer}>Reward progress comes only from verified device activity. Manually entered steps never qualify.</Text>
    </ScrollView>
  );
}

function formatCkb(shannons: string) { return (Number(shannons) / 100_000_000).toLocaleString(undefined, { maximumFractionDigits: 2 }); }

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: 110, paddingTop: 64 },
  createLink: { color: colors.moss, fontSize: 14, fontWeight: '800' },
  freeCard: { borderRadius: 28, gap: 14, padding: 24 }, freeIcon: { alignItems: 'center', backgroundColor: '#315E4D', borderRadius: 22, height: 42, justifyContent: 'center', width: 42 },
  freeBadge: { color: colors.lime, fontSize: 10, fontWeight: '800', letterSpacing: 1.5 },
  darkTitle: { color: '#FFFFFF', fontSize: 22, fontWeight: '900', marginTop: 8 },
  darkBody: { color: '#D6E0DA', fontSize: 14, lineHeight: 21, marginTop: 8 },
  loading: { alignItems: 'center', backgroundColor: colors.card, borderRadius: 20, gap: 10, padding: 28 },
  sponsorCard: { backgroundColor: colors.card, borderRadius: 22, marginBottom: 14, padding: 22 },
  badgeRow: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  sponsorName: { color: colors.muted, fontSize: 11, fontWeight: '700' },
  cardTitle: { color: colors.forest, fontSize: 21, fontWeight: '900', marginTop: 10 },
  body: { color: colors.muted, fontSize: 14, lineHeight: 21, marginTop: 8 },
  signIn: { color: colors.forest, fontSize: 14, fontWeight: '800', marginTop: 14 },
  statsRow: { alignItems: 'flex-end', flexDirection: 'row', justifyContent: 'space-between', marginBottom: 20, marginTop: 20 }, people: { alignItems: 'center', flexDirection: 'row', gap: 5 },
  statValue: { color: colors.forest, fontSize: 17, fontWeight: '900' },
  statLabel: { color: colors.muted, fontSize: 8, fontWeight: '800', letterSpacing: 0.8, marginTop: 3 },
  claimLink: { color: colors.moss, fontSize: 13, fontWeight: '800', marginTop: 15, textAlign: 'center' },
  disabled: { opacity: 0.45 },
  disclaimer: { color: colors.muted, fontSize: 12, lineHeight: 18, marginTop: 22 },
});
