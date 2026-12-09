import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';

import { apiRequest } from '../api/client';
import { getSharing, relinkToCurrentAccount, setSharing, type SharingState } from '../data/social';
import type { ActivityState } from '../data/useActivity';
import { addDays } from '../domain';
import { colors } from '../theme';
import { formatSteps } from './charts';
import { Avatar, StatePanel } from './ui';

/** Opt-in switch. Off by default; turning it off deletes the totals already shared. Explains which account this phone's history is linked to. */
export function SharingPanel({ activity, onChange }: { activity: ActivityState; onChange?: () => void }) {
  const [state, setState] = useState<SharingState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { let live = true; void getSharing().then(next => { if (live) setState(next); }).catch(() => { if (live) setError('Could not check your sharing setting.'); }); return () => { live = false; }; }, []);
  async function run(work: () => Promise<SharingState | void>) {
    setBusy(true); setError('');
    try { const next = await work(); setState(next ?? (await getSharing())); onChange?.(); }
    catch (caught) { setError(caught instanceof Error ? caught.message : 'Could not change sharing. Nothing was changed.'); }
    finally { setBusy(false); }
  }
  const blocked = state?.blockedFor ?? null;
  return <View style={styles.panel}>
    <View style={styles.panelRow}>
      <View style={styles.panelCopy}>
        <Text style={styles.panelTitle}>Share my daily steps</Text>
        <Text style={styles.panelBody}>{state?.enabled ? 'On: members of your communities see your daily totals. Social only, never used for rewards.' : 'Off: nobody sees your steps, so you are not counted in community totals or rankings. Turning it on shares only daily totals; turning it off deletes them.'}</Text>
      </View>
      <Switch accessibilityLabel="Share my daily steps with my communities" disabled={busy || state === null || Boolean(blocked)} value={Boolean(state?.enabled)} onValueChange={value => void run(() => setSharing(value, activity.totals, activity.today))} trackColor={{ true: colors.moss, false: '#C9D0C8' }} />
    </View>
    {blocked ? <View style={styles.notice}>
      <Text style={styles.noticeText}>This phone’s step history is already linked to another Walk account, so @{blocked.handle} cannot share it. That stops one person’s steps from being uploaded to several accounts. If this phone now belongs to @{blocked.handle}, you can move the link. Days already shared by the other account stay there until that account turns sharing off.</Text>
      <Pressable accessibilityRole="button" onPress={() => void run(async () => { await relinkToCurrentAccount(); })} style={styles.noticeButton}><Text style={styles.noticeButtonText}>Link this phone to @{blocked.handle}</Text></Pressable>
    </View> : null}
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
    <Text style={styles.panelBody}>Combined steps from members who share, counted Monday to Sunday.</Text>
    <TextInput accessibilityLabel="Weekly community goal in steps" keyboardType="number-pad" onChangeText={setValue} placeholder="e.g. 100000" placeholderTextColor={colors.muted} style={styles.input} value={value} />
    <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
      <Pressable accessibilityRole="button" onPress={() => void save(false)} style={[styles.noticeButton, { flex: 1, marginTop: 0 }]}><Text style={styles.noticeButtonText}>Save goal</Text></Pressable>
      <Pressable accessibilityRole="button" onPress={() => void save(true)} style={[styles.noticeButton, { flex: 1, marginTop: 0, backgroundColor: '#E8EBE3' }]}><Text style={[styles.noticeButtonText, { color: colors.forest }]}>Remove</Text></Pressable>
    </View>
    {message ? <Text style={styles.panelBody}>{message}</Text> : null}
  </View>;
}

type Entry = { user_id: string; display_name: string; handle: string; steps: number; active_days: number; is_you: boolean; rank: number };
const RANGES = [{ key: 'today', label: 'Today', days: 1 }, { key: 'week', label: '7 days', days: 7 }, { key: 'month', label: '30 days', days: 30 }] as const;

