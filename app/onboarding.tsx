import { Link, router } from 'expo-router';
import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, StyleSheet, Text, TextInput } from 'react-native';
import { KeyboardAwareScrollView as ScrollView } from '../src/components/keyboard';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ActionButton } from '../src/components/ui';
import { getProfile, saveProfile } from '../src/data/database';
import { getOrCreateLocalSubjectId } from '../src/data/session';
import { validateProfileInput } from '../src/domain';
import { colors } from '../src/theme';

export default function OnboardingRoute() {
  const [displayName, setDisplayName] = useState(''); const [handle, setHandle] = useState(''); const [goal, setGoal] = useState('8000'); const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  useEffect(() => { void getOrCreateLocalSubjectId().then(getProfile).then(profile => { if (!profile) return; setDisplayName(profile.displayName); setHandle(profile.handle); setGoal(String(profile.dailyStepGoal)); }); }, []);
  async function save() {
    const result = validateProfileInput({ displayName, handle, bio: '', dailyStepGoal: Number(goal) });
    if (!result.valid) { setError(result.errors[0]); return; }
    try { setBusy(true); setError(''); const subject = await getOrCreateLocalSubjectId(); const existing = await getProfile(subject); await saveProfile(subject, { ...result.value, bio: existing?.bio ?? '', avatarUri: existing?.avatarUri ?? null }); router.replace('/(tabs)'); }
    catch (caught) { setError(caught instanceof Error ? caught.message : 'Your profile could not be saved.'); }
    finally { setBusy(false); }
  }
  return <SafeAreaView edges={['top']} style={styles.screen}><KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.flex}><ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
    <Text style={styles.logo}>walk.</Text><Text style={styles.eyebrow}>A FRESH START</Text><Text style={styles.title}>Fitness that fits your life.</Text><Text style={styles.intro}>Set up your private profile. You can track steps and use free challenges without creating an account or connecting a wallet.</Text>
    <Text style={styles.label}>Name</Text><TextInput accessibilityLabel="Name" autoCapitalize="words" onChangeText={setDisplayName} placeholder="What should we call you?" placeholderTextColor={colors.muted} style={styles.input} value={displayName}/>
    <Text style={styles.label}>Handle</Text><TextInput accessibilityLabel="Handle" autoCapitalize="none" autoCorrect={false} onChangeText={setHandle} placeholder="Choose a handle" placeholderTextColor={colors.muted} style={styles.input} value={handle}/>
    <Text style={styles.label}>Daily step goal</Text><TextInput accessibilityLabel="Daily step goal" keyboardType="number-pad" maxLength={6} onChangeText={value => setGoal(value.replace(/\D/g, ''))} placeholder="8,000" placeholderTextColor={colors.muted} style={styles.input} value={goal}/>
    <Text style={styles.factsTitle}>What to expect</Text>
    <Text style={styles.fact}>• Steps: Walk asks Android’s Health Connect for permission, then reads steps on this phone. You can say no and still use the app.</Text>
    <Text style={styles.fact}>• Sharing is off until you turn it on. Only daily totals are shared, and only with the communities and friends you choose. You can switch it off any time, which deletes what you shared.</Text>
    <Text style={styles.fact}>• Free challenges need no wallet. Some challenges are sponsored on a test network: the rewards are test tokens with no real-world value, and Walk never holds your money.</Text>
    <Text style={styles.fact}>• This is an early test version. Use Settings → Send feedback to tell us what is broken or confusing.</Text>
    {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
    <ActionButton busy={busy} disabled={displayName.trim().length < 2 || handle.trim().length < 3} label="Continue privately" onPress={save}/>
    <Link href="/auth" style={styles.link}>Have a shared account? Sign in</Link>
  </ScrollView></KeyboardAvoidingView></SafeAreaView>;
}

const styles = StyleSheet.create({ factsTitle: { color: colors.ink, fontSize: 14, fontWeight: '900', marginTop: 18 }, fact: { color: colors.muted, fontSize: 13, lineHeight: 19, marginTop: 6 }, screen: { backgroundColor: colors.background, flex: 1 }, flex: { flex: 1 }, content: { padding: 22, paddingTop: 15, paddingBottom: 40 }, logo: { color: colors.forest, fontSize: 30, fontWeight: '900', letterSpacing: -2, marginBottom: 31 }, eyebrow: { color: colors.moss, fontSize: 10, fontWeight: '900', letterSpacing: 1.7 }, title: { color: colors.ink, fontSize: 30, fontWeight: '900', letterSpacing: -0.9, lineHeight: 35, marginTop: 6 }, intro: { color: colors.muted, fontSize: 14, lineHeight: 21, marginTop: 8 }, label: { color: colors.forest, fontSize: 12, fontWeight: '900', marginBottom: 7, marginTop: 17 }, input: { backgroundColor: '#FFFEFA', borderColor: colors.border, borderRadius: 13, borderWidth: 1, color: colors.ink, fontSize: 15, minHeight: 51, paddingHorizontal: 14 }, privacy: { color: colors.muted, fontSize: 11, lineHeight: 17, marginVertical: 18 }, error: { color: colors.danger, fontSize: 12, marginBottom: 10 }, link: { color: colors.forest, fontSize: 12, fontWeight: '900', marginTop: 16, textAlign: 'center' } });
