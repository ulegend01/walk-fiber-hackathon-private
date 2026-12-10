import { Link, router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { KeyboardAwareScrollView as ScrollView } from '../src/components/keyboard';
import { SafeAreaView } from 'react-native-safe-area-context';

import { apiRequest, getApiToken, saveApiToken } from '../src/api/client';
import { HealthAccessPanel } from '../src/components/healthAccess';
import { ActionButton, StatePanel } from '../src/components/ui';
import { getProfile, saveProfile } from '../src/data/database';
import { getOrCreateLocalSubjectId } from '../src/data/session';
import { useActivity } from '../src/data/useActivity';
import { useWalletEnabled } from '../src/data/walletAccess';
import type { UserProfile } from '../src/domain';
import { colors } from '../src/theme';

export default function SettingsRoute() {
  const activity = useActivity();
  const walletEnabled = useWalletEnabled();
  const [profile, setProfile] = useState<UserProfile | null>(null); const [goal, setGoal] = useState('8000'); const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [saved, setSaved] = useState(false);
  const [currentPassword, setCurrentPassword] = useState(''); const [newPassword, setNewPassword] = useState(''); const [pwBusy, setPwBusy] = useState(false); const [pwMessage, setPwMessage] = useState(''); const [pwError, setPwError] = useState(''); const [signedIn, setSignedIn] = useState(false);
  useEffect(() => { void getApiToken().then(token => setSignedIn(Boolean(token))); }, []);
  async function changePassword() {
    setPwError(''); setPwMessage('');
    if (newPassword.length < 10 || newPassword.length > 128) { setPwError('Choose a new password of 10 to 128 characters.'); return; }
    try {
      setPwBusy(true);
      const result = await apiRequest<{ token: string }>('/v1/account/password', { method: 'POST', body: JSON.stringify({ currentPassword, newPassword }) });
      await saveApiToken(result.token);
      setCurrentPassword(''); setNewPassword('');
      setPwMessage('Password changed. Every other device and browser has been signed out.');
    } catch (caught) { setPwError(caught instanceof Error ? caught.message : 'Could not change your password.'); }
    finally { setPwBusy(false); }
  }
  useEffect(() => { void getOrCreateLocalSubjectId().then(getProfile).then(value => { setProfile(value); if (value) setGoal(String(value.dailyStepGoal)); }); }, []);
  async function updateGoal() {
    if (!profile) return;
    const amount = Number(goal);
    if (!Number.isInteger(amount) || amount < 1000 || amount > 100000) { setError('Choose a daily goal between 1,000 and 100,000 steps.'); return; }
    try { setBusy(true); setError(''); await saveProfile(profile.authSubjectId, { ...profile, dailyStepGoal: amount }); setProfile({ ...profile, dailyStepGoal: amount }); setSaved(true); }
    catch (caught) { setError(caught instanceof Error ? caught.message : 'Could not save your goal.'); }
    finally { setBusy(false); }
  }
  return <SafeAreaView edges={['top']} style={styles.screen}><ScrollView contentContainerStyle={styles.content}>
    <Pressable accessibilityRole="button" onPress={() => router.back()} style={styles.back}><Text style={styles.backText}>‹  Profile</Text></Pressable>
    <Text style={styles.eyebrow}>SETTINGS</Text><Text style={styles.title}>Make Walk yours.</Text><Text style={styles.intro}>Keep your goals and privacy settings in your hands.</Text>
    <View style={styles.panel}><Text style={styles.panelTitle}>Daily step goal</Text><Text style={styles.body}>A personal target for your Today screen. Changing it does not change reward requirements.</Text><View style={styles.goalRow}><TextInput placeholderTextColor="#7C8A83" accessibilityLabel="Daily step goal" keyboardType="number-pad" maxLength={6} onChangeText={value => { setGoal(value.replace(/\D/g, '')); setSaved(false); }} style={styles.input} value={goal}/><Text style={styles.steps}>steps</Text></View>{error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : saved ? <Text style={styles.success}>Goal saved.</Text> : null}<ActionButton busy={busy} disabled={!profile || goal === String(profile.dailyStepGoal)} label="Save goal" onPress={updateGoal}/></View>
    <View style={styles.panel}><Text style={styles.panelTitle}>Health Connect</Text><HealthAccessPanel activity={activity} /><Text style={styles.actionHint}>You can change this any time in Android Settings → Health Connect → App permissions → Walk.</Text></View>
    <View style={styles.panel}><Text style={styles.panelTitle}>Your account</Text><Text style={styles.body}>Create an account for friends and communities. Your steps, goals and free challenges work without one.</Text><Link href="/onboarding" style={styles.link}>Edit your name and handle</Link>{signedIn ? null : <Link href="/auth" style={styles.link}>Sign in or create an account</Link>}</View>
    {signedIn ? <View style={styles.panel}><Text style={styles.panelTitle}>Change password</Text><Text style={styles.body}>Changing your password signs out every other device and browser. Never type your password into a link or share it with anyone.</Text><TextInput placeholderTextColor="#7C8A83" accessibilityLabel="Current password" autoCapitalize="none" autoComplete="current-password" onChangeText={setCurrentPassword} placeholder="Current password" secureTextEntry style={styles.input} value={currentPassword}/><TextInput placeholderTextColor="#7C8A83" accessibilityLabel="New password" autoCapitalize="none" autoComplete="new-password" onChangeText={setNewPassword} placeholder="New password (10+ characters)" secureTextEntry style={styles.input} value={newPassword}/>{pwError ? <Text accessibilityRole="alert" style={styles.error}>{pwError}</Text> : pwMessage ? <Text style={styles.success}>{pwMessage}</Text> : null}<ActionButton busy={pwBusy} disabled={!currentPassword || !newPassword} label="Change password" onPress={changePassword}/></View> : null}
    <View style={styles.panel}><Text style={styles.panelTitle}>Usage statistics</Text><Text style={styles.body}>Walk counts which screens are opened and whether syncing fails, tied to a random install code. It never includes your steps, health records, location, passwords or payment details, and it helps the team fix problems.</Text></View><View style={styles.panel}><Text style={styles.panelTitle}>Social privacy</Text><Text style={styles.body}>Step sharing for communities and friends is off until you turn it on in the Social tab. It shares daily totals only, and switching it off deletes what you shared. Friend visibility and discoverability are in Friends.</Text><Link href="/friends" style={styles.link}>Open friends and privacy</Link></View>
    {walletEnabled ? <View style={styles.panel}><Text style={styles.panelTitle}>Walk Wallet (testnet)</Text><Text style={styles.body}>Optional. Holds test CKB for rewards and campaigns. Walk holds the funds, so this is a custodial test wallet.</Text><ActionButton label="Open wallet" onPress={() => router.push('/wallet')} /></View> : null}
    <View style={styles.panel}><Text style={styles.panelTitle}>Feedback</Text><Text style={styles.body}>This is an early test version. Tell us what broke, what confused you, or what you wish it did.</Text><Link href="/feedback" style={styles.link}>Send feedback</Link></View>
    <StatePanel title="Wallets are optional" body="You never need a wallet for daily goals, activity history, communities, or free challenges. Walk asks for a payout invoice only when a funded reward is ready." />
  </ScrollView></SafeAreaView>;
}

const styles = StyleSheet.create({ screen: { backgroundColor: colors.background, flex: 1 }, content: { padding: 22, paddingTop: 12, paddingBottom: 36 }, back: { alignSelf: 'flex-start', justifyContent: 'center', minHeight: 42, paddingRight: 12 }, backText: { color: colors.forest, fontSize: 14, fontWeight: '800' }, eyebrow: { color: colors.moss, fontSize: 10, fontWeight: '900', letterSpacing: 1.7, marginTop: 18 }, title: { color: colors.ink, fontSize: 29, fontWeight: '900', letterSpacing: -0.8, marginTop: 6 }, intro: { color: colors.muted, fontSize: 14, lineHeight: 21, marginTop: 7, marginBottom: 19 }, panel: { backgroundColor: '#FFFEFA', borderColor: colors.border, borderRadius: 17, borderWidth: 1, marginBottom: 11, padding: 16 }, panelTitle: { color: colors.ink, fontSize: 15, fontWeight: '900' }, body: { color: colors.muted, fontSize: 12, lineHeight: 18, marginTop: 6 }, goalRow: { alignItems: 'center', flexDirection: 'row', gap: 9, marginTop: 13 }, input: { backgroundColor: colors.background, borderColor: colors.border, borderRadius: 12, borderWidth: 1, color: colors.ink, flex: 1, fontSize: 16, fontWeight: '800', minHeight: 48, paddingHorizontal: 13 }, steps: { color: colors.muted, fontSize: 12, fontWeight: '700' }, error: { color: colors.danger, fontSize: 12, marginBottom: 9, marginTop: 9 }, success: { color: colors.forest, fontSize: 12, fontWeight: '800', marginVertical: 9 }, actionHint: { color: colors.forest, fontSize: 11, fontWeight: '700', lineHeight: 17, marginTop: 11 }, link: { color: colors.forest, fontSize: 12, fontWeight: '900', marginTop: 12 } });
