import Constants from 'expo-constants';
import { router } from 'expo-router';
import { ArrowLeft } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { apiRequest, getSharedUser } from '../src/api/client';
import { KeyboardAwareScrollView } from '../src/components/keyboard';
import { ActionButton, StatePanel } from '../src/components/ui';
import { colors } from '../src/theme';

const CATEGORIES = [{ id: 'bug', label: 'Something broke' }, { id: 'confusing', label: 'Confusing' }, { id: 'idea', label: 'Idea' }, { id: 'other', label: 'Other' }] as const;

export default function Feedback() {
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]['id']>('bug');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { getSharedUser().then(account => setSignedIn(Boolean(account))).catch(() => setSignedIn(false)); }, []);

  async function send() {
    setBusy(true); setError('');
    try { await apiRequest('/v1/feedback', { method: 'POST', body: JSON.stringify({ category, message, appVersion: Constants.expoConfig?.version ?? '', screen: 'feedback' }) }); setDone(true); setMessage(''); }
    catch (caught) { setError(caught instanceof Error ? caught.message : 'Could not send feedback.'); } finally { setBusy(false); }
  }

  return <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
    <KeyboardAwareScrollView contentContainerStyle={styles.content}>
      <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => router.back()} style={styles.back}><ArrowLeft color={colors.forest} size={22} /></Pressable>
      <Text style={styles.eyebrow}>EARLY TEST VERSION</Text>
      <Text style={styles.heading}>Send feedback</Text>
      <Text style={styles.intro}>Tell us what broke, what confused you, or what you wish Walk did. We receive your message and the app version. We do not attach your steps, location or contacts.</Text>
      {signedIn === false ? <StatePanel title="Sign in to send feedback" body="Feedback is tied to your Walk account so we can follow up and limit spam." action={<ActionButton label="Sign in" onPress={() => router.push('/auth')} />} /> : null}
      {signedIn ? done ? <StatePanel title="Thank you" body="Your feedback was received." action={<ActionButton label="Done" onPress={() => router.back()} />} /> : <>
        <View style={styles.chips}>{CATEGORIES.map(item => <Pressable key={item.id} accessibilityRole="button" accessibilityState={{ selected: category === item.id }} onPress={() => setCategory(item.id)} style={[styles.chip, category === item.id && styles.chipOn]}><Text style={[styles.chipText, category === item.id && styles.chipTextOn]}>{item.label}</Text></Pressable>)}</View>
        <TextInput accessibilityLabel="Your feedback" value={message} onChangeText={setMessage} multiline maxLength={1500} placeholder="What happened? What did you expect?" placeholderTextColor={colors.muted} style={styles.input} />
        <Text style={styles.count}>{message.length} / 1500</Text>
        {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
        <ActionButton label="Send feedback" busy={busy} disabled={message.trim().length < 5} onPress={send} />
      </> : null}
    </KeyboardAwareScrollView>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  safe: { backgroundColor: colors.background, flex: 1 }, content: { gap: 10, padding: 20, paddingBottom: 48 }, back: { height: 44, justifyContent: 'center', width: 44 },
  eyebrow: { color: colors.moss, fontSize: 11, fontWeight: '900', letterSpacing: 1.2 }, heading: { color: colors.ink, fontSize: 28, fontWeight: '900', letterSpacing: -0.6 }, intro: { color: colors.muted, fontSize: 14, lineHeight: 20 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 }, chip: { backgroundColor: colors.card, borderColor: colors.border, borderRadius: 20, borderWidth: 1, minHeight: 44, justifyContent: 'center', paddingHorizontal: 16 },
  chipOn: { backgroundColor: colors.forest, borderColor: colors.forest }, chipText: { color: colors.ink, fontSize: 14, fontWeight: '700' }, chipTextOn: { color: '#FFFFFF' },
  input: { backgroundColor: colors.card, borderColor: colors.border, borderRadius: 12, borderWidth: 1, color: colors.ink, fontSize: 16, minHeight: 140, padding: 14, textAlignVertical: 'top' }, count: { color: colors.muted, fontSize: 11, textAlign: 'right' }, error: { color: colors.danger, fontSize: 13, fontWeight: '700' },
});
