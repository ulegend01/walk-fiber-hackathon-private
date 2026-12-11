import { Link } from 'expo-router';
import { emitDataChanged, useRefreshOn } from '../../src/data/refresh';
import { useWalletStatus } from '../../src/data/walletAccess';
import { ChevronRight, Settings2, Trophy, WalletCards } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { clearApiToken, getSharedUser, type SharedUser } from '../../src/api/client';
import { Avatar, SectionTitle, StatePanel } from '../../src/components/ui';
import { ShareSheet, type ShareCardData } from '../../src/components/share-card';
import { API_URL } from '../../src/api/client';
import { getProfile } from '../../src/data/database';
import { useAchievements } from '../../src/data/useAchievements';
import { useActivity } from '../../src/data/useActivity';
import { getOrCreateLocalSubjectId } from '../../src/data/session';
import { personalRecords, type UserProfile } from '../../src/domain';
import { colors } from '../../src/theme';

export default function ProfileRoute() {
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [sharedUser, setSharedUser] = useState<SharedUser | null>(null);
  const activity = useActivity();
  const { items: achievementItems } = useAchievements(activity);
  const records = personalRecords(activity.totals, activity.goal);
  const [loading, setLoading] = useState(false);
  const [syncError, setSyncError] = useState('');
  const refresh = useCallback(async () => {
    setLoading(true);
    setSyncError('');
    try {
      const subject = await getOrCreateLocalSubjectId();
      const localProfile = await getProfile(subject);
      setProfile(localProfile);
      const user = await getSharedUser(); setSharedUser(user);
    } catch (caught) { setSyncError(caught instanceof Error ? caught.message : 'Could not refresh your account.'); }
    finally { setLoading(false); }
  }, []);
  const walletStatus = useWalletStatus();
  const walletEnabled = walletStatus.enabled;
  useRefreshOn(refresh, { topics: ['wallet', 'friends'] });
  async function signOut() { await clearApiToken(); setSharedUser(null); emitDataChanged('account'); }
  const fmtDate = (key: string) => new Date(`${key}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  const [card, setCard] = useState<ShareCardData | null>(null);
  const earnedCount = achievementItems.filter(item => item.earned).length;

  return <SafeAreaView edges={['top']} style={styles.screen}><ScrollView contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void refresh()} tintColor={colors.forest} colors={[colors.forest]} />}>
    <Text style={styles.eyebrow}>YOUR WALK</Text>
    <View style={styles.profileRow}><Avatar name={sharedUser?.displayName ?? profile?.displayName ?? 'Walker'} uri={profile?.avatarUri} size={64}/><View style={styles.profileCopy}><Text style={styles.title}>{sharedUser?.displayName ?? profile?.displayName ?? 'Your profile'}</Text><Text style={styles.handle}>{(sharedUser ?? profile) ? `@${sharedUser?.handle ?? profile?.handle}` : 'Set up your profile to get started'}</Text>{profile?.bio ? <Text style={styles.handle}>{profile.bio}</Text> : null}</View></View>
    {syncError ? <Text style={styles.syncError}>{syncError}</Text> : null}
    {walletEnabled ? <Link href="/wallet" asChild><Pressable accessibilityRole="button" style={styles.walletCard}><WalletCards color="#DDF58A" size={22} /><View style={{ flex: 1 }}><Text style={styles.walletCardTitle}>Walk Wallet</Text><Text style={styles.walletCardSub}>{walletStatus.availableShannons !== null ? `${(Number(walletStatus.availableShannons) / 1e8).toLocaleString(undefined, { maximumFractionDigits: 2 })} CKB available (testnet)` : 'Balance, rewards and history'}{walletStatus.attention ? ' · needs attention' : ''}</Text></View><ChevronRight color="#DDF58A" size={18} /></Pressable></Link> : null}
    <View style={styles.goalCard}><View><Text style={styles.goalLabel}>DAILY GOAL</Text><Text style={styles.goalValue}>{profile?.dailyStepGoal.toLocaleString() ?? '—'} steps</Text></View><Link href="/settings" asChild><Pressable accessibilityRole="button" style={styles.editGoal}><Settings2 color={colors.lime} size={17}/><Text style={styles.editText}>Settings</Text></Pressable></Link></View>
    <Link href="/feedback" asChild><Pressable accessibilityRole="button" accessibilityLabel="Send feedback" style={{ alignItems: 'center', backgroundColor: '#E6F2DA', borderRadius: 16, flexDirection: 'row', gap: 12, marginTop: 12, padding: 16 }}><View style={{ flex: 1 }}><Text style={{ color: colors.forest, fontSize: 16, fontWeight: '900' }}>Send feedback</Text><Text style={{ color: colors.muted, fontSize: 13, lineHeight: 18, marginTop: 2 }}>Something broke, confused you or is missing? Tell us. A person reads every message.</Text></View><ChevronRight color={colors.forest} size={20}/></Pressable></Link>

    <SectionTitle aside={records.coverage ? <Text style={{ color: colors.muted, fontSize: 10, fontWeight: '700' }}>{records.coverage.recordedFrom ? `steps recorded from ${fmtDate(records.coverage.recordedFrom)}` : `${records.coverage.days} days stored`}</Text> : undefined}>Personal records</SectionTitle>
    {!records.coverage ? <StatePanel title="Your records will grow with you" body="Your best day and totals come from steps Walk has read on this phone. No sample activity is shown." /> : <View style={styles.recordGrid}>
      <Record label="BEST DAY" value={records.bestDay ? records.bestDay.steps.toLocaleString() : '—'} sub={records.bestDay ? fmtDate(records.bestDay.localDate) : undefined} />
      <Record label="BEST WEEK" value={records.bestWeek ? records.bestWeek.steps.toLocaleString() : '—'} sub={records.bestWeek ? 'week of ' + fmtDate(records.bestWeek.start) : 'needs a full week'} />
      <Record label="BEST MONTH" value={records.bestMonth ? records.bestMonth.steps.toLocaleString() : '—'} sub={records.bestMonth ? records.bestMonth.month : 'needs a full month'} />
      <Record label="LONGEST STREAK" value={String(records.longestStreak)} sub="days at goal" />
      <Record label="TOTAL STEPS" value={records.totalSteps.toLocaleString()} sub="recorded in Walk" />
      <Record label="GOAL DAYS" value={String(records.goalDays)} sub="days at goal" />
    </View>}
    {records.coverage ? <Text style={styles.coverage}>Records only cover the days Walk has stored ({records.coverage.days} days, from {fmtDate(records.coverage.from)}), not your whole life.{records.coverage.emptyBeforeRecorded > 0 ? ` ${records.coverage.emptyBeforeRecorded} stored day${records.coverage.emptyBeforeRecorded === 1 ? ' has' : 's have'} no steps in Health Connect before ${records.coverage.recordedFrom ? fmtDate(records.coverage.recordedFrom) : 'now'}. That can mean you hadn’t started tracking, not that you didn’t walk.` : ''} Weeks and months count only when every day is stored.</Text> : null}

    <SectionTitle aside={<Text style={{ color: colors.muted, fontSize: 10, fontWeight: '700' }}>{earnedCount} of {achievementItems.length} earned</Text>}>Achievements</SectionTitle>
    <View style={styles.achievements}>{achievementItems.map(item => <View key={item.id} style={[styles.achievement, !item.earned && styles.notEarned]}>
      <View style={[styles.badge, item.earned && styles.badgeEarned]}><Trophy color={item.earned ? colors.forest : colors.muted} size={17}/></View>
      <View style={styles.achievementCopy}><Text style={styles.achievementTitle}>{item.title}</Text><Text style={styles.achievementBody}>{item.earned ? (item.unlockedOn ? 'Earliest known ' + fmtDate(item.unlockedOn) : 'Earned') : item.body + ' · ' + item.hint}</Text>
        {!item.earned ? <View style={styles.miniTrack}><View style={[styles.miniFill, { width: `${Math.round(item.progress * 100)}%` as `${number}%` }]} /></View> : null}</View>
      {item.earned ? <Pressable accessibilityRole="button" accessibilityLabel={`Share ${item.title}`} onPress={() => setCard({ kind: 'achievement', title: item.title, body: item.body, dateLabel: item.unlockedOn ? fmtDate(item.unlockedOn) : undefined })} hitSlop={8}><Text style={styles.earnedMark}>Share ↗</Text></Pressable> : <Text style={styles.earnedMark}>{Math.round(item.progress * 100) + '%'}</Text>}</View>)}</View>
    {API_URL ? <Pressable accessibilityRole="button" onPress={() => setCard({ kind: 'invite', link: `${API_URL}/?src=card-invite` })} style={{ alignItems: 'center', backgroundColor: colors.forest, borderRadius: 14, marginTop: 14, minHeight: 48, justifyContent: 'center' }}><Text style={{ color: '#FFFFFF', fontSize: 14, fontWeight: '800' }}>Invite a friend to Walk</Text></Pressable> : null}
    <ShareSheet visible={Boolean(card)} data={card} onClose={() => setCard(null)} />
    <Text style={styles.coverage}>Dates show the earliest day in the history Walk has stored that qualifies. If Walk only holds part of your history, the real first time may be earlier. Community, challenge and reward achievements come from your signed-in account and show no date.</Text>

    <SectionTitle>Rewards</SectionTitle><Link href="/claims" asChild><Pressable accessibilityRole="button" style={styles.rowLink}><View style={styles.rowIcon}><WalletCards color={colors.forest} size={17}/></View><View style={styles.rowCopy}><Text style={styles.rowTitle}>Reward history</Text><Text style={styles.rowBody}>Claims and confirmed payment receipts</Text></View><ChevronRight color={colors.muted} size={18}/></Pressable></Link>{walletEnabled ? <Link href="/wallet" asChild><Pressable accessibilityRole="button" style={styles.rowLink}><View style={styles.rowIcon}><WalletCards color={colors.forest} size={17}/></View><View style={styles.rowCopy}><Text style={styles.rowTitle}>Walk Wallet (testnet)</Text><Text style={styles.rowBody}>Balance, deposits, withdrawals and history</Text></View><ChevronRight color={colors.muted} size={18}/></Pressable></Link> : null}

    {sharedUser?.role === 'sponsor' ? <><SectionTitle>Sponsor</SectionTitle><Link href="/sponsor" asChild><Pressable accessibilityRole="button" style={styles.rowLink}><View style={styles.rowIcon}><WalletCards color={colors.forest} size={17}/></View><View style={styles.rowCopy}><Text style={styles.rowTitle}>Sponsor a walk</Text><Text style={styles.rowBody}>Create a funded campaign, or open the sponsor dashboard from Challenges.</Text></View><ChevronRight color={colors.forest} size={18}/></Pressable></Link></> : null}

    <SectionTitle>Account</SectionTitle>
    {sharedUser ? <View style={styles.accountPanel}><Text style={styles.accountTitle}>Signed in as @{sharedUser.handle}</Text><Text style={styles.accountBody}>Your communities and shared challenge progress sync with your Walk account.</Text><Pressable accessibilityRole="button" onPress={signOut} style={styles.signOut}><Text style={styles.signOutText}>Sign out</Text></Pressable></View> : <View style={styles.accountPanel}><Text style={styles.accountTitle}>Private by default</Text><Text style={styles.accountBody}>Goals, activity history and free challenges work without an account. Sign in only when you want shared communities or reward claims.</Text><Link href="/auth" style={styles.signIn}>Create account or sign in</Link></View>}
    <Text style={styles.privacy}>Health Connect activity remains on this phone unless you choose to share verified progress for a challenge. A wallet is optional.</Text>
  </ScrollView></SafeAreaView>;
}

function Record({ label, value, sub }: { label: string; value: string; sub?: string }) { return <View style={styles.record}><Text style={styles.recordValue}>{value}</Text><Text style={styles.recordLabel}>{label}</Text>{sub ? <Text style={styles.recordSub}>{sub}</Text> : null}</View>; }
const styles = StyleSheet.create({
  walletCard: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#153D30', borderRadius: 18, padding: 16, marginBottom: 12 },
  walletCardTitle: { color: '#FFFFFF', fontSize: 16, fontWeight: '800' },
  walletCardSub: { color: '#BFD3B8', fontSize: 13, marginTop: 2 }, screen: { backgroundColor: colors.background, flex: 1 }, content: { paddingHorizontal: 22, paddingTop: 16, paddingBottom: 34 }, eyebrow: { color: colors.moss, fontSize: 10, fontWeight: '900', letterSpacing: 1.8 }, profileRow: { alignItems: 'center', flexDirection: 'row', gap: 14, marginTop: 13 }, profileCopy: { flex: 1 }, title: { color: colors.ink, fontSize: 25, fontWeight: '900', letterSpacing: -0.7 }, handle: { color: colors.muted, fontSize: 13, marginTop: 3 }, syncError: { color: colors.danger, fontSize: 11, marginTop: 10 }, goalCard: { alignItems: 'center', backgroundColor: colors.forest, borderRadius: 18, flexDirection: 'row', justifyContent: 'space-between', marginTop: 19, padding: 17 }, goalLabel: { color: colors.lime, fontSize: 9, fontWeight: '900', letterSpacing: 1.1 }, goalValue: { color: '#FFFFFF', fontSize: 21, fontWeight: '900', marginTop: 4 }, editGoal: { alignItems: 'center', flexDirection: 'row', gap: 6, minHeight: 42, paddingHorizontal: 6 }, editText: { color: '#FFFFFF', fontSize: 11, fontWeight: '800' }, recordGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 }, coverage: { color: colors.muted, fontSize: 10, lineHeight: 15, marginTop: 8 }, recordSub: { color: colors.moss, fontSize: 9, marginTop: 2, textAlign: 'center' }, miniTrack: { backgroundColor: '#E3E8DD', borderRadius: 3, height: 4, marginTop: 6, overflow: 'hidden' }, miniFill: { backgroundColor: colors.moss, height: '100%' }, recordRow: { backgroundColor: '#FFFEFA', borderColor: colors.border, borderRadius: 16, borderWidth: 1, flexDirection: 'row', justifyContent: 'space-around', paddingVertical: 16 }, record: { backgroundColor: '#FFFEFA', borderColor: colors.border, borderRadius: 14, borderWidth: 1, flexBasis: '30%', flexGrow: 1, padding: 12 }, recordValue: { color: colors.forest, fontSize: 16, fontWeight: '900', textAlign: 'center' }, recordLabel: { color: colors.muted, fontSize: 8, fontWeight: '800', marginTop: 5, textAlign: 'center' }, achievements: { gap: 7 }, achievement: { alignItems: 'center', backgroundColor: '#FFFEFA', borderColor: colors.border, borderRadius: 14, borderWidth: 1, flexDirection: 'row', padding: 11 }, notEarned: { opacity: 0.72 }, badge: { alignItems: 'center', backgroundColor: '#E9ECE5', borderRadius: 12, height: 37, justifyContent: 'center', width: 37 }, badgeEarned: { backgroundColor: colors.lime }, achievementCopy: { flex: 1, marginLeft: 10 }, achievementTitle: { color: colors.ink, fontSize: 12, fontWeight: '900' }, achievementBody: { color: colors.muted, fontSize: 10, marginTop: 3 }, earnedMark: { color: colors.moss, fontSize: 17, fontWeight: '900', paddingHorizontal: 5 }, rowLink: { alignItems: 'center', backgroundColor: '#FFFEFA', borderColor: colors.border, borderRadius: 15, borderWidth: 1, flexDirection: 'row', padding: 12 }, rowIcon: { alignItems: 'center', backgroundColor: '#E8F0D6', borderRadius: 11, height: 36, justifyContent: 'center', width: 36 }, rowCopy: { flex: 1, marginLeft: 10 }, rowTitle: { color: colors.ink, fontSize: 13, fontWeight: '900' }, rowBody: { color: colors.muted, fontSize: 10, marginTop: 3 }, accountPanel: { backgroundColor: '#E8F0D6', borderRadius: 16, padding: 16 }, accountTitle: { color: colors.forest, fontSize: 14, fontWeight: '900' }, accountBody: { color: colors.forestSoft, fontSize: 12, lineHeight: 18, marginTop: 5 }, signIn: { color: colors.forest, fontSize: 12, fontWeight: '900', marginTop: 10 }, signOut: { alignSelf: 'flex-start', marginTop: 10, minHeight: 38, justifyContent: 'center' }, signOutText: { color: colors.danger, fontSize: 12, fontWeight: '900' }, privacy: { color: colors.muted, fontSize: 10, lineHeight: 16, marginTop: 16 } });
