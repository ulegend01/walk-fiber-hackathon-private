import { router } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { KeyboardAwareScrollView as ScrollView } from '../src/components/keyboard';
import { SafeAreaView } from 'react-native-safe-area-context';

import { emitDataChanged } from '../src/data/refresh';
import { authenticateSharedAccount, isSharedBackendConfigured } from '../src/api/client';
import { ActionButton } from '../src/components/ui';
import { colors } from '../src/theme';

export default function AuthRoute() {
  const [mode, setMode] = useState<'register' | 'login'>('register'); const [email, setEmail] = useState(''); const [password, setPassword] = useState(''); const [displayName, setDisplayName] = useState(''); const [handle, setHandle] = useState(''); const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const configured = isSharedBackendConfigured();
  async function submit() {
    try { setBusy(true); setError(''); await authenticateSharedAccount(mode, { email, password, ...(mode === 'register' ? { displayName, handle } : {}) }); emitDataChanged('account'); router.replace('/(tabs)/profile'); }
    catch (caught) { setError(caught instanceof Error ? caught.message : 'Could not sign in right now.'); }
    finally { setBusy(false); }
  }
  const valid = configured && email.includes('@') && password.length >= 10 && (mode === 'login' || (displayName.trim().length >= 2 && /^[a-z0-9_]{3,24}$/.test(handle.toLowerCase())));
  return <SafeAreaView edges={['top']} style={styles.screen}><KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.flex}><ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
    <Text style={styles.logo}>walk.</Text><Text style={styles.eyebrow}>ACCOUNT, WHEN YOU WANT IT</Text><Text style={styles.title}>{mode === 'register' ? 'Move together.' : 'Welcome back.'}</Text><Text style={styles.intro}>An account syncs your profile and communities. Your step history stays on this phone; shared rewards require verified activity.</Text>
    <View style={styles.toggle}>{(['register', 'login'] as const).map(value => <Pressable key={value} accessibilityRole="tab" accessibilityState={{ selected: mode === value }} onPress={() => { setMode(value); setError(''); }} style={[styles.toggleButton, mode === value && styles.toggleActive]}><Text style={[styles.toggleText, mode === value && styles.toggleTextActive]}>{value === 'register' ? 'Create account' : 'Sign in'}</Text></Pressable>)}</View>
    {!configured ? <View style={styles.notice}><Text style={styles.noticeTitle}>Shared accounts aren’t available here</Text><Text style={styles.noticeBody}>You can still use Walk privately for daily activity, goals, and free challenges.</Text></View> : null}
    {mode === 'register' ? <><TextInput accessibilityLabel="Your name" autoCapitalize="words" onChangeText={setDisplayName} placeholder="Your name" placeholderTextColor={colors.muted} style={styles.input} value={displayName}/><TextInput accessibilityLabel="Choose a handle" autoCapitalize="none" autoCorrect={false} onChangeText={setHandle} placeholder="Choose a handle" placeholderTextColor={colors.muted} style={styles.input} value={handle}/></> : null}
    <TextInput accessibilityLabel="Email address" autoCapitalize="none" keyboardType="email-address" onChangeText={setEmail} placeholder="Email address" placeholderTextColor={colors.muted} style={styles.input} value={email}/><TextInput accessibilityLabel="Password" onChangeText={setPassword} placeholder="Password · 10 characters or more" placeholderTextColor={colors.muted} secureTextEntry style={styles.input} value={password}/>
    <Text style={styles.privacy}>We use your email and password to keep your account secure. Wallets are optional, and aren’t needed for ordinary fitness features.</Text>
    {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
    <ActionButton busy={busy} disabled={!valid} label={mode === 'register' ? 'Create account' : 'Sign in'} onPress={submit}/>
    <Pressable accessibilityRole="button" onPress={() => router.back()} style={styles.back}><Text style={styles.backText}>Keep using Walk privately</Text></Pressable>
  </ScrollView></KeyboardAvoidingView></SafeAreaView>;
}

const styles = StyleSheet.create({ screen: { backgroundColor: colors.background, flex: 1 }, flex: { flex: 1 }, content: { padding: 22, paddingTop: 14, paddingBottom: 38 }, logo: { color: colors.forest, fontSize: 30, fontWeight: '900', letterSpacing: -2, marginBottom: 34 }, eyebrow: { color: colors.moss, fontSize: 10, fontWeight: '900', letterSpacing: 1.6 }, title: { color: colors.ink, fontSize: 30, fontWeight: '900', letterSpacing: -0.9, marginTop: 6 }, intro: { color: colors.muted, fontSize: 14, lineHeight: 21, marginTop: 8 }, toggle: { backgroundColor: '#E4E9E1', borderRadius: 13, flexDirection: 'row', marginTop: 22, padding: 4 }, toggleButton: { alignItems: 'center', borderRadius: 10, flex: 1, justifyContent: 'center', minHeight: 41 }, toggleActive: { backgroundColor: '#FFFEFA' }, toggleText: { color: colors.muted, fontSize: 12, fontWeight: '700' }, toggleTextActive: { color: colors.forest, fontWeight: '900' }, notice: { backgroundColor: '#F5E7BD', borderRadius: 13, marginTop: 14, padding: 13 }, noticeTitle: { color: '#624C15', fontSize: 12, fontWeight: '900' }, noticeBody: { color: '#624C15', fontSize: 11, lineHeight: 17, marginTop: 3 }, input: { backgroundColor: '#FFFEFA', borderColor: colors.border, borderRadius: 13, borderWidth: 1, color: colors.ink, fontSize: 15, marginTop: 12, minHeight: 51, paddingHorizontal: 14 }, privacy: { color: colors.muted, fontSize: 11, lineHeight: 17, marginVertical: 16 }, error: { color: colors.danger, fontSize: 12, marginBottom: 10 }, back: { alignItems: 'center', justifyContent: 'center', marginTop: 9, minHeight: 44 }, backText: { color: colors.forest, fontSize: 12, fontWeight: '900' } });
