import { router } from 'expo-router';
import { ArrowLeft } from 'lucide-react-native';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { apiRequest, getSharedUser } from '../src/api/client';
import { formatSteps } from '../src/components/charts';
import { emitDataChanged } from '../src/data/refresh';
import { KeyboardAwareScrollView } from '../src/components/keyboard';
import { ActionButton, Avatar, StatePanel } from '../src/components/ui';
import { addDays, dateKey, weekStart } from '../src/domain';
import { ACCOUNT_REASONS, accountHref } from '../src/data/authPrompt';
import { colors } from '../src/theme';

type Person = { requestId?: string; userId: string; displayName: string; handle: string };
type FriendsState = { friends: Person[]; incoming: Person[]; outgoing: Person[]; settings: { discoverable: boolean; friendsSeeSteps: boolean } };
type Board = { from: string; to: string; hidden: number; friendCount: number; entries: { userId: string; displayName: string; handle: string; steps: number; days: number; isYou: boolean; hasData: boolean; rank: number }[]; source: string };
type Found = { userId: string; displayName: string; handle: string; relation: 'none' | 'friends' | 'requested' | 'incoming' | 'declined' };

export default function Friends() {
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [state, setState] = useState<FriendsState | null>(null);
  const [board, setBoard] = useState<Board | null>(null);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Found[] | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const today = dateKey(new Date());

  const load = useCallback(async () => {
    const [friends, ranking] = await Promise.all([
      apiRequest<FriendsState>('/v1/friends'),
      apiRequest<Board>(`/v1/friends/leaderboard?from=${weekStart(today)}&to=${addDays(weekStart(today), 6)}`),
    ]);
    setState(friends); setBoard(ranking);
  }, [today]);

  useEffect(() => {
    let live = true;
    getSharedUser().then(account => { if (!live) return; setSignedIn(Boolean(account)); if (account) load().catch(() => { if (live) setError('Could not load friends.'); }); }).catch(() => { if (live) setSignedIn(false); });
    return () => { live = false; };
  }, [load]);

  async function run(work: () => Promise<unknown>, done?: string) {
    setError(''); setMessage('');
    try { await work(); emitDataChanged('friends'); await load(); if (done) setMessage(done); } catch (caught) { setError(caught instanceof Error ? caught.message : 'That did not work.'); }
  }
  async function search() {
    setError(''); setMessage('');
    try { setResults((await apiRequest<{ people: Found[] }>(`/v1/friends/search?q=${encodeURIComponent(query.trim().replace(/^@+/, ""))}`)).people); } catch (caught) { setError(caught instanceof Error ? caught.message : 'Search failed.'); }
  }

  return <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
    <KeyboardAwareScrollView contentContainerStyle={styles.content}>
      <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => router.back()} style={styles.back}><ArrowLeft color={colors.forest} size={22} /></Pressable>
      <Text style={styles.eyebrow}>WALK TOGETHER</Text>
      <Text style={styles.heading}>Friends</Text>
      {signedIn === false ? <StatePanel title="Add friends with a Walk account" body={ACCOUNT_REASONS.friends} action={<View style={{ gap: 10 }}><ActionButton label="Create account" onPress={() => router.push(accountHref('friends', '/friends'))} /><ActionButton label="Sign in" tone="light" onPress={() => router.push(accountHref('friends', '/friends', 'login'))} /></View>} /> : null}
      {signedIn ? <>
        <Text style={styles.label}>Find a friend by handle</Text>
        <View style={styles.searchRow}><TextInput accessibilityLabel="Friend handle" value={query} onChangeText={value => { setQuery(value); setResults(null); }} autoCapitalize="none" autoCorrect={false} placeholder="@handle (3+ letters)" placeholderTextColor={colors.muted} style={styles.input} returnKeyType="search" onSubmitEditing={search} /><ActionButton label="Search" disabled={query.trim().replace('@', '').length < 3} onPress={search} /></View>
        {results && results.length === 0 ? <Text style={styles.small}>Nobody found. People who turned off discoverability can only be found by their exact handle.</Text> : null}
        {results?.map(person => <View key={person.userId} style={styles.row}><Avatar name={person.displayName} size={38} /><View style={{ flex: 1 }}><Text style={styles.name}>{person.displayName}</Text><Text style={styles.small}>@{person.handle}</Text></View>
          {person.relation === 'none' || person.relation === 'incoming' ? <ActionButton label={person.relation === 'incoming' ? 'Accept' : 'Add'} onPress={() => run(async () => { await apiRequest('/v1/friends/requests', { method: 'POST', body: JSON.stringify({ handle: person.handle }) }); setResults(null); }, person.relation === 'incoming' ? 'You are now friends.' : 'Request sent.')} /> : <Text style={styles.small}>{person.relation === 'friends' ? 'Friends' : person.relation === 'requested' ? 'Requested' : 'Not accepted'}</Text>}</View>)}
        {message ? <Text accessibilityRole="alert" style={styles.ok}>{message}</Text> : null}
        {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}

        {state?.incoming.length ? <><Text style={styles.section}>Requests for you</Text>{state.incoming.map(person => <View key={person.userId} style={styles.row}><Avatar name={person.displayName} size={38} /><View style={{ flex: 1 }}><Text style={styles.name}>{person.displayName}</Text><Text style={styles.small}>@{person.handle}</Text></View>
          <ActionButton label="Accept" onPress={() => run(() => apiRequest(`/v1/friends/requests/${person.requestId}/respond`, { method: 'POST', body: JSON.stringify({ accept: true }) }), 'Friend added.')} />
          <ActionButton label="Decline" tone="light" onPress={() => run(() => apiRequest(`/v1/friends/requests/${person.requestId}/respond`, { method: 'POST', body: JSON.stringify({ accept: false }) }))} /></View>)}</> : null}
        {state?.outgoing.length ? <Text style={styles.small}>Waiting for a reply from {state.outgoing.map(p => `@${p.handle}`).join(', ')}.</Text> : null}

        <Text style={styles.section}>This week with friends</Text>
        {board && board.friendCount === 0 ? <StatePanel title="No friends yet" body="Add a friend by handle. Once you are friends, you can compare weekly steps and invite each other to challenges." /> : null}
        {board && board.friendCount > 0 ? <>
          {board.entries.map(entry => <View key={entry.userId} style={[styles.row, entry.isYou && styles.rowYou]} accessible accessibilityLabel={`Rank ${entry.rank}, ${entry.displayName}, ${formatSteps(entry.steps)} steps`}>
            <Text style={styles.rank}>{entry.hasData ? entry.rank : '–'}</Text><Avatar name={entry.displayName} size={34} /><View style={{ flex: 1 }}><Text style={styles.name}>{entry.displayName}{entry.isYou ? ' (you)' : ''}</Text><Text style={styles.small}>@{entry.handle} · {entry.hasData ? `${entry.days} day${entry.days === 1 ? '' : 's'} shared` : 'no data yet'}</Text></View><Text style={styles.value}>{entry.hasData ? formatSteps(entry.steps) : '—'}</Text></View>)}
          {board.hidden > 0 ? <Text style={styles.small}>{board.hidden} friend{board.hidden === 1 ? ' is' : 's are'} not shown: they have not turned on step sharing, or they do not let friends see their steps.</Text> : null}
          <Text style={styles.small}>{board.source}.</Text></> : null}

        {state?.friends.length ? <><Text style={styles.section}>Your friends</Text>{state.friends.map(person => <View key={person.userId} style={styles.row}><Avatar name={person.displayName} size={38} /><View style={{ flex: 1 }}><Text style={styles.name}>{person.displayName}</Text><Text style={styles.small}>@{person.handle}</Text></View>
          <ActionButton label="Remove" tone="light" onPress={() => run(() => apiRequest(`/v1/friends/${person.userId}`, { method: 'DELETE' }), 'Friend removed.')} /></View>)}</> : null}

        {state ? <><Text style={styles.section}>Privacy</Text>
          <View style={styles.switchRow}><View style={{ flex: 1 }}><Text style={styles.name}>Let people find me by handle</Text><Text style={styles.small}>Off: only someone who types your full handle can find you.</Text></View><Switch accessibilityLabel="Let people find me by handle" trackColor={{ true: colors.forest, false: '#C9D0C8' }} thumbColor={state.settings.discoverable ? colors.lime : '#F4F3EC'} value={state.settings.discoverable} onValueChange={value => run(() => apiRequest('/v1/friends/settings', { method: 'PUT', body: JSON.stringify({ discoverable: value }) }))} /></View>
          <View style={styles.switchRow}><View style={{ flex: 1 }}><Text style={styles.name}>Friends can see my steps</Text><Text style={styles.small}>Only applies if you also turned on step sharing in the Social tab. Friends see weekly totals, never locations.</Text></View><Switch accessibilityLabel="Friends can see my steps" trackColor={{ true: colors.forest, false: '#C9D0C8' }} thumbColor={state.settings.friendsSeeSteps ? colors.lime : '#F4F3EC'} value={state.settings.friendsSeeSteps} onValueChange={value => run(() => apiRequest('/v1/friends/settings', { method: 'PUT', body: JSON.stringify({ friendsSeeSteps: value }) }))} /></View></> : null}
      </> : null}
    </KeyboardAwareScrollView>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  safe: { backgroundColor: colors.background, flex: 1 }, content: { gap: 8, padding: 20, paddingBottom: 48 }, back: { height: 44, justifyContent: 'center', width: 44 },
  eyebrow: { color: colors.moss, fontSize: 11, fontWeight: '900', letterSpacing: 1.2 }, heading: { color: colors.ink, fontSize: 28, fontWeight: '900', letterSpacing: -0.6, marginBottom: 6 },
  label: { color: colors.ink, fontSize: 13, fontWeight: '800', marginTop: 8 }, searchRow: { alignItems: 'center', flexDirection: 'row', gap: 10 },
  input: { backgroundColor: colors.card, borderColor: colors.border, borderRadius: 12, borderWidth: 1, color: colors.ink, flex: 1, fontSize: 16, minHeight: 48, paddingHorizontal: 14 },
  section: { color: colors.ink, fontSize: 17, fontWeight: '900', marginTop: 20 }, small: { color: colors.muted, fontSize: 12, lineHeight: 17 }, ok: { color: colors.forest, fontSize: 13, fontWeight: '800' }, error: { color: colors.danger, fontSize: 13, fontWeight: '700' },
  row: { alignItems: 'center', backgroundColor: colors.card, borderRadius: 14, flexDirection: 'row', gap: 10, padding: 12 }, rowYou: { borderColor: colors.forest, borderWidth: 1.5 },
  rank: { color: colors.forest, fontSize: 16, fontWeight: '900', textAlign: 'center', width: 24 }, name: { color: colors.ink, fontSize: 14, fontWeight: '800' }, value: { color: colors.forest, fontSize: 15, fontWeight: '900' },
  switchRow: { alignItems: 'center', backgroundColor: colors.card, borderRadius: 14, flexDirection: 'row', gap: 12, padding: 14 },
});
