import { Link, router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput } from 'react-native';
import { KeyboardAwareScrollView as ScrollView } from '../../src/components/keyboard';
import { SafeAreaView } from 'react-native-safe-area-context';

import { apiRequest, getApiToken } from '../../src/api/client';
import { ActionButton, StatePanel } from '../../src/components/ui';
import { normalizeCode } from '../../src/domain';
import { accountHref } from '../../src/data/authPrompt';
import { colors } from '../../src/theme';

type JoinedCommunity = { id: string; name: string };
export default function CommunityJoinRoute() {
  const [token, setToken] = useState(''); const [error, setError] = useState(''); const [busy, setBusy] = useState(false); const [signedIn, setSignedIn] = useState(false);
  const checkAuth = useCallback(async () => { setSignedIn(Boolean(await getApiToken())); }, []);
  useFocusEffect(useCallback(() => { void checkAuth(); }, [checkAuth]));
  async function join() {
    try {
      if (normalizeCode(token).length < 10) { setError('Paste the full invitation code you were sent.'); return; }
      setBusy(true); setError('');
      if (!(await getApiToken())) { router.push(accountHref('invitation', '/community/join')); return; }
      const community = await apiRequest<JoinedCommunity>('/v1/invitations/accept', { method: 'POST', body: JSON.stringify({ token: normalizeCode(token) }) });
      router.replace({ pathname: '/community/[id]', params: { id: community.id } });
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'That invitation could not be accepted.'); }
    finally { setBusy(false); }
  }
  return <SafeAreaView edges={['top']} style={styles.screen}><ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
    <Pressable accessibilityRole="button" onPress={() => router.back()} style={styles.back}><Text style={styles.backText}>‹  Community</Text></Pressable>
    <Text style={styles.eyebrow}>YOU’RE INVITED</Text><Text style={styles.title}>Join a community</Text><Text style={styles.intro}>Paste the invitation code from your friend. It stays separate from community creation.</Text>
    {!error && !busy ? null : error ? <StatePanel title="Invitation not accepted" body={error}/> : null}
    <TextInput accessibilityLabel="Invitation code" autoCapitalize="none" autoCorrect={false} onChangeText={setToken} placeholder="Paste invitation code" placeholderTextColor={colors.muted} style={styles.input} value={token}/>
    <ActionButton busy={busy} label="Join community" onPress={join}/>
    {!signedIn ? <Link href={accountHref('invitation', '/community/join')} style={styles.auth}>Create an account or sign in to use an invitation</Link> : null}
  </ScrollView></SafeAreaView>;
}

const styles = StyleSheet.create({ screen: { backgroundColor: colors.background, flex: 1 }, content: { padding: 22, paddingTop: 12 }, back: { alignSelf: 'flex-start', justifyContent: 'center', minHeight: 42, paddingRight: 12 }, backText: { color: colors.forest, fontSize: 14, fontWeight: '800' }, eyebrow: { color: colors.moss, fontSize: 10, fontWeight: '900', letterSpacing: 1.7, marginTop: 18 }, title: { color: colors.ink, fontSize: 29, fontWeight: '900', letterSpacing: -0.8, marginTop: 6 }, intro: { color: colors.muted, fontSize: 14, lineHeight: 21, marginTop: 7, marginBottom: 20 }, input: { backgroundColor: '#FFFEFA', borderColor: colors.border, borderRadius: 13, borderWidth: 1, color: colors.ink, fontSize: 15, minHeight: 54, marginTop: 16, paddingHorizontal: 14 }, auth: { color: colors.forest, fontSize: 12, fontWeight: '800', marginTop: 18, textAlign: 'center' } });
