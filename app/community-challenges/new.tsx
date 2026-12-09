import { router } from 'expo-router';
import { ArrowLeft } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { apiRequest, getSharedUser } from '../../src/api/client';
import { ART, ART_KEYS, ChallengeArt, type ArtKey } from '../../src/components/challengeArt';
import { KeyboardAwareScrollView } from '../../src/components/keyboard';
import { ActionButton, StatePanel } from '../../src/components/ui';
import { addDays, dateKey } from '../../src/domain';
import { colors } from '../../src/theme';

type Org = { id: string; name: string; role: string };

function Chips<T extends string>({ value, options, onChange }: { value: T; options: { id: T; label: string }[]; onChange: (id: T) => void }) {
  return <View style={styles.chips}>{options.map(option => <Pressable key={option.id} accessibilityRole="button" accessibilityState={{ selected: value === option.id }} onPress={() => onChange(option.id)} style={[styles.chip, value === option.id && styles.chipOn]}><Text style={[styles.chipText, value === option.id && styles.chipTextOn]}>{option.label}</Text></Pressable>)}</View>;
}

export default function NewChallenge() {
  const today = dateKey(new Date());
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [orgs, setOrgs] = useState<Org[]>([]);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [template, setTemplate] = useState<ArtKey>('summit');
  const [kind, setKind] = useState<'total' | 'days'>('total');
  const [target, setTarget] = useState('50000');
  const [dailySteps, setDailySteps] = useState('8000');
  const [start, setStart] = useState<'today' | 'tomorrow'>('today');
  const [length, setLength] = useState('7');
  const [visibility, setVisibility] = useState<'public' | 'private'>('public');
  const [participation, setParticipation] = useState<'individual' | 'community'>('individual');
  const [communityId, setCommunityId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let live = true;
    getSharedUser().then(account => {
      if (!live) return;
      setSignedIn(Boolean(account));
      if (account) apiRequest<{ communities: Org[] }>('/v1/social/overview').then(result => { if (live) { const mine = result.communities.filter(c => c.role === 'owner' || c.role === 'moderator'); setOrgs(mine); if (mine[0]) setCommunityId(mine[0].id); } }).catch(() => undefined);
    }).catch(() => { if (live) setSignedIn(false); });
    return () => { live = false; };
  }, []);

  const days = Math.max(1, Math.min(60, Number(length) || 0));
  const startsOn = start === 'today' ? today : addDays(today, 1);
  const endsOn = addDays(startsOn, days - 1);
  const rule = kind === 'total'
    ? `Reach ${Number(target || 0).toLocaleString()} steps between ${startsOn} and ${endsOn}.`
    : `Reach ${Number(dailySteps || 0).toLocaleString()} steps on ${Number(target || 0)} different days between ${startsOn} and ${endsOn}.`;

  async function create() {
    setBusy(true); setError('');
    try {
      const created = await apiRequest<{ id: string }>('/v1/free-challenges', { method: 'POST', body: JSON.stringify({
        title, description, template, kind, target: Number(target), dailySteps: kind === 'days' ? Number(dailySteps) : undefined, startsOn, endsOn, visibility, participation,
        communityId: participation === 'community' ? communityId : undefined }) });
      router.replace({ pathname: '/community-challenges/[id]', params: { id: created.id } });
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'Could not create the challenge.'); } finally { setBusy(false); }
  }

  return <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
    <KeyboardAwareScrollView contentContainerStyle={styles.content}>
      <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => router.back()} style={styles.back}><ArrowLeft color={colors.forest} size={22} /></Pressable>
      <Text style={styles.eyebrow}>FREE CHALLENGE</Text>
      <Text style={styles.heading}>Create a challenge</Text>
      <Text style={styles.intro}>For you and your friends or a community. It is free and social: progress comes from the daily totals people choose to share, and there are no money rewards.</Text>
      {signedIn === false ? <StatePanel title="Sign in to create a challenge" body="Challenges with other people need a Walk account." action={<ActionButton label="Sign in" onPress={() => router.push('/auth')} />} /> : <>
        <Text style={styles.label}>Name</Text>
        <TextInput accessibilityLabel="Challenge name" value={title} onChangeText={setTitle} maxLength={60} placeholder="Weekend 50k" placeholderTextColor={colors.muted} style={styles.input} returnKeyType="next" />
        <Text style={styles.label}>Description (optional)</Text>
        <TextInput accessibilityLabel="Description" value={description} onChangeText={setDescription} maxLength={400} multiline placeholder="What is this challenge about?" placeholderTextColor={colors.muted} style={[styles.input, { minHeight: 84, textAlignVertical: 'top' }]} />
        <Text style={styles.label}>Artwork</Text>
        <View style={styles.artRow}>{ART_KEYS.map(key => <Pressable key={key} accessibilityRole="button" accessibilityLabel={`${ART[key].label} artwork`} accessibilityState={{ selected: template === key }} onPress={() => setTemplate(key)} style={[styles.art, template === key && styles.artOn]}><ChallengeArt template={key} size={46} /><Text style={styles.artLabel}>{ART[key].label}</Text></Pressable>)}</View>
        <Text style={styles.label}>Type</Text>
        <Chips value={kind} onChange={setKind} options={[{ id: 'total', label: 'Total steps' }, { id: 'days', label: 'Days reaching a goal' }]} />
        {kind === 'days' ? <><Text style={styles.label}>Steps needed each day</Text><TextInput placeholderTextColor="#7C8A83" accessibilityLabel="Daily steps" value={dailySteps} onChangeText={setDailySteps} keyboardType="number-pad" style={styles.input} /></> : null}
        <Text style={styles.label}>{kind === 'total' ? 'Target steps' : 'Number of days to reach it'}</Text>
        <TextInput placeholderTextColor="#7C8A83" accessibilityLabel="Target" value={target} onChangeText={setTarget} keyboardType="number-pad" style={styles.input} />
        <Text style={styles.label}>Starts</Text>
        <Chips value={start} onChange={setStart} options={[{ id: 'today', label: 'Today' }, { id: 'tomorrow', label: 'Tomorrow' }]} />
        <Text style={styles.label}>Length in days (1 to 60)</Text>
        <TextInput placeholderTextColor="#7C8A83" accessibilityLabel="Length in days" value={length} onChangeText={setLength} keyboardType="number-pad" style={styles.input} />
        <Text style={styles.label}>Who can find it</Text>
        <Chips value={visibility} onChange={setVisibility} options={[{ id: 'public', label: 'Anyone' }, { id: 'private', label: 'Invite code only' }]} />
        <Text style={styles.label}>Who takes part</Text>
        <Chips value={participation} onChange={value => { setParticipation(value); if (value === 'community') setKind('total'); }} options={[{ id: 'individual', label: 'Each person alone' }, { id: 'community', label: 'A community together' }]} />
        {participation === 'community' ? orgs.length ? <><Text style={styles.label}>Community (you organise)</Text><Chips value={communityId} onChange={setCommunityId} options={orgs.map(org => ({ id: org.id, label: org.name }))} /></> : <Text style={styles.note}>You need to own or moderate a community to start a community challenge.</Text> : null}
        <View style={styles.rule}><Text style={styles.ruleTitle}>The rule people will see</Text><Text style={styles.ruleBody}>{rule}</Text><Text style={styles.ruleBody}>Challenges count whole days: the day someone joins counts in full, including steps taken earlier that day, and days before they join do not count. People who have not turned on step sharing show no progress. Self-reported, not verified.</Text></View>
        {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
        <ActionButton label="Create challenge" busy={busy} disabled={title.trim().length < 3 || (participation === 'community' && !communityId)} onPress={create} />
      </>}
    </KeyboardAwareScrollView>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  safe: { backgroundColor: colors.background, flex: 1 }, content: { padding: 20, paddingBottom: 48 }, back: { height: 44, justifyContent: 'center', width: 44 },
  eyebrow: { color: colors.moss, fontSize: 11, fontWeight: '900', letterSpacing: 1.2, marginTop: 4 }, heading: { color: colors.ink, fontSize: 28, fontWeight: '900', letterSpacing: -0.6, marginTop: 4 },
  intro: { color: colors.muted, fontSize: 14, lineHeight: 20, marginBottom: 6, marginTop: 8 },
  label: { color: colors.ink, fontSize: 13, fontWeight: '800', marginBottom: 6, marginTop: 16 },
  input: { backgroundColor: colors.card, borderColor: colors.border, borderRadius: 12, borderWidth: 1, color: colors.ink, fontSize: 16, minHeight: 48, paddingHorizontal: 14 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 }, chip: { backgroundColor: colors.card, borderColor: colors.border, borderRadius: 20, borderWidth: 1, minHeight: 44, justifyContent: 'center', paddingHorizontal: 16 },
  chipOn: { backgroundColor: colors.forest, borderColor: colors.forest }, chipText: { color: colors.ink, fontSize: 14, fontWeight: '700' }, chipTextOn: { color: '#FFFFFF' },
  artRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 }, art: { alignItems: 'center', borderColor: 'transparent', borderRadius: 16, borderWidth: 2, padding: 4 }, artOn: { borderColor: colors.forest }, artLabel: { color: colors.muted, fontSize: 11, fontWeight: '700', marginTop: 3 },
  rule: { backgroundColor: colors.sand, borderRadius: 14, marginVertical: 18, padding: 14 }, ruleTitle: { color: colors.ink, fontSize: 13, fontWeight: '900' }, ruleBody: { color: colors.ink, fontSize: 13, lineHeight: 19, marginTop: 6 },
  note: { color: colors.warning, fontSize: 13, marginTop: 8 }, error: { color: colors.danger, fontSize: 13, fontWeight: '700', marginBottom: 10 },
});
