import { router, useLocalSearchParams } from 'expo-router';
import { ArrowLeft, Check, TriangleAlert, X } from 'lucide-react-native';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { KeyboardAwareScrollView as ScrollView } from '../../src/components/keyboard';
import { SafeAreaView } from 'react-native-safe-area-context';

import { apiRequest } from '../../src/api/client';
import { ActionButton, SectionTitle, StatePanel, StatusPill } from '../../src/components/ui';
import { colors } from '../../src/theme';

type HardCheck = { id: string; label: string; pass: boolean; detail: string };
type Flag = { id: string; severity: 'review' | 'note'; detail: string };
type Assessment = {
  id: string; status: 'pending' | 'approved' | 'rejected'; submittedAt: string; participant: { displayName: string; handle: string };
  challenge: { title: string; targetSteps: number; startsOn: string; endsOn: string; joinedAt: string | null };
  totalSteps: number; evidenceHash: string;
  sources: { dataOrigin: string; steps: number; records: number }[];
  daily: { localDate: string; dataOrigin: string; recordingMethod: string; recordCount: number; steps: number; windowStart: string; windowEnd: string }[];
  intervals: { recordRef: string; startMs: number; endMs: number; minutes: number; steps: number; stepsPerMinute: number }[] | null;
  excluded: string; hardChecks: HardCheck[]; flags: Flag[];
  impact?: { mode: string; targetSteps: number; rewardPerUserShannons: string; milestones: { title: string; targetSteps: number; rewardShannons: string; reachedNow: boolean; reachedAfter: boolean }[]; countedNow: number; countedAfter: number; newlyReached: string[]; rewardUnlockedShannons: string; summary: string };
  distribution: { hoursUtc: number[]; activeMinutes: number; firstMs: number; lastMs: number; longestGapHours: number; topHourShare: number } | null;
  prior: { approved: number; rejected: number; pending: number };
  peerComparison: { others: number; median: number | null; max: number | null };
  risk: { level: 'none' | 'notes' | 'attention'; reviewItems: number; notes: number; meaning: string };
  automated: { result: 'policy-checks-passed' | 'policy-checks-failed'; failed: string[]; productionVerification: string };
  human: { status: string; events: { action: string; note: string; created_at: string; reviewer: string }[] };
  canApprove: boolean; limitations: string[];
};
const time = (ms: number) => new Date(ms).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export default function EvidenceReview() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [data, setData] = useState<Assessment | null>(null);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [flagsSeen, setFlagsSeen] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try { setData(await apiRequest<Assessment>(`/v1/testnet-demo/reviews/${id}/assessment`)); setError(''); }
    catch (caught) { setError(caught instanceof Error ? caught.message : 'The evidence could not be loaded.'); }
  }, [id]);
  useEffect(() => {
    let live = true;
    apiRequest<Assessment>(`/v1/testnet-demo/reviews/${id}/assessment`).then(result => { if (live) setData(result); }).catch(caught => { if (live) setError(caught instanceof Error ? caught.message : 'The evidence could not be loaded.'); });
    return () => { live = false; };
  }, [id]);

  async function send(path: string, body: object, done: string) {
    setBusy(true); setError('');
    try { await apiRequest(`/v1/testnet-demo/reviews/${id}${path}`, { method: 'POST', body: JSON.stringify(body) }); setNote(''); await load(); if (done) setError(''); }
    catch (caught) { setError(caught instanceof Error ? caught.message : 'That did not go through.'); }
    finally { setBusy(false); }
  }

  const reviewFlags = data?.flags.filter(flag => flag.severity === 'review') ?? [];
  const approveReady = Boolean(data?.canApprove && note.trim().length >= 3 && (reviewFlags.length === 0 || flagsSeen));

  return <SafeAreaView edges={['top']} style={styles.screen}>
    <ScrollView contentContainerStyle={styles.content}>
      <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => router.back()} style={styles.back}><ArrowLeft color={colors.forest} size={20} /></Pressable>
      <StatusPill label="TESTNET HUMAN REVIEW · TEST FUNDS" tone="warning" />
      <Text style={styles.title}>Evidence review</Text>
      {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
      {!data && !error ? <StatePanel title="Loading evidence" body="Fetching the stored activity and running policy checks…" /> : null}

      {data ? <>
        <Text style={styles.sub}>{data.participant.displayName} · @{data.participant.handle}</Text>
        <Text style={styles.sub}>{data.challenge.title} · target {data.challenge.targetSteps.toLocaleString()} steps · {data.challenge.startsOn} to {data.challenge.endsOn}</Text>
        <Text style={styles.sub}>Joined {data.challenge.joinedAt ? new Date(data.challenge.joinedAt).toLocaleString() : 'unknown'} · submitted {new Date(data.submittedAt).toLocaleString()}</Text>

        <View style={styles.verdictRow}>
          <View style={styles.verdict}><Text style={styles.verdictLabel}>1 · RULE CHECKS</Text><Text style={[styles.verdictValue, data.automated.result === 'policy-checks-failed' && styles.bad]}>{data.automated.result === 'policy-checks-passed' ? 'Passed' : 'Failed'}</Text></View>
          <View style={styles.verdict}><Text style={styles.verdictLabel}>2 · RISK INDICATORS</Text><Text style={[styles.verdictValue, data.risk.level === 'attention' && { color: '#B7791F' }]}>{data.risk.level === 'attention' ? `${data.risk.reviewItems} to look at` : data.risk.level === 'notes' ? 'Notes only' : 'None found'}</Text></View>
          <View style={styles.verdict}><Text style={styles.verdictLabel}>3 · HUMAN DECISION</Text><Text style={styles.verdictValue}>{data.human.status.replace(/-/g, ' ')}</Text></View>
        </View>
        <Text style={styles.caution}>Rule checks test Walk’s rules. Risk indicators are patterns worth a look: {data.risk.meaning} The decision is yours. None of this proves that anyone physically walked. {data.automated.productionVerification}.</Text>

        {data.impact ? <View style={styles.impact}><Text style={styles.verdictLabel}>IF YOU APPROVE</Text><Text style={styles.impactText}>{data.impact.summary}</Text>{data.impact.milestones.length ? data.impact.milestones.map(m => <Text key={m.title} style={styles.detail}>{m.reachedAfter ? (m.reachedNow ? '✓' : '＋') : '○'} {m.title}: {m.targetSteps.toLocaleString()} steps · {(Number(m.rewardShannons) / 1e8).toString()} CKB{!m.reachedNow && m.reachedAfter ? ' · newly reached' : ''}</Text>) : <Text style={styles.detail}>Goal: {data.impact.targetSteps.toLocaleString()} steps · {(Number(data.impact.rewardPerUserShannons) / 1e8).toString()} CKB for each finisher.</Text>}</View> : null}

        <SectionTitle>Evidence at a glance</SectionTitle>
        <Text style={styles.detail}>{data.totalSteps.toLocaleString()} steps against a target of {data.challenge.targetSteps.toLocaleString()} ({Math.round(data.totalSteps / Math.max(1, data.challenge.targetSteps) * 100)}%).{data.peerComparison.median !== null ? ` Other submissions in this challenge: median ${data.peerComparison.median.toLocaleString()}, highest ${data.peerComparison.max?.toLocaleString()} (${data.peerComparison.others} others).` : ' Too few other submissions to compare.'}</Text>
        <Text style={styles.detail}>This person’s other submissions in Walk: {data.prior.approved} approved, {data.prior.rejected} rejected, {data.prior.pending} waiting.</Text>
        {data.distribution ? <><Text style={styles.detail}>First record {time(data.distribution.firstMs)}, last {time(data.distribution.lastMs)} · about {data.distribution.activeMinutes} minutes of recorded movement · longest quiet gap {data.distribution.longestGapHours} h · busiest hour holds {data.distribution.topHourShare}% of the steps.</Text><View style={styles.hours}>{data.distribution.hoursUtc.map((v, i) => <View key={i} style={[styles.hourBar, { height: Math.max(2, v / Math.max(1, ...data.distribution!.hoursUtc) * 44) }]} />)}</View><Text style={styles.detail}>Steps by hour of day (UTC, 00 to 23).</Text></> : null}

        <SectionTitle>Rules that cannot be overridden</SectionTitle>
        {data.hardChecks.map(check => <View key={check.id} style={styles.checkRow}>{check.pass ? <Check color={colors.moss} size={18} /> : <X color={colors.danger} size={18} />}<View style={{ flex: 1 }}><Text style={styles.checkLabel}>{check.label}</Text><Text style={styles.detail}>{check.detail}</Text></View></View>)}

        <SectionTitle>Risk indicators (not proof)</SectionTitle>
        {data.flags.length === 0 ? <Text style={styles.detail}>No unusual patterns were found. That does not mean none exist.</Text> : data.flags.map((flag, index) => <View key={`${flag.id}-${index}`} style={styles.checkRow}><TriangleAlert color={flag.severity === 'review' ? '#B7791F' : colors.muted} size={18} /><View style={{ flex: 1 }}><Text style={styles.checkLabel}>{flag.severity === 'review' ? 'Check this' : 'Note'}</Text><Text style={styles.detail}>{flag.detail}</Text></View></View>)}
        <Text style={styles.detail}>Indicators describe patterns, not accusations. Ordinary walking can trigger some of them.</Text>

        <SectionTitle>Totals</SectionTitle>
        <Text style={styles.big}>{data.totalSteps.toLocaleString()} <Text style={styles.sub}>steps across {data.intervals?.length ?? data.daily.reduce((t, d) => t + d.recordCount, 0)} records (summed, not de-duplicated by Health Connect)</Text></Text>
        {data.sources.map(source => <Text key={source.dataOrigin} style={styles.detail}>Source {source.dataOrigin}: {source.steps.toLocaleString()} steps in {source.records} records</Text>)}
        {data.daily.map((day, index) => <Text key={index} style={styles.detail}>{day.localDate} · {day.steps.toLocaleString()} steps · {day.recordingMethod} · {day.recordCount} records · {new Date(day.windowStart).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}–{new Date(day.windowEnd).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</Text>)}

        <SectionTitle>Qualifying intervals</SectionTitle>
        {data.intervals ? data.intervals.map(interval => <View key={interval.recordRef} style={styles.intervalRow}><Text style={styles.checkLabel}>{time(interval.startMs)} → {time(interval.endMs)}</Text><Text style={[styles.detail, interval.stepsPerMinute > 160 && styles.bad]}>{interval.steps.toLocaleString()} steps · {interval.minutes} min · {interval.stepsPerMinute}/min · ref {interval.recordRef}</Text></View>) : <Text style={styles.detail}>Individual intervals are released once an evidence submission is rejected, so only the daily summary remains.</Text>}
        <Text style={styles.detail}>{data.excluded}</Text>

        <SectionTitle>What this review cannot establish</SectionTitle>
        {data.limitations.map((text, index) => <Text key={index} style={styles.detail}>• {text}</Text>)}

        <SectionTitle>Audit trail</SectionTitle>
        {data.human.events.length === 0 ? <Text style={styles.detail}>No review actions yet.</Text> : data.human.events.map((event, index) => <Text key={index} style={styles.detail}>{new Date(event.created_at).toLocaleString()} · @{event.reviewer} · {event.action.replace('_', ' ')}{event.note ? ` · “${event.note}”` : ''}</Text>)}

        {data.status === 'pending' ? <>
          <SectionTitle>Your decision</SectionTitle>
          <TextInput accessibilityLabel="Reviewer note" multiline onChangeText={setNote} placeholder="Note (required): what you weighed and why" placeholderTextColor={colors.muted} style={styles.input} value={note} />
          <Text style={styles.detail}>Your decision is a judgement on the evidence above. Write what you weighed; it is saved with your name in the audit trail.</Text>
          {reviewFlags.length ? <View style={styles.switchRow}><Text style={styles.switchLabel}>I have read every “Check this” item above</Text><Switch value={flagsSeen} onValueChange={setFlagsSeen} trackColor={{ true: colors.moss, false: '#C9D0C8' }} /></View> : null}
          {!data.canApprove ? <Text style={styles.bad}>Approval is blocked because a rule above failed. You can still reject, hold or ask for more evidence.</Text> : null}
          <View style={styles.buttons}>
            <ActionButton label="Approve" busy={busy} disabled={!approveReady} onPress={() => send('', { decision: 'approve', acknowledgedFlags: flagsSeen, note }, 'approved')} />
            <ActionButton label="Reject" tone="light" busy={busy} disabled={note.trim().length < 3} onPress={() => send('', { decision: 'reject', note }, 'rejected')} />
            <ActionButton label="Request more evidence" tone="light" busy={busy} disabled={note.trim().length < 3} onPress={() => send('/action', { action: 'request_evidence', note }, '')} />
            <ActionButton label="Hold for later" tone="light" busy={busy} disabled={note.trim().length < 3} onPress={() => send('/action', { action: 'hold', note }, '')} />
          </View>
        </> : <Text style={styles.caution}>This evidence has been {data.status}. Decisions are final and recorded above.</Text>}
      </> : null}
    </ScrollView>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.background, flex: 1 }, content: { padding: 20, paddingBottom: 48 }, back: { height: 44, justifyContent: 'center', width: 44 },
  title: { color: colors.ink, fontSize: 26, fontWeight: '900', letterSpacing: -0.8, marginTop: 10 }, sub: { color: colors.muted, fontSize: 12, lineHeight: 18, marginTop: 4 }, error: { color: colors.danger, fontSize: 13, marginTop: 10 },
  verdictRow: { flexDirection: 'row', gap: 8, marginTop: 14 }, verdict: { backgroundColor: '#FFFEFA', borderColor: colors.border, borderRadius: 14, borderWidth: 1, flex: 1, padding: 12 },
  verdictLabel: { color: colors.muted, fontSize: 9, fontWeight: '900', letterSpacing: 0.8 }, verdictValue: { color: colors.forest, fontSize: 17, fontWeight: '900', marginTop: 4, textTransform: 'capitalize' }, bad: { color: colors.danger },
  caution: { color: '#5C4A12', backgroundColor: '#FFF6DD', borderRadius: 12, fontSize: 12, lineHeight: 17, marginTop: 10, padding: 12 },
  checkRow: { flexDirection: 'row', gap: 10, paddingVertical: 8 }, checkLabel: { color: colors.ink, fontSize: 13, fontWeight: '800' }, detail: { color: colors.muted, fontSize: 12, lineHeight: 17, marginTop: 3 },
  big: { color: colors.ink, fontSize: 26, fontWeight: '900' }, intervalRow: { borderBottomColor: colors.border, borderBottomWidth: 1, paddingVertical: 8 },
  input: { borderColor: colors.border, borderRadius: 12, borderWidth: 1, color: colors.ink, fontSize: 14, minHeight: 72, padding: 12, textAlignVertical: 'top' },
  impact: { backgroundColor: '#EEF6E4', borderRadius: 14, marginTop: 12, padding: 14 }, impactText: { color: colors.ink, fontSize: 14, fontWeight: '700', lineHeight: 20, marginTop: 6 },
  hours: { alignItems: 'flex-end', flexDirection: 'row', gap: 2, height: 48, marginTop: 8 }, hourBar: { backgroundColor: colors.moss, borderRadius: 2, flex: 1 },
  switchRow: { alignItems: 'center', flexDirection: 'row', gap: 12, marginTop: 12 }, switchLabel: { color: colors.ink, flex: 1, fontSize: 13, lineHeight: 18 }, buttons: { gap: 10, marginTop: 16 },
});
