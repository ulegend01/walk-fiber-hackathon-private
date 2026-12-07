import { Link, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';

import { apiRequest, getSharedUser, type SharedUser } from '../../src/api/client';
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
};

export default function ChallengesRoute() {
  const [challenges, setChallenges] = useState<LocalChallenge[]>([]);
  const [sponsored, setSponsored] = useState<SponsoredChallenge[]>([]);
  const [account, setAccount] = useState<SharedUser | null>(null);
  const [error, setError] = useState('');

  const refresh = useCallback(() => {
    void listLocalChallenges().then(setChallenges);
    void (async () => {
      const shared = await getSharedUser();
      setAccount(shared);
      if (!shared) return setSponsored([]);
      try {
        const result = await apiRequest<{ challenges: SponsoredChallenge[] }>('/v1/challenges');
        setSponsored(result.challenges);
      } catch (caught) {
        setError(caught instanceof Error ? caught.message : 'Could not load sponsored challenges.');
      }
    })();
  }, []);
  useFocusEffect(refresh);

  async function joinFree(id: string) {
    await joinLocalChallenge(id);
    refresh();
  }
  async function joinSponsored(id: string) {
    try {
      setError('');
      await apiRequest(`/v1/challenges/${id}/join`, { method: 'POST', body: '{}' });
      refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not join challenge.');
    }
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.eyebrow}>MOVE WITH PURPOSE</Text>
      <Text style={styles.title}>Challenges</Text>
      <Text style={styles.intro}>Every challenge starts with movement. Rewards are an optional layer and never make the fitness experience disappear.</Text>

      <Text style={styles.section}>Free</Text>
      {challenges.map(challenge => <View key={challenge.id} style={styles.freeCard}>
        <Text style={styles.freeBadge}>FREE · ON DEVICE</Text>
        <Text style={styles.darkTitle}>{challenge.title}</Text>
        <Text style={styles.darkBody}>{challenge.description}</Text>
        <TouchableOpacity disabled={challenge.joinedAt !== null} onPress={() => joinFree(challenge.id)} style={[styles.limeButton, challenge.joinedAt && styles.disabled]}>
          <Text style={styles.limeButtonText}>{challenge.joinedAt ? 'Joined' : 'Join challenge'}</Text>
        </TouchableOpacity>
      </View>)}

      <View style={styles.sectionRow}>
        <Text style={styles.section}>Sponsored</Text>
        {account && ['sponsor', 'admin'].includes(account.role) ? <Link href="/sponsor" style={styles.createLink}>Create</Link> : null}
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {!account ? <View style={styles.emptyCard}>
        <Text style={styles.cardTitle}>Rewards without pressure</Text>
        <Text style={styles.body}>Sign in to see genuinely funded challenges. Walk never labels an unfunded or simulated reward as available.</Text>
        <Link href="/auth" style={styles.signIn}>Sign in for sponsored challenges</Link>
      </View> : sponsored.length === 0 ? <View style={styles.emptyCard}><Text style={styles.cardTitle}>No funded challenge yet</Text><Text style={styles.body}>New sponsor challenges appear after the backend creates a real Fiber funding invoice.</Text></View> : sponsored.map(challenge => {
        const funded = challenge.funding_status === 'confirmed' && challenge.status === 'active';
        return <View key={challenge.id} style={styles.sponsorCard}>
          <View style={styles.badgeRow}><Text style={[styles.statusBadge, funded && styles.funded]}>{funded ? 'FIBER FUNDED' : 'AWAITING FUNDING'}</Text><Text style={styles.sponsorName}>{challenge.sponsor_name}</Text></View>
          <Text style={styles.cardTitle}>{challenge.title}</Text>
          <Text style={styles.body}>{challenge.description}</Text>
          <View style={styles.statsRow}><View><Text style={styles.statValue}>{challenge.target_steps.toLocaleString()}</Text><Text style={styles.statLabel}>steps</Text></View><View><Text style={styles.statValue}>{formatCkb(challenge.reward_per_user)}</Text><Text style={styles.statLabel}>CKB reward</Text></View><View><Text style={styles.statValue}>{challenge.participant_count}</Text><Text style={styles.statLabel}>joined</Text></View></View>
          <TouchableOpacity disabled={!funded} onPress={() => joinSponsored(challenge.id)} style={[styles.joinButton, !funded && styles.disabled]}><Text style={styles.joinButtonText}>{funded ? 'Join funded challenge' : 'Funding not verified'}</Text></TouchableOpacity>
          {funded ? <Link href={{ pathname: '/claims', params: { challengeId: challenge.id, title: challenge.title } }} style={styles.claimLink}>Check eligibility or claim</Link> : null}
        </View>;
      })}
      <Text style={styles.disclaimer}>Eligibility uses only server-accepted Health Connect activity with device attestation. Manual step entry cannot create a reward claim.</Text>
    </ScrollView>
  );
}

