import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';

import { apiRequest } from '../api/client';
import { getSharing, relinkToCurrentAccount, setSharing, type SharingState } from '../data/social';
import type { ActivityState } from '../data/useActivity';
import { addDays, weekStart } from '../domain';
import { colors } from '../theme';
import { formatSteps } from './charts';
import { Avatar, StatePanel } from './ui';

/** Opt-in switch. Off by default; turning it off deletes the totals already shared. Explains which account this phone's history is linked to. */
export function SharingPanel({ activity, onChange, onState }: { activity: ActivityState; onChange?: () => void; onState?: (state: SharingState) => void }) {
  const [state, setState] = useState<SharingState | null>(null);
  const [busy, setBusy] = useState(false);
  const [learn, setLearn] = useState(false);
  useEffect(() => { if (state) onState?.(state); }, [state]); // eslint-disable-line react-hooks/exhaustive-deps
  const [error, setError] = useState('');
  useEffect(() => { let live = true; void getSharing().then(next => { if (live) setState(next); }).catch(() => { if (live) setError('Could not check your sharing setting.'); }); return () => { live = false; }; }, []);
  async function run(work: () => Promise<SharingState | void>) {
    setBusy(true); setError('');
    try { const next = await work(); setState(next ?? (await getSharing())); onChange?.(); }
    catch (caught) { setError(caught instanceof Error ? caught.message : 'Could not change sharing. Nothing was changed.'); }
    finally { setBusy(false); }
  }
  const blocked = state?.device === 'linked-elsewhere';
  const [askAccess, setAskAccess] = useState(false);
  // The saved preference and the real sharing status are different things: sharing is only effective while Walk can read steps.
  const canRead = activity.access === 'granted';
  const active = Boolean(state?.enabled) && !blocked && canRead;
  const paused = Boolean(state?.enabled) && !blocked && !canRead && activity.access !== 'unknown';
  return <View style={styles.panel}>
    <View style={styles.panelRow}>
      <View style={styles.panelCopy}>
        <Text style={styles.panelTitle}>Share my daily steps</Text>
        <Text style={styles.panelBody}>{blocked ? 'Paused on this account: this phone’s steps belong to another Walk account.' : paused ? 'Paused: Walk cannot read your steps, so nothing new is shared. Your earlier shared totals stay. Allow step access, then turn sharing back on.' : active ? 'On: members of your communities see your daily totals. Social only, never used for rewards.' : 'Off: nobody sees your steps, so you are not counted in community totals or rankings. Turning it on shares only daily totals; turning it off deletes them.'}</Text>
      </View>
      <Switch accessibilityLabel="Share my daily steps with my communities" disabled={busy || state === null || Boolean(blocked)} value={active} onValueChange={value => { if (value && !canRead) { setAskAccess(true); return; } void run(() => setSharing(value, activity.totals, activity.today)); }} trackColor={{ true: colors.forest, false: '#C9D0C8' }} thumbColor={active ? colors.lime : '#F4F3EC'} />
    </View>
    {askAccess && !blocked && !canRead ? <View style={styles.notice}>
      <Text style={styles.noticeTitleText}>Connect your activity</Text>
      <Text style={styles.noticeText}>{activity.access === 'unavailable' ? 'Health Connect is not available on this phone, so Walk cannot read your steps to share them.' : 'Allow Walk to read your steps so you can contribute to community goals, join challenges and share your progress with friends. You stay in control of what is shared.'}</Text>
      {activity.access !== 'unavailable' ? <Pressable accessibilityRole="button" disabled={activity.requesting} onPress={() => void (activity.requestDenied ? activity.openSettings() : activity.refresh(true))} style={styles.noticeButton}><Text style={styles.noticeButtonText}>{activity.requestDenied ? 'Open Health Connect settings' : 'Connect Health Connect'}</Text></Pressable> : null}
      {activity.permissionError ? <Text style={styles.noticeText}>{activity.permissionError}</Text> : null}
      <Pressable accessibilityRole="button" onPress={() => setAskAccess(false)} style={styles.noticeLink}><Text style={styles.noticeLinkText}>Not now</Text></Pressable>
    </View> : null}
    {blocked ? <View style={styles.notice}>
      <Text style={styles.noticeText}>This phone’s activity is connected to {state?.linkedHandle ? `@${state.linkedHandle}` : 'another Walk account'}.</Text>
      <Pressable accessibilityRole="button" onPress={() => setLearn(value => !value)} style={styles.noticeLink}><Text style={styles.noticeLinkText}>{learn ? 'Hide details' : 'Learn more'}</Text></Pressable>
      {learn ? <View>
        <Text style={styles.noticeText}>{'• Why another account can’t share it: one phone’s steps count for one account at a time, so nobody can be counted twice.'}</Text>
        <Text style={styles.noticeText}>{'• Sharing is not the same as ownership: turning sharing off only hides your totals. The phone stays connected to its account until it is moved.'}</Text>
        <Text style={styles.noticeText}>{'• If you connect this phone to this account: it takes effect from tomorrow. Days already shared stay with the other account, and community weeks that include the switch are split between the two.'}</Text>
        <Text style={styles.noticeText}>{'• Untouched either way: your fitness history on this phone, each account’s wallet, rewards, reward evidence, challenges and achievements.'}</Text>
        <Text style={styles.noticeText}>{'• New or replacement phone: it starts from its own Health Connect data and you can connect it to your account here. Automatic recovery for a lost or replaced phone is not built yet: the old phone’s link is not removed for you, and nothing is deleted.'}</Text>
        <Text style={styles.noticeText}>{'• Only do this if the phone really belongs to this account. Moving history that was already shared to another account is not possible in the app.'}</Text>
        <Pressable accessibilityRole="button" onPress={() => void run(async () => { await relinkToCurrentAccount(); })} style={styles.noticeButton}><Text style={styles.noticeButtonText}>Connect this phone’s activity to this account</Text></Pressable>
      </View> : null}
    </View> : state?.device === 'linked-to-you' && state.firstDate ? <Text style={styles.panelBody}>This phone’s steps are linked to this account{state.firstDate > new Date().toISOString().slice(0, 10) ? `, starting ${state.firstDate}` : ''}.</Text> : null}
    {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
  </View>;
}

/** Owners and moderators set a weekly step goal for the community; progress is the sum of opted-in members' totals. */
export function GoalEditor({ communityId }: { communityId: string }) {
  const [value, setValue] = useState('');
  const [message, setMessage] = useState('');
  async function save(clear: boolean) {
    setMessage('');
    const steps = clear ? null : Number(value.replace(/[, ]/g, ''));
    try { await apiRequest(`/v1/communities/${communityId}/goal`, { method: 'PUT', body: JSON.stringify({ weeklySteps: steps }) }); setMessage(clear ? 'Goal removed.' : 'Weekly goal saved.'); if (clear) setValue(''); }
    catch (caught) { setMessage(caught instanceof Error ? caught.message : 'Could not save the goal.'); }
  }
  return <View style={styles.panel}>
    <Text style={styles.panelTitle}>Weekly community goal</Text>
    <Text style={styles.panelBody}>The milestone your community works toward each week: combined steps from members who share, counted Monday to Sunday.</Text>
    <TextInput accessibilityLabel="Weekly community goal in steps" keyboardType="number-pad" onChangeText={setValue} placeholder="e.g. 100000" placeholderTextColor={colors.muted} style={styles.input} value={value} />
    <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
      <Pressable accessibilityRole="button" onPress={() => void save(false)} style={[styles.noticeButton, { flex: 1, marginTop: 0 }]}><Text style={styles.noticeButtonText}>Save goal</Text></Pressable>
      <Pressable accessibilityRole="button" onPress={() => void save(true)} style={[styles.noticeButton, { flex: 1, marginTop: 0, backgroundColor: '#E8EBE3' }]}><Text style={[styles.noticeButtonText, { color: colors.forest }]}>Remove</Text></Pressable>
    </View>
    {message ? <Text style={styles.panelBody}>{message}</Text> : null}
  </View>;
}

type Movement = {
  weekStart: string; weekEnd: string; through: string; elapsedDays: number; weekComplete: boolean; previousComparable: { from: string; to: string };
  memberCount: number; sharingCount: number; consentingCount?: number; noDataCount?: number; notSharing: number; dataState: 'nobody-sharing' | 'sharing-but-no-data-yet' | 'ok';
  total: number; previousTotal: number | null; changePercent: number | null; goalSteps: number | null;
  entries: { user_id: string; display_name: string; handle: string; steps: number; active_days: number; state: 'recorded' | 'no-data-yet'; is_you: boolean; rank: number | null }[];
  myEntry: { steps: number; rank: number | null; state: 'recorded' | 'no-data-yet' } | null;
  milestones: { lifetimeSteps: number; reached: number[]; next: number | null; goalReachedThisWeek: boolean; completedChallenges: { id: string; title: string }[] };
  testChallenges: { id: string; title: string; kind: 'race' | 'team'; state: string; participantCount: number; targetSteps: number; teamSteps?: number; durationMinutes: number }[];
};
const shortDate = (key: string) => new Date(`${key}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

/**
 * The single community movement view (replaces the old "Weekly movement" board, which read the reward ledger and was always zero).
 * Monday to Sunday weeks of consented, self-reported daily totals. Zero, no-data-yet and not-sharing are shown differently.
 */
export function CommunityMovement({ communityId, today, canSetGoal }: { communityId: string; today: string; canSetGoal: boolean }) {
  const currentWeek = weekStart(today);
  const [week, setWeek] = useState(currentWeek);
  const [data, setData] = useState<Movement | null>(null);
  const [error, setError] = useState('');
  const [mine, setMine] = useState<SharingState | null>(null);
  useEffect(() => { let live = true; void getSharing().then(next => { if (live) setMine(next); }).catch(() => undefined); return () => { live = false; }; }, [communityId]);
  useEffect(() => {
    let live = true;
    apiRequest<Movement>(`/v1/communities/${communityId}/movement?weekStart=${week}&through=${today}`)
      .then(result => { if (live) { setData(result); setError(''); } })
      .catch(() => { if (live) setError('Could not load this week’s movement.'); });
    return () => { live = false; };
  }, [communityId, today, week]);
  const goalFraction = data?.goalSteps ? Math.min(data.total / data.goalSteps, 1) : null;
  return <View>
    <View style={styles.weekRow}>
      <Pressable accessibilityRole="button" accessibilityLabel="Previous week" onPress={() => setWeek(addDays(week, -7))} style={styles.weekButton}><Text style={styles.weekArrow}>‹</Text></Pressable>
      <View style={{ alignItems: 'center', flex: 1 }}><Text style={styles.name}>{shortDate(week)} – {shortDate(addDays(week, 6))}</Text><Text style={styles.sub}>{week === currentWeek ? 'This week' : 'Earlier week'}</Text></View>
      <Pressable accessibilityRole="button" accessibilityLabel="Next week" accessibilityState={{ disabled: week >= currentWeek }} disabled={week >= currentWeek} onPress={() => setWeek(addDays(week, 7))} style={[styles.weekButton, week >= currentWeek && { opacity: 0.3 }]}><Text style={styles.weekArrow}>›</Text></Pressable>
    </View>
    {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
    {data ? <>
      <View style={styles.hero}>
        <Text style={styles.heroNumber}>{formatSteps(data.total)}</Text>
        <Text style={styles.heroLabel}>combined steps · {data.sharingCount} of {data.memberCount} member{data.memberCount === 1 ? '' : 's'} with steps{data.noDataCount ? ` (${data.noDataCount} sharing, none yet)` : ''}</Text>
        {data.changePercent !== null && data.previousTotal !== null
          ? <Text style={styles.heroNote}>{data.changePercent >= 0 ? '+' : ''}{data.changePercent}% vs {data.weekComplete ? 'the week before' : `the same ${data.elapsedDays} day${data.elapsedDays === 1 ? '' : 's'} last week`} ({formatSteps(data.previousTotal)})</Text>
          : <Text style={styles.heroNote}>No shared steps from last week to compare with.</Text>}
        {goalFraction !== null ? <><View style={styles.heroTrack}><View style={[styles.heroFill, { width: `${Math.round(goalFraction * 100)}%` }]} /></View><Text style={styles.heroNote}>Weekly goal: {formatSteps(data.total)} of {formatSteps(data.goalSteps!)} steps ({Math.round(goalFraction * 100)}%)</Text></> : null}
      </View>
      {data.dataState === 'nobody-sharing' ? <StatePanel title="Nobody is sharing steps yet" body="Nothing is hidden or zero here: no member has turned on step sharing. Members can do it in the Social tab." /> : null}
      {data.dataState === 'sharing-but-no-data-yet' ? <StatePanel title="Sharing is on, but no steps have arrived for this week" body="Open Walk on a phone with step access so it can sync. This is missing data, not zero steps." /> : null}
      {data.myEntry && data.myEntry.state === 'recorded' ? <Text style={styles.mine}>Your contribution: {formatSteps(data.myEntry.steps)} steps · rank {data.myEntry.rank}</Text> : data.myEntry ? <Text style={styles.sub}>{mine?.device === 'linked-elsewhere' ? `Your sharing is paused: this phone’s activity is connected to ${mine.linkedHandle ? '@' + mine.linkedHandle : 'another account'}, so you aren’t ranked.` : mine && !mine.enabled ? 'You’re not sharing, so you aren’t ranked.' : 'Sharing is on, but no steps have arrived for this week, so you aren’t ranked.'}</Text> : <Text style={styles.sub}>You’re not counted yet. Turn on step sharing in the Social tab to contribute.</Text>}
      {data.entries.map(entry => <View key={entry.user_id} style={[styles.row, entry.is_you && styles.rowYou]} accessible accessibilityLabel={`Rank ${entry.rank}, ${entry.display_name}, ${entry.state === 'recorded' ? `${formatSteps(entry.steps)} steps` : 'no data yet'}`}>
        <Text style={styles.rank}>{entry.state === 'recorded' ? entry.rank : '–'}</Text><Avatar name={entry.display_name} size={34} />
        <View style={styles.rowCopy}><Text style={styles.name}>{entry.display_name}{entry.is_you ? ' (you)' : ''}</Text><Text style={styles.sub}>@{entry.handle} · {entry.state === 'recorded' ? `${entry.active_days} day${entry.active_days === 1 ? '' : 's'} shared` : 'no data yet this week'}</Text></View>
        <Text style={styles.steps}>{entry.state === 'recorded' ? formatSteps(entry.steps) : '—'}</Text>
      </View>)}
      {data.notSharing > 0 ? <Text style={styles.sub}>{data.notSharing} member{data.notSharing === 1 ? ' has' : 's have'} not turned on sharing and {data.notSharing === 1 ? 'is' : 'are'} not counted.</Text> : null}
      <Text style={styles.sub}>Self-reported daily totals from members’ phones, week boundaries Monday to Sunday. Not verified and never used for rewards.</Text>
      <Text style={[styles.panelTitle, { marginTop: 18 }]}>Community milestones</Text>
      <View style={styles.panel}>
        <Text style={styles.panelBody}>{formatSteps(data.milestones.lifetimeSteps)} steps together since members joined{data.milestones.next ? `. Next milestone: ${formatSteps(data.milestones.next)} (${formatSteps(data.milestones.next - data.milestones.lifetimeSteps)} to go).` : '.'}</Text>
        {data.milestones.reached.length ? <Text style={styles.panelBody}>Reached: {data.milestones.reached.map(formatSteps).join(' · ')}</Text> : <Text style={styles.panelBody}>No step milestone reached yet. The first is 100k.</Text>}
        {data.milestones.goalReachedThisWeek ? <Text style={styles.panelBody}>Weekly goal reached this week.</Text> : null}
        {data.milestones.completedChallenges.map(c => <Text key={c.id} style={styles.panelBody}>Challenge completed: {c.title}</Text>)}
      </View>
      {data.testChallenges.length ? <>
        <Text style={[styles.panelTitle, { marginTop: 18 }]}>Test challenges in this community</Text>
        {data.testChallenges.map(race => <Pressable key={race.id} accessibilityRole="button" onPress={() => router.push({ pathname: '/test-races/[id]', params: { id: race.id } })} style={styles.panel}>
          <Text style={styles.panelTitle}>{race.title}</Text>
          <Text style={styles.panelBody}>{race.kind === 'team' ? `Team · ${formatSteps(race.teamSteps ?? 0)} of ${formatSteps(race.targetSteps)} steps` : `Race · first to ${formatSteps(race.targetSteps)}`} · {race.participantCount} joined · {race.state} · development only</Text>
        </Pressable>)}
      </> : null}
    </> : !error ? <StatePanel title="Loading this week" body="Fetching shared totals…" /> : null}
    {canSetGoal ? <GoalEditor communityId={communityId} /> : null}
  </View>;
}

const styles = StyleSheet.create({
  noticeTitleText: { color: '#5C4A12', fontSize: 14, fontWeight: '900' },
  notice: { backgroundColor: '#FFF6DD', borderRadius: 12, marginTop: 10, padding: 12 }, noticeText: { color: '#5C4A12', fontSize: 13, lineHeight: 19, marginTop: 4 }, noticeLink: { alignSelf: 'flex-start', minHeight: 36, justifyContent: 'center' }, noticeLinkText: { color: colors.forest, fontSize: 13, fontWeight: '800', textDecorationLine: 'underline' }, noticeButton: { alignItems: 'center', backgroundColor: colors.forest, borderRadius: 10, marginTop: 10, minHeight: 44, justifyContent: 'center' }, noticeButtonText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
  input: { borderColor: colors.border, borderRadius: 10, borderWidth: 1, color: colors.ink, fontSize: 15, marginTop: 10, minHeight: 46, paddingHorizontal: 12 },
  weekRow: { alignItems: 'center', flexDirection: 'row', marginBottom: 10 }, weekButton: { alignItems: 'center', height: 44, justifyContent: 'center', width: 44 }, weekArrow: { color: colors.forest, fontSize: 28, fontWeight: '900' },
  hero: { backgroundColor: colors.forest, borderRadius: 18, padding: 18 }, heroNumber: { color: '#FFFFFF', fontSize: 36, fontWeight: '900', letterSpacing: -1 }, heroLabel: { color: colors.lime, fontSize: 12, fontWeight: '800', marginTop: 2 }, heroNote: { color: '#D8E4DB', fontSize: 12, marginTop: 8 },
  heroTrack: { backgroundColor: '#3C6252', borderRadius: 4, height: 7, marginTop: 12, overflow: 'hidden' }, heroFill: { backgroundColor: colors.lime, height: '100%' }, mine: { color: colors.forest, fontSize: 14, fontWeight: '900', marginVertical: 10 },
  panel: { backgroundColor: '#FFFEFA', borderColor: colors.border, borderRadius: 16, borderWidth: 1, marginTop: 14, padding: 14 }, panelRow: { alignItems: 'center', flexDirection: 'row', gap: 12 }, panelCopy: { flex: 1 },
  panelTitle: { color: colors.ink, fontSize: 15, fontWeight: '900' }, panelBody: { color: colors.muted, fontSize: 12, lineHeight: 17, marginTop: 4 }, error: { color: colors.danger, fontSize: 12, marginTop: 8 },
  segment: { backgroundColor: '#E8EBE3', borderRadius: 12, flexDirection: 'row', marginBottom: 10, padding: 3 }, segItem: { alignItems: 'center', borderRadius: 9, flex: 1, justifyContent: 'center', minHeight: 38 }, segActive: { backgroundColor: '#FFFEFA' },
  segText: { color: colors.muted, fontSize: 12, fontWeight: '800' }, segTextActive: { color: colors.forest },
  row: { alignItems: 'center', borderBottomColor: colors.border, borderBottomWidth: 1, flexDirection: 'row', gap: 10, minHeight: 56, paddingHorizontal: 6 }, rowYou: { backgroundColor: '#EEF3DD', borderRadius: 12 },
  rank: { color: colors.forest, fontSize: 16, fontWeight: '900', textAlign: 'center', width: 24 }, rowCopy: { flex: 1 }, name: { color: colors.ink, fontSize: 13, fontWeight: '800' }, sub: { color: colors.muted, fontSize: 11, marginTop: 6 }, steps: { color: colors.ink, fontSize: 14, fontWeight: '900' },
});
