import { Link, router } from 'expo-router';
import { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';

import { saveProfile } from '../src/data/database';
import { getOrCreateLocalSubjectId } from '../src/data/session';
import { validateProfileInput } from '../src/domain';
import { colors, spacing } from '../src/theme';

export default function OnboardingRoute() {
  const [displayName, setDisplayName] = useState('');
  const [handle, setHandle] = useState('');
  const [goal, setGoal] = useState('8000');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  async function continueOnDevice() {
    const result = validateProfileInput({
      displayName,
      handle,
      bio: '',
      dailyStepGoal: Number(goal),
    });
    if (!result.valid) {
      setError(result.errors[0]);
      return;
    }

    setSaving(true);
    try {
      const subjectId = await getOrCreateLocalSubjectId();
      await saveProfile(subjectId, result.value);
      router.replace('/(tabs)');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not save your profile.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={styles.screen}
    >
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={styles.logo}>walk.</Text>
        <Text style={styles.eyebrow}>WELCOME</Text>
        <Text style={styles.title}>Fitness that starts with you.</Text>
        <Text style={styles.description}>
          Create a private on-device profile. You can use daily activity without a wallet or rewards.
        </Text>

        <View style={styles.form}>
          <Text style={styles.label}>Name</Text>
          <TextInput
            autoCapitalize="words"
            onChangeText={setDisplayName}
            placeholder="How should Walk address you?"
            placeholderTextColor={colors.muted}
            style={styles.input}
            value={displayName}
          />
          <Text style={styles.label}>Handle</Text>
          <TextInput
            autoCapitalize="none"
            autoCorrect={false}
            onChangeText={setHandle}
            placeholder="walker"
            placeholderTextColor={colors.muted}
            style={styles.input}
            value={handle}
          />
          <Text style={styles.label}>Daily step goal</Text>
          <TextInput
            keyboardType="number-pad"
            onChangeText={setGoal}
            placeholder="8000"
            placeholderTextColor={colors.muted}
            style={styles.input}
            value={goal}
          />
          {error !== '' && <Text style={styles.error}>{error}</Text>}
        </View>

        <TouchableOpacity disabled={saving} onPress={continueOnDevice} style={styles.button}>
          <Text style={styles.buttonText}>{saving ? 'Creating profile…' : 'Continue privately'}</Text>
        </TouchableOpacity>
        <Text style={styles.note}>
          This build creates a device-local session. Cloud sign-in is not represented as active until a production authentication backend is configured.
        </Text>
        <Link href="/auth" style={styles.sharedLink}>Use a shared Walk account</Link>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingTop: 72, paddingBottom: 48 },
  logo: { color: colors.forest, fontSize: 36, fontWeight: '900', letterSpacing: -2, marginBottom: 48 },
  eyebrow: { color: colors.moss, fontSize: 12, fontWeight: '800', letterSpacing: 2 },
  title: { color: colors.forest, fontSize: 38, fontWeight: '900', letterSpacing: -1.3, lineHeight: 42, marginTop: 10 },
  description: { color: colors.muted, fontSize: 16, lineHeight: 24, marginTop: 16 },
  form: { marginTop: 32 },
  label: { color: colors.forest, fontSize: 13, fontWeight: '700', marginBottom: 8, marginTop: 16 },
  input: { backgroundColor: colors.card, borderColor: colors.border, borderRadius: 14, borderWidth: 1, color: colors.forest, fontSize: 16, minHeight: 54, paddingHorizontal: 16 },
  error: { color: '#A13B2A', fontSize: 13, marginTop: 14 },
  button: { alignItems: 'center', backgroundColor: colors.forest, borderRadius: 16, marginTop: 28, padding: 18 },
  buttonText: { color: '#FFFFFF', fontSize: 16, fontWeight: '800' },
  note: { color: colors.muted, fontSize: 12, lineHeight: 18, marginTop: 16, textAlign: 'center' },
  sharedLink: { color: colors.forest, fontSize: 14, fontWeight: '800', marginTop: 18, textAlign: 'center' },
});
