import { Link, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';

import { clearApiToken, getSharedUser, type SharedUser } from '../../src/api/client';
import { getProfile } from '../../src/data/database';
import { getOrCreateLocalSubjectId } from '../../src/data/session';
import type { UserProfile } from '../../src/domain';
import { colors, spacing } from '../../src/theme';

export default function ProfileRoute() {
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [sharedUser, setSharedUser] = useState<SharedUser | null>(null);
  useFocusEffect(useCallback(() => {
    void getOrCreateLocalSubjectId().then(getProfile).then(setProfile);
    void getSharedUser().then(setSharedUser);
  }, []));

  async function signOut() {
    await clearApiToken();
    setSharedUser(null);
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.eyebrow}>YOUR WALK</Text>
      <Text style={styles.title}>{profile?.displayName ?? 'Profile'}</Text>
      <Text style={styles.handle}>{profile ? `@${profile.handle}` : 'Loading…'}</Text>
      <View style={styles.card}>
        <Text style={styles.label}>DAILY GOAL</Text>
        <Text style={styles.value}>{profile?.dailyStepGoal.toLocaleString() ?? '—'} steps</Text>
        <Text style={styles.body}>This profile and local session are stored on this device. Health data remains on-device.</Text>
      </View>
      <Link href="/onboarding" style={styles.link}>Edit profile</Link>
      <View style={styles.sharedCard}>
        <Text style={styles.cardTitle}>Shared account</Text>
        {sharedUser ? <>
          <Text style={styles.body}>Signed in as @{sharedUser.handle}. Communities, invitations, verified leaderboards, and claims can synchronise through the Walk backend.</Text>
          <TouchableOpacity onPress={signOut}><Text style={styles.signOut}>Sign out of shared account</Text></TouchableOpacity>
        </> : <>
          <Text style={styles.body}>Private activity works without an account. Sign in when you want shared communities or funded rewards.</Text>
          <Link href="/auth" style={styles.signIn}>Create account or sign in</Link>
        </>}
      </View>
      <View style={styles.walletCard}>
        <Text style={styles.cardTitle}>Wallet optional</Text>
        <Text style={styles.body}>Walk does not require a wallet for activity, goals, streaks, communities, or free challenges. Reward claims will request one only when a funded reward is available.</Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingTop: 64 },
  eyebrow: { color: colors.moss, fontSize: 11, fontWeight: '800', letterSpacing: 2 },
  title: { color: colors.forest, fontSize: 36, fontWeight: '900', marginTop: 8 },
  handle: { color: colors.muted, fontSize: 15, marginTop: 4 },
  card: { backgroundColor: colors.forest, borderRadius: 24, marginTop: 28, padding: 24 },
  walletCard: { backgroundColor: colors.card, borderRadius: 20, marginTop: 20, padding: 22 },
  sharedCard: { backgroundColor: '#E7F0D0', borderRadius: 20, marginTop: 20, padding: 22 },
  label: { color: colors.lime, fontSize: 11, fontWeight: '800', letterSpacing: 1.4 },
  value: { color: '#FFFFFF', fontSize: 27, fontWeight: '900', marginTop: 8 },
  cardTitle: { color: colors.forest, fontSize: 19, fontWeight: '800' },
  body: { color: colors.muted, fontSize: 14, lineHeight: 22, marginTop: 10 },
  link: { color: colors.forest, fontSize: 14, fontWeight: '800', marginTop: 18, textAlign: 'center' },
  signIn: { color: colors.forest, fontSize: 14, fontWeight: '800', marginTop: 14 },
  signOut: { color: '#8B3425', fontSize: 13, fontWeight: '800', marginTop: 14 },
});