function formatCkb(shannons: string) { return (Number(shannons) / 100_000_000).toLocaleString(undefined, { maximumFractionDigits: 2 }); }

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: 110, paddingTop: 64 },
  eyebrow: { color: colors.moss, fontSize: 11, fontWeight: '800', letterSpacing: 2 },
  title: { color: colors.forest, fontSize: 38, fontWeight: '900', letterSpacing: -1.2, marginTop: 8 },
  intro: { color: colors.muted, fontSize: 15, lineHeight: 23, marginTop: 12 },
  section: { color: colors.forest, fontSize: 19, fontWeight: '800', marginBottom: 12, marginTop: 30 },
  sectionRow: { alignItems: 'baseline', flexDirection: 'row', justifyContent: 'space-between' },
  createLink: { color: colors.moss, fontSize: 14, fontWeight: '800' },
  freeCard: { backgroundColor: colors.forest, borderRadius: 24, padding: 22 },
  freeBadge: { color: colors.lime, fontSize: 10, fontWeight: '800', letterSpacing: 1.5 },
  darkTitle: { color: '#FFFFFF', fontSize: 22, fontWeight: '900', marginTop: 8 },
  darkBody: { color: '#D6E0DA', fontSize: 14, lineHeight: 21, marginTop: 8 },
  limeButton: { alignItems: 'center', backgroundColor: colors.lime, borderRadius: 12, marginTop: 20, padding: 14 },
  limeButtonText: { color: colors.forest, fontWeight: '800' },
  emptyCard: { backgroundColor: colors.card, borderColor: colors.border, borderRadius: 20, borderWidth: 1, padding: 22 },
  sponsorCard: { backgroundColor: colors.card, borderRadius: 22, marginBottom: 14, padding: 22 },
  badgeRow: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  statusBadge: { backgroundColor: '#F5E6BD', borderRadius: 20, color: '#745B13', fontSize: 9, fontWeight: '900', overflow: 'hidden', paddingHorizontal: 9, paddingVertical: 5 },
  funded: { backgroundColor: '#DCEBC1', color: colors.forest },
  sponsorName: { color: colors.muted, fontSize: 11, fontWeight: '700' },
  cardTitle: { color: colors.forest, fontSize: 21, fontWeight: '900', marginTop: 10 },
  body: { color: colors.muted, fontSize: 14, lineHeight: 21, marginTop: 8 },
  signIn: { color: colors.forest, fontSize: 14, fontWeight: '800', marginTop: 14 },
  statsRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 20 },
  statValue: { color: colors.forest, fontSize: 17, fontWeight: '900' },
  statLabel: { color: colors.muted, fontSize: 10, marginTop: 3 },
  joinButton: { alignItems: 'center', borderColor: colors.forest, borderRadius: 12, borderWidth: 1, marginTop: 20, padding: 13 },
  joinButtonText: { color: colors.forest, fontWeight: '800' },
  claimLink: { color: colors.moss, fontSize: 13, fontWeight: '800', marginTop: 15, textAlign: 'center' },
  disabled: { opacity: 0.45 },
  error: { color: '#A13B2A', fontSize: 13, marginBottom: 10 },
  disclaimer: { color: colors.muted, fontSize: 12, lineHeight: 18, marginTop: 22 },
});
