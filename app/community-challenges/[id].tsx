import { ActivityAccessNotice } from '../../src/components/healthAccess';
import { router, useLocalSearchParams } from 'expo-router';
import { ArrowLeft } from 'lucide-react-native';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, Share, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { apiRequest } from '../../src/api/client';
import { getSharing } from '../../src/data/social';
import { formatSteps } from '../../src/components/charts';
import { ChallengeArt } from '../../src/components/challengeArt';
import { KeyboardAwareScrollView } from '../../src/components/keyboard';
import { StepSourceNotice } from '../../src/components/StepSourceNotice';
import { ActionButton, Avatar, StatePanel, StatusPill } from '../../src/components/ui';
import { colors } from '../../src/theme';

export type FreeChallenge = {
  id: string; title: string; description: string; template: string; kind: 'total' | 'days'; target: number; dailySteps: number | null; startsOn: string; endsOn: string;
  visibility: 'public' | 'private'; participation: 'individual' | 'community'; communityId: string | null; state: 'upcoming' | 'active' | 'ended' | 'cancelled';
  participantCount: number; joined: boolean; createdByYou: boolean; progress: number; completed: boolean; notSharing?: number; inviteCode?: string;
  entries: { user_id: string; display_name: string; handle: string; value: number; rank: number | null; state?: 'recorded' | 'no-data-yet'; is_you: boolean; hasData: boolean }[]; source: string;
};

export function ruleText(c: Pick<FreeChallenge, 'kind' | 'target' | 'dailySteps' | 'startsOn' | 'endsOn' | 'participation'>) {
  const who = c.participation === 'community' ? 'Together, the community reaches' : 'Reach';
  return c.kind === 'total' ? `${who} ${c.target.toLocaleString()} steps between ${c.startsOn} and ${c.endsOn}.` : `Reach ${(c.dailySteps ?? 0).toLocaleString()} steps on ${c.target} different days between ${c.startsOn} and ${c.endsOn}.`;
}
export function unit(c: Pick<FreeChallenge, 'kind'>) { return c.kind === 'total' ? 'steps' : 'days'; }

