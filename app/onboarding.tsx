import { Link, router } from 'expo-router';
import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, StyleSheet, Text, TextInput } from 'react-native';
import { KeyboardAwareScrollView as ScrollView } from '../src/components/keyboard';
import { SafeAreaView } from 'react-native-safe-area-context';

import { GoalPicker } from '../src/components/goal-picker';
import { ActionButton } from '../src/components/ui';
import { getProfile, saveProfile } from '../src/data/database';
import { saveDailyGoal } from '../src/data/goal';
import { setOnboarding } from '../src/data/onboarding';
import { getOrCreateLocalSubjectId } from '../src/data/session';
import { normalizeHandle, normalizeName, validateProfileInput } from '../src/domain';
import { colors } from '../src/theme';

/** Explore-first setup for a new person, and "Edit profile" for everyone else. */
export default function OnboardingRoute() {
  const [displayName, setDisplayName] = useState(''); const [handle, setHandle] = useState(''); const [goal, setGoal] = useState<number | null>(8000); const [initial, setInitial] = useState<number | null>(null); const [existingProfile, setExistingProfile] = useState(false); const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  useEffect(() => { void getOrCreateLocalSubjectId().then(getProfile).then(profile => { if (profile) { setDisplayName(profile.displayName); setHandle(profile.handle); setGoal(profile.dailyStepGoal); setExistingProfile(true); } setInitial(profile?.dailyStepGoal ?? 8000); }); }, []);
  async function save() {
    const result = validateProfileInput({ displayName: normalizeName(displayName), handle: normalizeHandle(handle), bio: '', dailyStepGoal: goal ?? 0 });
    if (!result.valid) { setError(result.errors[0]); return; }
    try {
      setBusy(true); setError(''); const subject = await getOrCreateLocalSubjectId(); const existing = await getProfile(subject);
      await saveProfile(subject, { ...result.value, bio: existing?.bio ?? '', avatarUri: existing?.avatarUri ?? null });
      await saveDailyGoal(result.value.dailyStepGoal, existing ? 'settings' : 'onboarding');
      if (existing) {
        if (router.canGoBack()) router.back();
        else router.replace('/(tabs)');
        return;
      }
      await setOnboarding({ step: 'tracking' }); router.replace('/setup-tracking');
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'Could not save your profile.'); }
    finally { setBusy(false); }
  }
  if (initial === null) return <SafeAreaView style={styles.screen} />;
  return <SafeAreaView edges={['top']} style={styles.screen}><KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.flex}><ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
    <Text style={styles.logo}>walk.</Text><Text style={styles.title}>{existingProfile ? 'Edit profile' : 'Set up your profile'}</Text>
    <Text style={styles.label}>Name</Text><TextInput accessibilityLabel="Name" autoCapitalize="words" onChangeText={setDisplayName} placeholder="Your name" placeholderTextColor={colors.muted} style={styles.input} value={displayName}/>
    <Text style={styles.label}>Handle</Text><TextInput accessibilityLabel="Handle" autoCapitalize="none" autoCorrect={false} onChangeText={setHandle} placeholder="@handle" placeholderTextColor={colors.muted} style={styles.input} value={handle}/>
    <Text style={styles.label}>Daily goal</Text>
    <GoalPicker initial={initial} onChange={setGoal} />
    {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
    <ActionButton busy={busy} disabled={!goal} label={existingProfile ? 'Save' : 'Continue'} onPress={save}/>
    {existingProfile ? null : <Link href="/auth" style={styles.link}>Have an account? Sign in</Link>}
  </ScrollView></KeyboardAvoidingView></SafeAreaView>;
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.background, flex: 1 }, flex: { flex: 1 }, content: { gap: 4, padding: 22, paddingBottom: 40, paddingTop: 15 },
  logo: { color: colors.forest, fontSize: 30, fontWeight: '900', letterSpacing: -2, marginBottom: 18 },
  title: { color: colors.ink, fontSize: 30, fontWeight: '900', letterSpacing: -1, marginBottom: 10 },
  label: { color: colors.ink, fontSize: 14, fontWeight: '800', marginBottom: 6, marginTop: 14 },
  input: { backgroundColor: '#FFFFFF', borderColor: '#E1E5DB', borderRadius: 14, borderWidth: 1, color: colors.ink, fontSize: 16, minHeight: 52, paddingHorizontal: 16 },
  error: { color: '#9B2C2C', fontSize: 14, marginVertical: 10 },
  link: { color: colors.forest, fontSize: 15, fontWeight: '800', minHeight: 48, paddingVertical: 14, textAlign: 'center', textDecorationLine: 'underline' },
});
