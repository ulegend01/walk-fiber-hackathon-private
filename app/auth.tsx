import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { KeyboardAwareScrollView as ScrollView } from '../src/components/keyboard';
import { SafeAreaView } from 'react-native-safe-area-context';

import { authProblem, normalizeEmail, normalizeHandle, normalizeName } from '../src/domain';
import { ACCOUNT_REASONS, safeReturnTo, type AccountReason } from '../src/data/authPrompt';
import { getProfile, saveProfile } from '../src/data/database';
import { getOrCreateLocalSubjectId } from '../src/data/session';
import { emitDataChanged } from '../src/data/refresh';
import { authenticateSharedAccount, isSharedBackendConfigured } from '../src/api/client';
import { ActionButton } from '../src/components/ui';
import { colors } from '../src/theme';

export default function AuthRoute() {
  const params = useLocalSearchParams<{ mode?: string; reason?: string; returnTo?: string }>();
  const reason = params.reason && params.reason in ACCOUNT_REASONS ? (params.reason as AccountReason) : 'general';
  const returnTo = safeReturnTo(params.returnTo);
  const [showPassword, setShowPassword] = useState(false);
  const [mode, setMode] = useState<'register' | 'login'>(params.mode === 'login' ? 'login' : 'register'); const [email, setEmail] = useState(''); const [password, setPassword] = useState(''); const [displayName, setDisplayName] = useState(''); const [handle, setHandle] = useState(''); const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const configured = isSharedBackendConfigured();
  async function submit() {
    const problem = authProblem(mode, { email, password, displayName, handle });
    if (problem) { setError(problem); return; }
    try { setBusy(true); setError(''); const user = await authenticateSharedAccount(mode, { email: normalizeEmail(email), password, ...(mode === 'register' ? { displayName: normalizeName(displayName), handle: normalizeHandle(handle) } : {}) });
      // A person who explored first keeps their local profile, goals and history untouched; a brand-new person gets a profile from their account (default goal) so Home works immediately. Nothing is shared until they turn sharing on.
      const subject = await getOrCreateLocalSubjectId();
      if (!(await getProfile(subject))) await saveProfile(subject, { displayName: user.displayName.slice(0, 40), handle: user.handle.slice(0, 20), bio: '', dailyStepGoal: 8000, avatarUri: null });
      emitDataChanged('account'); router.replace((returnTo ?? '/(tabs)') as never); }
    catch (caught) { setError(caught instanceof Error ? caught.message : 'Could not sign in right now.'); }
    finally { setBusy(false); }
  }
  const valid = configured;
  return <SafeAreaView edges={['top']} style={styles.screen}><KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.flex}><ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
    <Text style={styles.logo}>walk.</Text><Text style={styles.title}>{mode === 'register' ? 'Create your Walk account' : 'Welcome back'}</Text><Text style={styles.intro}>{mode === 'register' ? (reason === 'general' ? 'Connect with friends and communities and join challenges together. Your steps and goals stay yours.' : ACCOUNT_REASONS[reason]) : 'Sign in to pick up where you left off.'}</Text>
    <View style={styles.toggle}>{(['register', 'login'] as const).map(value => <Pressable key={value} accessibilityRole="tab" accessibilityState={{ selected: mode === value }} onPress={() => { setMode(value); setError(''); }} style={[styles.toggleButton, mode === value && styles.toggleActive]}><Text style={[styles.toggleText, mode === value && styles.toggleTextActive]}>{value === 'register' ? 'Create account' : 'Sign in'}</Text></Pressable>)}</View>
    {!configured ? <View style={styles.notice}><Text style={styles.noticeTitle}>Accounts aren’t available in this build</Text><Text style={styles.noticeBody}>Your steps, goals and personal challenges still work.</Text></View> : null}
    {mode === 'register' ? <><TextInput accessibilityLabel="Your name" autoCapitalize="words" onChangeText={setDisplayName} placeholder="Your name" placeholderTextColor={colors.muted} style={styles.input} value={displayName}/><TextInput accessibilityLabel="Choose a username" autoCapitalize="none" autoCorrect={false} onChangeText={value => { setHandle(value); setError(''); }} placeholder="Choose a username" placeholderTextColor={colors.muted} style={styles.input} value={handle}/></> : null}
    <TextInput accessibilityLabel="Email address" autoCapitalize="none" autoComplete="email" autoCorrect={false} keyboardType="email-address" onChangeText={value => { setEmail(value); setError(''); }} placeholder="Email address" placeholderTextColor={colors.muted} style={styles.input} value={email}/><View><TextInput accessibilityLabel="Password" autoCapitalize="none" autoComplete={mode === 'register' ? 'new-password' : 'current-password'} onChangeText={setPassword} placeholder="Password (10 or more characters)" placeholderTextColor={colors.muted} secureTextEntry={!showPassword} style={[styles.input, { paddingRight: 72 }]} value={password}/><Pressable accessibilityRole="button" accessibilityLabel={showPassword ? 'Hide password' : 'Show password'} onPress={() => setShowPassword(value => !value)} style={{ position: 'absolute', right: 6, top: 18, minHeight: 44, minWidth: 60, justifyContent: 'center', alignItems: 'center' }}><Text style={{ color: colors.forest, fontSize: 13, fontWeight: '800' }}>{showPassword ? 'Hide' : 'Show'}</Text></Pressable></View>{mode === 'register' && password.length > 0 && password.length < 10 ? <Text style={styles.privacy}>{10 - password.length} more character{10 - password.length === 1 ? '' : 's'} needed.</Text> : null}
    <Text style={styles.privacy}>Your email and password keep your account secure. Your step history stays on your phone unless you choose to share it.</Text>
    {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
    <ActionButton busy={busy} disabled={!valid} label={mode === 'register' ? 'Create account' : 'Sign in'} onPress={submit}/>
    <Pressable accessibilityRole="button" onPress={() => router.back()} style={styles.back}><Text style={styles.backText}>{returnTo && reason !== 'general' ? 'Not now' : 'Back'}</Text></Pressable>
  </ScrollView></KeyboardAvoidingView></SafeAreaView>;
}