/** Rankings among members who opted in. Ties share a rank; people who are not sharing are counted but never named. */
export function SocialLeaderboard({ communityId, today }: { communityId: string; today: string }) {
  const [range, setRange] = useState<(typeof RANGES)[number]['key']>('week');
  const [data, setData] = useState<{ entries: Entry[]; notSharing: number } | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    const days = RANGES.find(item => item.key === range)!.days;
    apiRequest<{ entries: Entry[]; notSharing: number }>(`/v1/communities/${communityId}/social-leaderboard?from=${addDays(today, -(days - 1))}&to=${today}`)
      .then(result => { if (live) { setData(result); setError(''); } })
      .catch(() => { if (live) setError('Could not load the leaderboard.'); });
    return () => { live = false; };
  }, [communityId, today, range]);
  return <View>
    <View accessibilityRole="tablist" style={styles.segment}>{RANGES.map(item => <Pressable key={item.key} accessibilityRole="tab" accessibilityState={{ selected: range === item.key }} onPress={() => setRange(item.key)} style={[styles.segItem, range === item.key && styles.segActive]}><Text style={[styles.segText, range === item.key && styles.segTextActive]}>{item.label}</Text></Pressable>)}</View>
    {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
    {data && data.entries.length === 0 ? <StatePanel title="Nobody is sharing yet" body="Members who turn on step sharing in the Social tab appear here." /> : null}
    {data?.entries.map(entry => <View key={entry.user_id} style={[styles.row, entry.is_you && styles.rowYou]} accessible accessibilityLabel={`Rank ${entry.rank}, ${entry.display_name}, ${formatSteps(entry.steps)} steps`}>
      <Text style={styles.rank}>{entry.rank}</Text><Avatar name={entry.display_name} size={34} />
      <View style={styles.rowCopy}><Text style={styles.name}>{entry.display_name}{entry.is_you ? ' (you)' : ''}</Text><Text style={styles.sub}>@{entry.handle} · {entry.active_days} day{entry.active_days === 1 ? '' : 's'} shared</Text></View>
      <Text style={styles.steps}>{formatSteps(entry.steps)}</Text>
    </View>)}
    {data && data.notSharing > 0 ? <Text style={styles.sub}>{data.notSharing} member{data.notSharing === 1 ? ' is' : 's are'} not sharing.</Text> : null}
    <Text style={styles.sub}>Self-reported daily totals from members’ phones, for fun. Not verified and never used for rewards.</Text>
  </View>;
}

const styles = StyleSheet.create({
  notice: { backgroundColor: '#FFF6DD', borderRadius: 12, marginTop: 10, padding: 12 }, noticeText: { color: '#5C4A12', fontSize: 12, lineHeight: 17 }, noticeButton: { alignItems: 'center', backgroundColor: colors.forest, borderRadius: 10, marginTop: 10, minHeight: 44, justifyContent: 'center' }, noticeButtonText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
  input: { borderColor: colors.border, borderRadius: 10, borderWidth: 1, color: colors.ink, fontSize: 15, marginTop: 10, minHeight: 46, paddingHorizontal: 12 },
  panel: { backgroundColor: '#FFFEFA', borderColor: colors.border, borderRadius: 16, borderWidth: 1, marginTop: 14, padding: 14 }, panelRow: { alignItems: 'center', flexDirection: 'row', gap: 12 }, panelCopy: { flex: 1 },
  panelTitle: { color: colors.ink, fontSize: 15, fontWeight: '900' }, panelBody: { color: colors.muted, fontSize: 12, lineHeight: 17, marginTop: 4 }, error: { color: colors.danger, fontSize: 12, marginTop: 8 },
  segment: { backgroundColor: '#E8EBE3', borderRadius: 12, flexDirection: 'row', marginBottom: 10, padding: 3 }, segItem: { alignItems: 'center', borderRadius: 9, flex: 1, justifyContent: 'center', minHeight: 38 }, segActive: { backgroundColor: '#FFFEFA' },
  segText: { color: colors.muted, fontSize: 12, fontWeight: '800' }, segTextActive: { color: colors.forest },
  row: { alignItems: 'center', borderBottomColor: colors.border, borderBottomWidth: 1, flexDirection: 'row', gap: 10, minHeight: 56, paddingHorizontal: 6 }, rowYou: { backgroundColor: '#EEF3DD', borderRadius: 12 },
  rank: { color: colors.forest, fontSize: 16, fontWeight: '900', textAlign: 'center', width: 24 }, rowCopy: { flex: 1 }, name: { color: colors.ink, fontSize: 13, fontWeight: '800' }, sub: { color: colors.muted, fontSize: 11, marginTop: 6 }, steps: { color: colors.ink, fontSize: 14, fontWeight: '900' },
});
