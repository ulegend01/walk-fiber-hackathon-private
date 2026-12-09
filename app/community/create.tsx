import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { KeyboardAwareScrollView as ScrollView } from '../../src/components/keyboard';
import { SafeAreaView } from 'react-native-safe-area-context';

import { apiRequest, getSharedUser } from '../../src/api/client';
import { ActionButton } from '../../src/components/ui';
import { createLocalCommunity, getProfile } from '../../src/data/database';
import { getOrCreateLocalSubjectId } from '../../src/data/session';
import { colors } from '../../src/theme';

export default function CommunityCreateRoute() {
  const [name, setName] = useState(''); const [description, setDescription] = useState('');
  const [visibility, setVisibility] = useState<'private' | 'public'>('private');
  const [busy, setBusy] = useState(false); const [error, setError] = useState('');

  async function create() {
    try {
      setBusy(true); setError('');
      const account = await getSharedUser();
      let communityId: string;
      if (account) {
        const community = await apiRequest<{ id: string }>('/v1/communities', { method: 'POST', body: JSON.stringify({ name, description, visibility }) });
        communityId = community.id;
      } else {
        const subject = await getOrCreateLocalSubjectId(); const profile = await getProfile(subject);
        if (!profile) { router.push('/onboarding'); return; }
        communityId = await createLocalCommunity(profile.id, { name, description, visibility });
      }
      router.replace({ pathname: '/community/[id]', params: { id: communityId } });
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'Could not create this community.'); }
    finally { setBusy(false); }
  }
  return <SafeAreaView edges={['top']} style={styles.screen}><ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
    <Pressable accessibilityRole="button" onPress={() => router.back()} style={styles.back}><Text style={styles.backText}>‹  Community</Text></Pressable>
    <Text style={styles.eyebrow}>A PLACE TO MOVE TOGETHER</Text><Text style={styles.title}>Create your circle</Text><Text style={styles.intro}>Choose the people who can find it. You can change the details later.</Text>
    <Text style={styles.label}>Community name</Text><TextInput accessibilityLabel="Community name" autoCapitalize="words" maxLength={60} onChangeText={setName} placeholder="Weekend walkers" placeholderTextColor={colors.muted} style={styles.input} value={name}/>
    <Text style={styles.label}>What brings everyone together?</Text><TextInput accessibilityLabel="Community description" multiline maxLength={300} onChangeText={setDescription} placeholder="A little movement and good company." placeholderTextColor={colors.muted} style={[styles.input, styles.multiline]} value={description}/>
    <Text style={styles.label}>Who can find this group?</Text>
    {(['private', 'public'] as const).map(value => <Pressable key={value} accessibilityRole="radio" accessibilityState={{ selected: visibility === value }} onPress={() => setVisibility(value)} style={[styles.option, visibility === value && styles.optionSelected]}><View style={[styles.radio, visibility === value && styles.radioSelected]}/><View style={styles.optionCopy}><Text style={styles.optionTitle}>{value === 'private' ? 'Private' : 'Public'}</Text><Text style={styles.optionBody}>{value === 'private' ? 'Only invited members can see this group.' : 'Walk members can discover and join this group.'}</Text></View></Pressable>)}
    <Text style={styles.privacy}>No step activity is shared just by creating a community. Shared rankings include only activity accepted by Walk’s verification checks.</Text>
    {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
    <ActionButton busy={busy} disabled={name.trim().length < 3} label="Create community" onPress={create}/>
  </ScrollView></SafeAreaView>;
}

const styles = StyleSheet.create({ screen: { backgroundColor: colors.background, flex: 1 }, content: { padding: 22, paddingTop: 12, paddingBottom: 40 }, back: { alignSelf: 'flex-start', justifyContent: 'center', minHeight: 42, paddingRight: 12 }, backText: { color: colors.forest, fontSize: 14, fontWeight: '800' }, eyebrow: { color: colors.moss, fontSize: 10, fontWeight: '900', letterSpacing: 1.7, marginTop: 18 }, title: { color: colors.ink, fontSize: 29, fontWeight: '900', letterSpacing: -0.8, marginTop: 6 }, intro: { color: colors.muted, fontSize: 14, lineHeight: 21, marginTop: 7 }, label: { color: colors.forest, fontSize: 12, fontWeight: '900', marginBottom: 7, marginTop: 21 }, input: { backgroundColor: '#FFFEFA', borderColor: colors.border, borderRadius: 13, borderWidth: 1, color: colors.ink, fontSize: 15, minHeight: 51, paddingHorizontal: 14 }, multiline: { minHeight: 86, paddingTop: 13, textAlignVertical: 'top' }, option: { alignItems: 'center', backgroundColor: '#FFFEFA', borderColor: colors.border, borderRadius: 14, borderWidth: 1, flexDirection: 'row', gap: 12, marginBottom: 8, padding: 14 }, optionSelected: { borderColor: colors.moss, borderWidth: 1.5 }, radio: { borderColor: colors.muted, borderRadius: 9, borderWidth: 1.5, height: 18, width: 18 }, radioSelected: { backgroundColor: colors.forest, borderColor: colors.forest }, optionCopy: { flex: 1 }, optionTitle: { color: colors.ink, fontSize: 13, fontWeight: '900' }, optionBody: { color: colors.muted, fontSize: 11, lineHeight: 16, marginTop: 3 }, privacy: { color: colors.muted, fontSize: 11, lineHeight: 17, marginVertical: 17 }, error: { color: colors.danger, fontSize: 13, marginBottom: 12 } });