export default function CommunityChallenge() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [challenge, setChallenge] = useState<FreeChallenge | null>(null);
  const [sharing, setSharing] = useState<boolean | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [friends, setFriends] = useState<{ userId: string; displayName: string; handle: string }[]>([]);
  const [invited, setInvited] = useState<string[]>([]);

  const load = useCallback(() => {
    return Promise.all([apiRequest<FreeChallenge>(`/v1/free-challenges/${id}`), getSharing().catch(() => null)])
      .then(([result, share]) => { setChallenge(result); setSharing(share ? share.enabled : null); setError(''); });
  }, [id]);
  useEffect(() => { apiRequest<{ friends: { userId: string; displayName: string; handle: string }[] }>('/v1/friends').then(r => setFriends(r.friends)).catch(() => setFriends([])); }, []);
  useEffect(() => { let live = true; load().catch(() => { if (live) setError('Could not load this challenge. It may be private or removed.'); }); return () => { live = false; }; }, [load]);

  async function act(path: string) {
    setBusy(true); setError('');
    try { await apiRequest(`/v1/free-challenges/${id}/${path}`, { method: 'POST', body: '{}' }); await load(); } catch (caught) { setError(caught instanceof Error ? caught.message : 'That did not work.'); } finally { setBusy(false); }
  }

  const fraction = challenge ? Math.min(challenge.progress / challenge.target, 1) : 0;
  return <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
    <KeyboardAwareScrollView contentContainerStyle={styles.content}>
      <ActivityAccessNotice />
      <StepSourceNotice />
      <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => router.back()} style={styles.back}><ArrowLeft color={colors.forest} size={22} /></Pressable>
      {error && !challenge ? <StatePanel title="Challenge unavailable" body={error} /> : null}
      {!challenge && !error ? <StatePanel title="Loading challenge" body="Fetching the latest progress…" /> : null}
      {challenge ? <>
        <View style={styles.top}><ChallengeArt template={challenge.template} size={64} /><View style={{ flex: 1 }}><View style={styles.pills}><StatusPill label={challenge.state.toUpperCase()} tone={challenge.state === 'active' ? 'success' : challenge.state === 'upcoming' ? 'warning' : 'neutral'} /><StatusPill label={challenge.visibility === 'private' ? 'INVITE ONLY' : 'OPEN'} /></View><Text style={styles.heading}>{challenge.title}</Text></View></View>
        {challenge.description ? <Text style={styles.body}>{challenge.description}</Text> : null}
        <Text style={styles.rule}>{ruleText(challenge)}</Text>
        <View style={styles.progress}>
          <Text style={styles.big}>{formatSteps(challenge.progress)} <Text style={styles.bigUnit}>of {formatSteps(challenge.target)} {unit(challenge)}{challenge.participation === 'community' ? ' together' : ''}</Text></Text>
          <View style={styles.track}><View style={[styles.fill, { width: `${Math.round(fraction * 100)}%` }]} /></View>
          <Text style={styles.small}>{challenge.completed ? (challenge.state === 'ended' ? 'Completed. Nicely done.' : 'Target reached.') : challenge.state === 'ended' ? 'This challenge has ended without reaching the target.' : challenge.state === 'upcoming' ? `Starts ${challenge.startsOn}.` : `${Math.round(fraction * 100)}% there. Ends ${challenge.endsOn}.`}</Text>
        </View>
        {challenge.joined && sharing === false ? <View style={styles.notice}><Text style={styles.noticeText}>Your steps are not being shared, so they cannot count here. Turn on step sharing in the Social tab to take part.</Text><ActionButton label="Open Social" tone="light" onPress={() => router.push('/community')} /></View> : null}
        {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
        {!challenge.joined && (challenge.state === 'active' || challenge.state === 'upcoming') ? <ActionButton label="Join this challenge" busy={busy} onPress={() => act('join')} /> : null}
        {challenge.inviteCode ? <View style={styles.invite}><Text style={styles.label}>Invite code</Text><Text selectable style={styles.code}>{challenge.inviteCode}</Text>
          <ActionButton label="Share invitation" tone="light" onPress={async () => { await Share.share({ message: `Join my Walk challenge “${challenge.title}”. In Walk open Challenges, choose “Join with a code” and enter ${challenge.inviteCode}.` }); }} /></View> : null}
        {challenge.joined && (challenge.state === 'active' || challenge.state === 'upcoming') ? <View style={styles.invite}><Text style={styles.label}>Invite a friend</Text>
          {friends.length ? friends.map(friend => <View key={friend.userId} style={styles.friendRow}><Text style={styles.name}>{friend.displayName} <Text style={styles.small}>@{friend.handle}</Text></Text>
            <ActionButton label={invited.includes(friend.userId) ? 'Invited' : 'Invite'} tone="light" disabled={invited.includes(friend.userId)} onPress={async () => { try { await apiRequest(`/v1/free-challenges/${id}/invite`, { method: 'POST', body: JSON.stringify({ userId: friend.userId }) }); setInvited(list => [...list, friend.userId]); } catch (caught) { setError(caught instanceof Error ? caught.message : 'Could not invite.'); } }} /></View>)
            : <><Text style={styles.small}>Add friends to invite them directly.</Text><ActionButton label="Find friends" tone="light" onPress={() => router.push('/friends')} /></>}</View> : null}
        <Text style={styles.section}>{challenge.participantCount} taking part</Text>
        {challenge.entries.length ? challenge.entries.map(entry => <View key={entry.user_id} style={[styles.row, entry.is_you && styles.rowYou]} accessible accessibilityLabel={entry.rank === null ? `${entry.display_name}, no steps shared yet` : `Rank ${entry.rank}, ${entry.display_name}, ${entry.value} ${unit(challenge)}`}>
          <Text style={styles.rank}>{entry.rank ?? '–'}</Text><Avatar name={entry.display_name} size={34} /><View style={{ flex: 1 }}><Text style={styles.name}>{entry.display_name}{entry.is_you ? ' (you)' : ''}</Text><Text style={styles.small}>@{entry.handle}</Text></View><Text style={styles.value}>{entry.rank === null ? 'no steps yet' : formatSteps(entry.value)}</Text></View>)
          : <Text style={styles.small}>Nobody taking part has shared steps yet. That is missing data, not zero steps.</Text>}
        {challenge.notSharing ? <Text style={styles.small}>{challenge.notSharing} participant{challenge.notSharing === 1 ? ' is' : 's are'} not sharing steps and not shown.</Text> : null}
        <Text style={styles.small}>Rule: whole days count. A person’s join day counts in full (including steps earlier that day); days before joining do not. {challenge.source}.</Text>
        <View style={{ height: 16 }} />
        {challenge.joined && !challenge.createdByYou && (challenge.state === 'active' || challenge.state === 'upcoming') ? <ActionButton label="Leave challenge" tone="light" busy={busy} onPress={async () => { await act('leave'); router.back(); }} /> : null}
        {challenge.createdByYou && (challenge.state === 'active' || challenge.state === 'upcoming') ? <ActionButton label="Cancel this challenge" tone="light" busy={busy} onPress={() => act('cancel')} /> : null}
      </> : null}
    </KeyboardAwareScrollView>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  safe: { backgroundColor: colors.background, flex: 1 }, content: { padding: 20, paddingBottom: 48 }, back: { height: 44, justifyContent: 'center', width: 44 },
  top: { alignItems: 'center', flexDirection: 'row', gap: 14, marginTop: 4 }, pills: { flexDirection: 'row', gap: 6 }, heading: { color: colors.ink, fontSize: 24, fontWeight: '900', letterSpacing: -0.5, marginTop: 6 },
  body: { color: colors.muted, fontSize: 14, lineHeight: 20, marginTop: 14 }, rule: { color: colors.ink, fontSize: 14, fontWeight: '700', lineHeight: 20, marginTop: 12 },
  progress: { backgroundColor: colors.forest, borderRadius: 18, marginVertical: 16, padding: 18 }, big: { color: '#FFFFFF', fontSize: 30, fontWeight: '900', letterSpacing: -0.8 }, bigUnit: { color: colors.lime, fontSize: 13, fontWeight: '800', letterSpacing: 0 },
  track: { backgroundColor: '#3C6252', borderRadius: 4, height: 8, marginTop: 12, overflow: 'hidden' }, fill: { backgroundColor: colors.lime, height: '100%' },
  small: { color: colors.muted, fontSize: 12, lineHeight: 17, marginTop: 8 }, error: { color: colors.danger, fontSize: 13, fontWeight: '700', marginVertical: 8 },
  notice: { backgroundColor: colors.sand, borderRadius: 14, marginBottom: 14, padding: 14 }, noticeText: { color: colors.ink, fontSize: 13, lineHeight: 19, marginBottom: 10 },
  invite: { backgroundColor: colors.card, borderColor: colors.border, borderRadius: 14, borderWidth: 1, marginTop: 14, padding: 14 }, label: { color: colors.muted, fontSize: 11, fontWeight: '800' }, code: { color: colors.ink, fontSize: 24, fontWeight: '900', letterSpacing: 2, marginVertical: 8 },
  friendRow: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 },
  section: { color: colors.ink, fontSize: 16, fontWeight: '900', marginTop: 20 },
  row: { alignItems: 'center', backgroundColor: colors.card, borderRadius: 14, flexDirection: 'row', gap: 10, marginTop: 8, padding: 12 }, rowYou: { borderColor: colors.forest, borderWidth: 1.5 },
  rank: { color: colors.forest, fontSize: 16, fontWeight: '900', textAlign: 'center', width: 24 }, name: { color: colors.ink, fontSize: 14, fontWeight: '800' }, value: { color: colors.forest, fontSize: 15, fontWeight: '900' },
});