const styles = StyleSheet.create({ screen: { backgroundColor: colors.background, flex: 1 }, flex: { flex: 1 }, content: { padding: 22, paddingTop: 14, paddingBottom: 38 }, logo: { color: colors.forest, fontSize: 30, fontWeight: '900', letterSpacing: -2, marginBottom: 34 }, eyebrow: { color: colors.moss, fontSize: 10, fontWeight: '900', letterSpacing: 1.6 }, title: { color: colors.ink, fontSize: 30, fontWeight: '900', letterSpacing: -0.9, marginTop: 6 }, intro: { color: colors.muted, fontSize: 14, lineHeight: 21, marginTop: 8 }, toggle: { backgroundColor: '#E4E9E1', borderRadius: 13, flexDirection: 'row', marginTop: 22, padding: 4 }, toggleButton: { alignItems: 'center', borderRadius: 10, flex: 1, justifyContent: 'center', minHeight: 41 }, toggleActive: { backgroundColor: '#FFFEFA' }, toggleText: { color: colors.muted, fontSize: 12, fontWeight: '700' }, toggleTextActive: { color: colors.forest, fontWeight: '900' }, notice: { backgroundColor: '#F5E7BD', borderRadius: 13, marginTop: 14, padding: 13 }, noticeTitle: { color: '#624C15', fontSize: 12, fontWeight: '900' }, noticeBody: { color: '#624C15', fontSize: 11, lineHeight: 17, marginTop: 3 }, input: { backgroundColor: '#FFFEFA', borderColor: colors.border, borderRadius: 13, borderWidth: 1, color: colors.ink, fontSize: 15, marginTop: 12, minHeight: 51, paddingHorizontal: 14 }, privacy: { color: colors.muted, fontSize: 11, lineHeight: 17, marginVertical: 16 }, error: { color: colors.danger, fontSize: 12, marginBottom: 10 }, back: { alignItems: 'center', justifyContent: 'center', marginTop: 9, minHeight: 44 }, backText: { color: colors.forest, fontSize: 12, fontWeight: '900' } });
