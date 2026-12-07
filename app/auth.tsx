import { router } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';

import { authenticateSharedAccount, isSharedBackendConfigured } from '../src/api/client';
import { colors, spacing } from '../src/theme';

export default function AuthRoute() {
  const [mode, setMode] = useState<'register' | 'login'>('register');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [handle, setHandle] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const configured = isSharedBackendConfigured();

  async function submit() {
    setBusy(true);
    setError('');
    try {
      await authenticateSharedAccount(mode, {
        email,
        password,
        ...(mode === 'register' ? { displayName, handle } : {}),
      });
      router.replace('/(tabs)/profile');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not authenticate.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={styles.logo}>walk.</Text>
        <Text style={styles.eyebrow}>SHARED WALK</Text>
        <Text style={styles.title}>{mode === 'register' ? 'Move together.' : 'Welcome back.'}</Text>
        <Text style={styles.intro}>A shared account synchronises memberships, verified leaderboards, and funded reward claims. Your Health Connect records stay excluded until device attestation succeeds.</Text>

        <View style={styles.toggle}>
          {(['register', 'login'] as const).map(value => (
            <TouchableOpacity key={value} onPress={() => setMode(value)} style={[styles.toggleButton, mode === value && styles.toggleActive]}>
              <Text style={[styles.toggleText, mode === value && styles.toggleTextActive]}>{value === 'register' ? 'Create account' : 'Sign in'}</Text>
            </TouchableOpacity>
          ))}
        </View>
        {!configured ? <Text style={styles.notice}>This APK has no public Walk API URL yet. Private fitness features remain available; shared sign-in activates in builds configured with EXPO_PUBLIC_WALK_API_URL.</Text> : null}
        {mode === 'register' ? <>
          <TextInput autoCapitalize="words" onChangeText={setDisplayName} placeholder="Display name" placeholderTextColor={colors.muted} style={styles.input} value={displayName} />
          <TextInput autoCapitalize="none" onChangeText={setHandle} placeholder="handle" placeholderTextColor={colors.muted} style={styles.input} value={handle} />
        </> : null}
        <TextInput autoCapitalize="none" keyboardType="email-address" onChangeText={setEmail} placeholder="Email" placeholderTextColor={colors.muted} style={styles.input} value={email} />
        <TextInput onChangeText={setPassword} placeholder="Password (10+ characters)" placeholderTextColor={colors.muted} secureTextEntry style={styles.input} value={password} />
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <TouchableOpacity disabled={busy || !configured} onPress={submit} style={[styles.button, (!configured || busy) && styles.disabled]}>
          <Text style={styles.buttonText}>{busy ? 'Securing account…' : mode === 'register' ? 'Create shared account' : 'Sign in'}</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={() => router.back()}><Text style={styles.back}>Keep using Walk privately</Text></TouchableOpacity>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: 48, paddingTop: 64 },
  logo: { color: colors.forest, fontSize: 34, fontWeight: '900', letterSpacing: -2, marginBottom: 42 },
  eyebrow: { color: colors.moss, fontSize: 11, fontWeight: '800', letterSpacing: 2 },
  title: { color: colors.forest, fontSize: 38, fontWeight: '900', letterSpacing: -1.2, marginTop: 8 },
  intro: { color: colors.muted, fontSize: 15, lineHeight: 23, marginTop: 14 },
  toggle: { backgroundColor: '#E4E9E1', borderRadius: 14, flexDirection: 'row', marginTop: 28, padding: 4 },
  toggleButton: { alignItems: 'center', borderRadius: 11, flex: 1, padding: 11 },
  toggleActive: { backgroundColor: colors.card },
  toggleText: { color: colors.muted, fontWeight: '700' },
  toggleTextActive: { color: colors.forest },
  notice: { backgroundColor: '#FFF4CF', borderRadius: 12, color: '#745B13', fontSize: 12, lineHeight: 18, marginTop: 16, padding: 14 },
  input: { backgroundColor: colors.card, borderColor: colors.border, borderRadius: 14, borderWidth: 1, color: colors.forest, fontSize: 16, marginTop: 14, minHeight: 54, paddingHorizontal: 16 },
  error: { color: '#A13B2A', fontSize: 13, marginTop: 12 },
  button: { alignItems: 'center', backgroundColor: colors.forest, borderRadius: 16, marginTop: 22, padding: 18 },
  disabled: { opacity: 0.45 },
  buttonText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  back: { color: colors.forest, fontWeight: '800', marginTop: 20, textAlign: 'center' },
});
