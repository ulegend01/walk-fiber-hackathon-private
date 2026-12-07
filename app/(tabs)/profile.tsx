import { Link, useFocusEffect } from 'expo-router';
import { ChevronRight, Settings2, Trophy, WalletCards } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { clearApiToken, getSharedUser, type SharedUser } from '../../src/api/client';
import { Avatar, SectionTitle, StatePanel } from '../../src/components/ui';
import { getProfile, getVerifiedActivity } from '../../src/data/database';
import { getOrCreateLocalSubjectId } from '../../src/data/session';
import type { UserProfile } from '../../src/domain';
import { colors } from '../../src/theme';

type Stats = { total: number; best: number; goalDays: number; days: number };
export default function ProfileRoute() {
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [sharedUser, setSharedUser] = useState<SharedUser | null>(null);
  const [stats, setStats] = useState<Stats>({ total: 0, best: 0, goalDays: 0, days: 0 });
  const [loading, setLoading] = useState(false);
  const [syncError, setSyncError] = useState('');
  const refresh = useCallback(async () => {
    setLoading(true);
    setSyncError('');
    try {
      const subject = await getOrCreateLocalSubjectId();
      const localProfile = await getProfile(subject);
      setProfile(localProfile);
      if (localProfile) {
        const now = new Date(); const from = new Date(now); from.setDate(from.getDate() - 364);
        const key = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
        const rows = await getVerifiedActivity(localProfile.id, key(from), key(now));
        const total = rows.reduce((sum, row) => sum + row.steps, 0);
        setStats({ total, best: rows.reduce((max, row) => Math.max(max, row.steps), 0), goalDays: rows.filter(row => row.steps >= localProfile.dailyStepGoal).length, days: rows.filter(row => row.steps > 0).length });
      }
      const user = await getSharedUser(); setSharedUser(user);
    } catch (caught) { setSyncError(caught instanceof Error ? caught.message : 'Could not refresh your account.'); }
    finally { setLoading(false); }
  }, []);
  useFocusEffect(useCallback(() => { void refresh(); }, [refresh]));
  async function signOut() { await clearApiToken(); setSharedUser(null); }
  const achievements = [
    { title: 'First goal', body: 'Reach your daily target once', earned: stats.goalDays >= 1 },
    { title: 'A week in motion', body: 'Reach your goal on seven days', earned: stats.goalDays >= 7 },
    { title: '100K club', body: 'Walk 100,000 recorded steps', earned: stats.total >= 100000 },
  ];

  return <SafeAreaView edges={['top']} style={styles.screen}><ScrollView contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void refresh()} tintColor={colors.forest} colors={[colors.forest]} />}>
    <Text style={styles.eyebrow}>YOUR WALK</Text>
    <View style={styles.profileRow}><Avatar name={profile?.displayName ?? 'Walker'} uri={profile?.avatarUri} size={64}/><View style={styles.profileCopy}><Text style={styles.title}>{profile?.displayName ?? 'Your profile'}</Text><Text style={styles.handle}>{profile ? `@${profile.handle}` : 'Set up your profile to get started'}</Text>{profile?.bio ? <Text style={styles.handle}>{profile.bio}</Text> : null}</View></View>
    {syncError ? <Text style={styles.syncError}>{syncError}</Text> : null}
    <View style={styles.goalCard}><View><Text style={styles.goalLabel}>DAILY GOAL</Text><Text style={styles.goalValue}>{profile?.dailyStepGoal.toLocaleString() ?? '—'} steps</Text></View><Link href="/settings" asChild><Pressable accessibilityRole="button" style={styles.editGoal}><Settings2 color={colors.lime} size={17}/><Text style={styles.editText}>Settings</Text></Pressable></Link></View>

    <SectionTitle aside={<Text style={{ color: colors.muted, fontSize: 10, fontWeight: '700' }}>Last 365 days</Text>}>Personal records</SectionTitle>
    {stats.days === 0 ? <StatePanel title="Your records will grow with you" body="Your best day and totals will come from steps read on this phone. No sample activity is shown." /> : <View style={styles.recordRow}><Record label="BEST DAY" value={`${stats.best.toLocaleString()}`}/><Record label="365-DAY TOTAL" value={stats.total.toLocaleString()}/><Record label="GOAL DAYS" value={`${stats.goalDays}`}/></View>}

    <SectionTitle>Achievements</SectionTitle>
    <View style={styles.achievements}>{achievements.map(item => <View key={item.title} style={[styles.achievement, !item.earned && styles.notEarned]}><View style={[styles.badge, item.earned && styles.badgeEarned]}><Trophy color={item.earned ? colors.forest : colors.muted} size={17}/></View><View style={styles.achievementCopy}><Text style={styles.achievementTitle}>{item.title}</Text><Text style={styles.achievementBody}>{item.earned ? 'Earned from your recorded activity' : item.body}</Text></View><Text style={styles.earnedMark}>{item.earned ? '✓' : '·'}</Text></View>)}</View>

    <SectionTitle>Rewards</SectionTitle><Link href="/claims" asChild><Pressable accessibilityRole="button" style={styles.rowLink}><View style={styles.rowIcon}><WalletCards color={colors.forest} size={17}/></View><View style={styles.rowCopy}><Text style={styles.rowTitle}>Reward history</Text><Text style={styles.rowBody}>Claims and confirmed payment receipts</Text></View><ChevronRight color={colors.muted} size={18}/></Pressable></Link>

    <SectionTitle>Account</SectionTitle>
    {sharedUser ? <View style={styles.accountPanel}><Text style={styles.accountTitle}>Signed in as @{sharedUser.handle}</Text><Text style={styles.accountBody}>Your communities and shared challenge progress sync with your Walk account.</Text><Pressable accessibilityRole="button" onPress={signOut} style={styles.signOut}><Text style={styles.signOutText}>Sign out</Text></Pressable></View> : <View style={styles.accountPanel}><Text style={styles.accountTitle}>Private by default</Text><Text style={styles.accountBody}>Goals, activity history and free challenges work without an account. Sign in only when you want shared communities or reward claims.</Text><Link href="/auth" style={styles.signIn}>Create account or sign in</Link></View>}
    <Text style={styles.privacy}>Health Connect activity remains on this phone unless you choose to share verified progress for a challenge. A wallet is optional.</Text>
  </ScrollView></SafeAreaView>;
}

