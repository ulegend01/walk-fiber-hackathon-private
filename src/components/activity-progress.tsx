import { StyleSheet, Text, View } from 'react-native';

import { colors } from '../theme';

export type MyActivity = {
  countedSteps: number; submissions: number;
  pendingSteps: number; pendingCount: number; approvedSteps: number; approvedCount: number; rejectedSteps: number; rejectedCount: number;
  lastSubmittedAt: string | null; canSubmitMore: boolean;
};
type Milestone = { title: string; targetSteps: number; reached?: boolean | null; claimed?: boolean };

/** Where the participant stands, in plain words. Counted steps never reset: approved activity stays visible for the whole campaign. */
export function ActivityProgress({ activity, phoneNew, target, milestones, cumulative }: { activity: MyActivity | null | undefined; phoneNew: number | null; target: number; milestones?: Milestone[]; cumulative?: boolean }) {
  const counted = activity?.countedSteps ?? 0;
  const next = milestones?.find(m => !m.reached);
  const reachedList = milestones?.filter(m => m.reached) ?? [];
  const top = reachedList[reachedList.length - 1];
  let headline: string;
  if (milestones?.length) {
    if (!reachedList.length) headline = `${counted.toLocaleString()} approved steps so far. Milestone 1 is at ${milestones[0].targetSteps.toLocaleString()} steps.`;
    else if (next) headline = `You have reached ${top.title} (${top.targetSteps.toLocaleString()} steps) and are working towards ${next.title} at ${next.targetSteps.toLocaleString()} steps, ${Math.max(0, next.targetSteps - counted).toLocaleString()} more approved steps to go.`;
    else headline = `You have reached every milestone, up to ${top.targetSteps.toLocaleString()} steps.`;
  } else headline = counted >= target ? `You have reached the ${target.toLocaleString()}-step goal.` : `${counted.toLocaleString()} of ${target.toLocaleString()} steps approved. ${(target - counted).toLocaleString()} more to go.`;
  const rows: { label: string; value: string; tone?: 'good' | 'wait' | 'bad' | 'new' }[] = [{ label: 'Counts toward rewards', value: `${counted.toLocaleString()} steps`, tone: 'good' }];
  if (activity?.pendingSteps) rows.push({ label: 'Waiting for the sponsor to review', value: `${activity.pendingSteps.toLocaleString()} steps`, tone: 'wait' });
  if (activity?.rejectedSteps) rows.push({ label: 'Not accepted', value: `${activity.rejectedSteps.toLocaleString()} steps (${activity.rejectedCount} ${activity.rejectedCount === 1 ? 'submission' : 'submissions'})`, tone: 'bad' });
  if (phoneNew && phoneNew > 0 && activity?.canSubmitMore !== false) rows.push({ label: 'New on this phone, not shared yet', value: `about ${phoneNew.toLocaleString()} steps`, tone: 'new' });
  const palette = { good: colors.forest, wait: '#B7791F', bad: '#B42318', new: colors.muted } as const;
  return <View style={styles.card}>
    <Text style={styles.head}>YOUR ACTIVITY IN THIS CAMPAIGN</Text>
    <Text style={styles.headline}>{headline}</Text>
    {rows.map(row => <View key={row.label} style={styles.row}><Text style={styles.label}>{row.label}</Text><Text style={[styles.value, { color: palette[row.tone ?? 'good'] }]}>{row.value}</Text></View>)}
    <Text style={styles.note}>{cumulative === false ? 'Only the highest milestone is paid. ' : ''}Steps count once the sponsor approves them. Sharing again sends only new activity; steps already shared are never counted twice.</Text>
  </View>;
}

const styles = StyleSheet.create({
  card: { backgroundColor: '#FFFEFA', borderColor: colors.border, borderRadius: 18, borderWidth: 1, marginTop: 12, padding: 16 },
  head: { color: colors.muted, fontSize: 11, fontWeight: '800', letterSpacing: 0.9 },
  headline: { color: colors.ink, fontSize: 15, fontWeight: '700', lineHeight: 21, marginTop: 8 },
  row: { alignItems: 'flex-start', flexDirection: 'row', gap: 10, justifyContent: 'space-between', marginTop: 10 },
  label: { color: colors.ink, flex: 1, fontSize: 13, lineHeight: 18 },
  value: { fontSize: 13, fontWeight: '800', lineHeight: 18, textAlign: 'right' },
  note: { color: colors.muted, fontSize: 12, lineHeight: 18, marginTop: 12 },
});