function Record({ label, value }: { label: string; value: string }) { return <View style={styles.record}><Text style={styles.recordValue}>{value}</Text><Text style={styles.recordLabel}>{label}</Text></View>; }
const styles = StyleSheet.create({ screen: { backgroundColor: colors.background, flex: 1 }, content: { paddingHorizontal: 22, paddingTop: 16, paddingBottom: 34 }, eyebrow: { color: colors.moss, fontSize: 10, fontWeight: '900', letterSpacing: 1.8 }, profileRow: { alignItems: 'center', flexDirection: 'row', gap: 14, marginTop: 13 }, profileCopy: { flex: 1 }, title: { color: colors.ink, fontSize: 25, fontWeight: '900', letterSpacing: -0.7 }, handle: { color: colors.muted, fontSize: 13, marginTop: 3 }, syncError: { color: colors.danger, fontSize: 11, marginTop: 10 }, goalCard: { alignItems: 'center', backgroundColor: colors.forest, borderRadius: 18, flexDirection: 'row', justifyContent: 'space-between', marginTop: 19, padding: 17 }, goalLabel: { color: colors.lime, fontSize: 9, fontWeight: '900', letterSpacing: 1.1 }, goalValue: { color: '#FFFFFF', fontSize: 21, fontWeight: '900', marginTop: 4 }, editGoal: { alignItems: 'center', flexDirection: 'row', gap: 6, minHeight: 42, paddingHorizontal: 6 }, editText: { color: '#FFFFFF', fontSize: 11, fontWeight: '800' }, recordRow: { backgroundColor: '#FFFEFA', borderColor: colors.border, borderRadius: 16, borderWidth: 1, flexDirection: 'row', justifyContent: 'space-around', paddingVertical: 16 }, record: { flex: 1 }, recordValue: { color: colors.forest, fontSize: 16, fontWeight: '900', textAlign: 'center' }, recordLabel: { color: colors.muted, fontSize: 8, fontWeight: '800', marginTop: 5, textAlign: 'center' }, achievements: { gap: 7 }, achievement: { alignItems: 'center', backgroundColor: '#FFFEFA', borderColor: colors.border, borderRadius: 14, borderWidth: 1, flexDirection: 'row', padding: 11 }, notEarned: { opacity: 0.72 }, badge: { alignItems: 'center', backgroundColor: '#E9ECE5', borderRadius: 12, height: 37, justifyContent: 'center', width: 37 }, badgeEarned: { backgroundColor: colors.lime }, achievementCopy: { flex: 1, marginLeft: 10 }, achievementTitle: { color: colors.ink, fontSize: 12, fontWeight: '900' }, achievementBody: { color: colors.muted, fontSize: 10, marginTop: 3 }, earnedMark: { color: colors.moss, fontSize: 17, fontWeight: '900', paddingHorizontal: 5 }, rowLink: { alignItems: 'center', backgroundColor: '#FFFEFA', borderColor: colors.border, borderRadius: 15, borderWidth: 1, flexDirection: 'row', padding: 12 }, rowIcon: { alignItems: 'center', backgroundColor: '#E8F0D6', borderRadius: 11, height: 36, justifyContent: 'center', width: 36 }, rowCopy: { flex: 1, marginLeft: 10 }, rowTitle: { color: colors.ink, fontSize: 13, fontWeight: '900' }, rowBody: { color: colors.muted, fontSize: 10, marginTop: 3 }, accountPanel: { backgroundColor: '#E8F0D6', borderRadius: 16, padding: 16 }, accountTitle: { color: colors.forest, fontSize: 14, fontWeight: '900' }, accountBody: { color: colors.forestSoft, fontSize: 12, lineHeight: 18, marginTop: 5 }, signIn: { color: colors.forest, fontSize: 12, fontWeight: '900', marginTop: 10 }, signOut: { alignSelf: 'flex-start', marginTop: 10, minHeight: 38, justifyContent: 'center' }, signOutText: { color: colors.danger, fontSize: 12, fontWeight: '900' }, privacy: { color: colors.muted, fontSize: 10, lineHeight: 16, marginTop: 16 } });
