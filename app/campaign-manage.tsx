import { router, useLocalSearchParams } from 'expo-router';
import { ArrowLeft } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { Alert, Pressable, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { API_URL, apiRequest } from '../src/api/client';
import { campaignShareData, ckbText, earnLine, goalLine, niceDateTime, niceDay, type Lifecycle, type RewardPool, type RewardSummary } from '../src/components/campaign';
import { CoverPicker } from '../src/components/cover';
import { ShareSheet } from '../src/components/share-card';
import { DateField } from '../src/components/DateField';
import { KeyboardAwareScrollView } from '../src/components/keyboard';
import { ActionButton, StatusPill } from '../src/components/ui';
import { emitDataChanged, useRefreshOn } from '../src/data/refresh';
import { colors } from '../src/theme';

type Field = { editable: boolean; reason?: string; note?: string | null };
type Manage = {
  lifecycle: Lifecycle; fields: Record<'title' | 'description' | 'startsOn' | 'endsOn' | 'claimDeadline' | 'targetSteps' | 'rewards' | 'places' | 'budget' | 'cover', Field>;
  cover: string; pool: RewardPool; canCancel: boolean; cancelNote: string; canClose: boolean; closeNote: string; counts: { joined: number; placesTaken: number; claims: number }; escrowShannons: string;
  revisions: { id: string; kind: string; summary: string; fundingDeltaShannons: string; at: string }[]; unsupported: string[];
};
type Detail = { id: string; title: string; description: string; target_steps: number; starts_on: string; ends_on: string; claim_deadline?: string | null; reward_per_user?: string; max_reward_per_person?: string; budget_shannons: string;
  cover?: string; sponsor_name?: string; reward_pool?: RewardPool; reward_summary?: RewardSummary; reward_slots?: { total: number }; allocation?: { places?: { total: number; taken: number; available: number } };
  milestones?: { items: { index: number; targetSteps: number; rewardShannons: string }[] } | null };
type Preview = { ok: boolean; problems: string[]; summaries: string[]; before: { budgetShannons: string; places: number; maxPerPersonShannons: string }; after: { budgetShannons: string; places: number; maxPerPersonShannons: string; liabilityShannons: string; unallocatedShannons: string };
  additionalFundingShannons: string; refundShannons: string; walletAvailableShannons: string };

const toCkb = (s: string) => { const n = BigInt(s); const w = n / 100000000n; const f = (n % 100000000n).toString().padStart(8, '0').replace(/0+$/, ''); return `${w}${f ? '.' + f : ''}`; };
const toShannons = (v: string) => { const [w = '0', f = ''] = v.trim().split('.'); return (BigInt(w || '0') * 100000000n + BigInt((f + '00000000').slice(0, 8))).toString(); };
const validCkb = (v: string) => /^\d+(\.\d{1,8})?$/.test(v.trim()) && Number(v) > 0;

export default function CampaignManage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [manage, setManage] = useState<Manage | null>(null); const [detail, setDetail] = useState<Detail | null>(null);
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false); const [editing, setEditing] = useState(false); const [preview, setPreview] = useState<Preview | null>(null); const [done, setDone] = useState('');
  const [cover, setCover] = useState('sponsored'); const [shareOpen, setShareOpen] = useState(false);
  const [f, setF] = useState({ title: '', description: '', startsOn: '', endsOn: '', claimDeadline: '', target: '', reward: '', places: '', budget: '', ms: [] as { steps: string; ckb: string }[] });

  const load = useCallback(async () => {
    try {
      const [m, d] = await Promise.all([apiRequest<Manage>(`/v1/campaigns/${id}/manage`), apiRequest<{ challenge: Detail }>(`/v1/challenges/${id}`)]);
      setManage(m); setDetail(d.challenge); setError(''); setCover(m.cover);
      const c = d.challenge;
      setF({ title: c.title, description: c.description ?? '', startsOn: c.starts_on, endsOn: c.ends_on, claimDeadline: c.claim_deadline ?? c.ends_on, target: String(c.target_steps), reward: toCkb(c.reward_per_user ?? '0'),
        places: String(c.allocation?.places?.total ?? c.reward_slots?.total ?? ''), budget: toCkb(c.budget_shannons), ms: (c.milestones?.items ?? []).map(x => ({ steps: String(x.targetSteps), ckb: toCkb(x.rewardShannons) })) });
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'Could not open campaign management.'); }
  }, [id]);
  useRefreshOn(load, { topics: ['challenges', 'wallet'] });

  function changes() {
    if (!detail || !manage) return {};
    const out: Record<string, unknown> = {}; const fl = manage.fields;
    if (fl.title.editable && f.title.trim() !== detail.title) out.title = f.title.trim();
    if (fl.description.editable && f.description.trim() !== (detail.description ?? '')) out.description = f.description.trim();
    if (fl.startsOn.editable && f.startsOn !== detail.starts_on) out.startsOn = f.startsOn;
    if (fl.endsOn.editable && f.endsOn !== detail.ends_on) out.endsOn = f.endsOn;
    if (fl.claimDeadline.editable && f.claimDeadline !== (detail.claim_deadline ?? detail.ends_on)) out.claimDeadline = f.claimDeadline;
    if (detail.milestones) {
      const cur = (detail.milestones.items).map(x => `${x.targetSteps}:${x.rewardShannons}`).join(',');
      const nxt = f.ms.filter(m => /^\d+$/.test(m.steps) && validCkb(m.ckb)).map(m => `${m.steps}:${toShannons(m.ckb)}`).join(',');
      if (fl.rewards.editable && nxt && nxt !== cur) out.milestones = f.ms.map(m => ({ targetSteps: Number(m.steps), rewardShannons: toShannons(m.ckb) }));
    } else {
      if (fl.targetSteps.editable && /^\d+$/.test(f.target) && Number(f.target) !== detail.target_steps) out.targetSteps = Number(f.target);
      if (fl.rewards.editable && validCkb(f.reward) && toShannons(f.reward) !== detail.reward_per_user) out.rewardShannons = toShannons(f.reward);
    }
    if (fl.places.editable && /^\d+$/.test(f.places) && Number(f.places) !== (detail.allocation?.places?.total ?? Number(f.places))) out.maxPlaces = Number(f.places);
    if (fl.budget.editable && validCkb(f.budget) && toShannons(f.budget) !== detail.budget_shannons) out.budgetShannons = toShannons(f.budget);
    if (fl.cover?.editable && cover !== manage.cover) out.cover = cover;
    return out;
  }
  async function review() {
    setBusy(true); setError(''); setPreview(null);
    try { setPreview(await apiRequest<Preview>(`/v1/campaigns/${id}/amend`, { method: 'POST', body: JSON.stringify({ changes: changes() }) })); }
    catch (caught) { setError(caught instanceof Error ? caught.message : 'Could not check these changes.'); } finally { setBusy(false); }
  }
  async function apply() {
    setBusy(true); setError('');
    try { await apiRequest(`/v1/campaigns/${id}/amend`, { method: 'POST', body: JSON.stringify({ changes: changes(), confirm: true }) }); emitDataChanged('wallet', 'challenges'); setPreview(null); setEditing(false); setDone('Changes saved. Everyone now sees the updated campaign.'); await load(); }
    catch (caught) { setError(caught instanceof Error ? caught.message : 'Changes were not applied. Nothing moved.'); } finally { setBusy(false); }
  }
  function confirmCancel() {
    Alert.alert('Cancel this campaign?', `Nobody has joined, so the full ${ckbText(manage?.escrowShannons)} returns to your wallet. This cannot be undone.`, [{ text: 'Keep it', style: 'cancel' }, { text: 'Cancel campaign', style: 'destructive', onPress: () => { void (async () => {
      setBusy(true); try { await apiRequest(`/v1/campaigns/${id}/cancel`, { method: 'POST', body: JSON.stringify({ confirm: true }) }); emitDataChanged('wallet', 'challenges'); setDone('Campaign cancelled. The funding is back in your wallet.'); await load(); } catch (caught) { setError(caught instanceof Error ? caught.message : 'Could not cancel.'); } finally { setBusy(false); }
    })(); } }]);
  }
  const life = manage?.lifecycle; const fl = manage?.fields;
  const input = (label: string, value: string, set: (v: string) => void, ed: Field | undefined, extra: object = {}) => <View style={styles.field}><Text style={styles.fieldLabel}>{label}</Text>
    <TextInput accessibilityLabel={label} editable={Boolean(ed?.editable)} onChangeText={v => { set(v); setPreview(null); }} style={[styles.input, !ed?.editable && styles.inputOff]} value={value} {...extra} />
    {ed && !ed.editable ? <Text style={styles.why}>{ed.reason}</Text> : ed?.note ? <Text style={styles.hint}>{ed.note}</Text> : null}</View>;
  const dateInput = (label: string, key: 'startsOn' | 'endsOn' | 'claimDeadline', ed: Field | undefined) => ed?.editable
    ? <View style={styles.field}><DateField label={label} value={f[key]} onChange={v => { setF(p => ({ ...p, [key]: v })); setPreview(null); }} />{ed.note ? <Text style={styles.hint}>{ed.note}</Text> : null}</View>
    : <View style={styles.field}><Text style={styles.fieldLabel}>{label}</Text><Text style={styles.fixed}>{f[key] ? niceDay(f[key]) : ''}</Text><Text style={styles.why}>{ed?.reason}</Text></View>;

  return <SafeAreaView style={styles.safe} edges={['top', 'bottom']}><KeyboardAwareScrollView contentContainerStyle={styles.content}>
    <View style={styles.header}><Pressable accessibilityLabel="Back" onPress={() => router.back()} style={styles.back}><ArrowLeft color={colors.forest} size={22} /></Pressable><Text style={styles.heading}>Manage campaign</Text><View style={styles.back} /></View>
    {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
    {done ? <Text accessibilityRole="alert" style={styles.ok}>{done}</Text> : null}
    {detail && manage && life ? <>
      <View style={styles.card}>
        <View style={styles.rowBetween}><Text style={styles.title} numberOfLines={2}>{detail.title}</Text><StatusPill label={life.label.toUpperCase()} tone={life.state === 'open' ? 'success' : 'neutral'} /></View>
        <Text style={styles.body}>{goalLine(detail.reward_summary, detail.target_steps)} · {earnLine(detail.reward_summary, detail.reward_per_user)}</Text>
        <Text style={styles.body}>{niceDay(detail.starts_on)} to {niceDay(detail.ends_on)} · claim by {niceDay(detail.claim_deadline ?? detail.ends_on)}</Text>
        <Text style={styles.body}>Reward pool for participants: <Text style={styles.strong}>{manage.pool.known && manage.pool.poolShannons ? ckbText(manage.pool.poolShannons) : 'not limited'}</Text> ({manage.pool.places ?? '?'} places × {ckbText(manage.pool.maxPerPerson)} most each)</Text>
        <Text style={styles.body}>Your funding: {ckbText(detail.budget_shannons)}{manage.pool.known && manage.pool.unallocatedShannons && manage.pool.unallocatedShannons !== '0' ? ` · unallocated ${ckbText(manage.pool.unallocatedShannons)} (stays yours)` : ''}</Text>
        <Text style={styles.body}>{manage.counts.joined} joined · {detail.allocation?.places ? `${detail.allocation.places.available} of ${detail.allocation.places.total} places open` : 'places not limited'} · held for rewards {ckbText(manage.escrowShannons)}</Text>
        {life.state === 'upcoming' ? <Text style={styles.hint}>{life.joinNote}</Text> : null}
      </View>

      <View style={styles.card}>
        <Text style={styles.section}>Actions</Text>
        <ActionButton label="Share image" tone="light" onPress={() => setShareOpen(true)} />
        <ActionButton label="Share link" tone="light" onPress={() => { void Share.share({ message: `Join "${detail.title}" on Walk, a sponsored walking challenge (test network, no real money): ${API_URL}/c/${detail.id}`, title: 'Walk challenge' }); }} />
        <ActionButton label="Participants and activity review" tone="light" onPress={() => router.push({ pathname: '/challenges/[id]', params: { id: detail.id } })} />
        <ActionButton label="Funding and rewards (sponsor dashboard)" tone="light" onPress={() => router.push('/sponsor-dashboard')} />
        {manage.canClose ? <ActionButton label="Close campaign and recover unused funds" tone="light" onPress={() => router.push('/sponsor-dashboard')} /> : <Text style={styles.hint}>{manage.closeNote}</Text>}
        {manage.canCancel ? <ActionButton label="Cancel campaign and refund" tone="light" onPress={confirmCancel} busy={busy} /> : <Text style={styles.hint}>{manage.cancelNote}</Text>}
      </View>

      {!['cancelled', 'closed', 'completed'].includes(life.state) ? <View style={styles.card}>
        <View style={styles.rowBetween}><Text style={styles.section}>Edit campaign</Text><Pressable accessibilityRole="button" onPress={() => { setEditing(v => !v); setPreview(null); setDone(''); }}><Text style={styles.link}>{editing ? 'Close editor' : 'Edit'}</Text></Pressable></View>
        {!editing ? <Text style={styles.hint}>{manage.counts.joined > 0 ? 'People have joined, so only changes that help them are allowed: more time, more places, a lower step goal, text edits.' : life.state === 'upcoming' ? 'Nobody has joined yet, so nearly everything can still change.' : 'The campaign has started: you can extend dates, add places and edit text.'}</Text> : <>
          {input('Name', f.title, v => setF(p => ({ ...p, title: v })), fl?.title, { maxLength: 80 })}
          {input('Description', f.description, v => setF(p => ({ ...p, description: v })), fl?.description, { multiline: true, maxLength: 500 })}
          {dateInput('Starts', 'startsOn', fl?.startsOn)}{dateInput('Ends', 'endsOn', fl?.endsOn)}{dateInput('Claim deadline', 'claimDeadline', fl?.claimDeadline)}
          {detail.milestones ? <View style={styles.field}><Text style={styles.fieldLabel}>Milestones (steps and reward in CKB)</Text>
            {f.ms.map((m, i) => <View key={i} style={styles.rowBetween}>
              <TextInput accessibilityLabel={`Milestone ${i + 1} steps`} editable={Boolean(fl?.rewards.editable)} keyboardType="number-pad" onChangeText={v => { setF(p => ({ ...p, ms: p.ms.map((x, j) => j === i ? { ...x, steps: v } : x) })); setPreview(null); }} style={[styles.input, styles.half, !fl?.rewards.editable && styles.inputOff]} value={m.steps} />
              <TextInput accessibilityLabel={`Milestone ${i + 1} reward`} editable={Boolean(fl?.rewards.editable)} keyboardType="decimal-pad" onChangeText={v => { setF(p => ({ ...p, ms: p.ms.map((x, j) => j === i ? { ...x, ckb: v } : x) })); setPreview(null); }} style={[styles.input, styles.half, !fl?.rewards.editable && styles.inputOff]} value={m.ckb} /></View>)}
            {!fl?.rewards.editable ? <Text style={styles.why}>{fl?.rewards.reason}</Text> : null}</View>
            : <>{input('Step goal', f.target, v => setF(p => ({ ...p, target: v })), fl?.targetSteps, { keyboardType: 'number-pad' })}{input('Reward per finisher (CKB)', f.reward, v => setF(p => ({ ...p, reward: v })), fl?.rewards, { keyboardType: 'decimal-pad' })}</>}
          {input('Reward places', f.places, v => setF(p => ({ ...p, places: v })), fl?.places, { keyboardType: 'number-pad' })}
          {input('Total budget (CKB)', f.budget, v => setF(p => ({ ...p, budget: v })), fl?.budget, { keyboardType: 'decimal-pad' })}
          <View style={styles.field}><Text style={styles.fieldLabel}>Cover artwork</Text><CoverPicker value={cover} onChange={v => { setCover(v); setPreview(null); }} /><Text style={styles.why}>Artwork only. It never changes rewards, places or funding, so you can change it at any time. Uploading your own image is planned.</Text></View>
          <Text style={styles.hint}>Visibility and invitation settings are not available yet.</Text>
          {!preview ? <ActionButton label="Review changes" busy={busy} onPress={review} /> : <View style={styles.review}>
            <Text style={styles.section}>Review</Text>
            {preview.problems.map(p => <Text key={p} accessibilityRole="alert" style={styles.error}>{p}</Text>)}
            {preview.ok ? <>
              {preview.summaries.map(s => <Text key={s} style={styles.body}>• {s}</Text>)}
              <Text style={styles.body}>Budget: {ckbText(preview.before.budgetShannons)} → {ckbText(preview.after.budgetShannons)} · Places: {preview.before.places} → {preview.after.places}</Text>
              <Text style={styles.body}>Most one person can earn: {ckbText(preview.before.maxPerPersonShannons)} → {ckbText(preview.after.maxPerPersonShannons)} · Unallocated: {ckbText(preview.after.unallocatedShannons)}</Text>
              {BigInt(preview.additionalFundingShannons) > 0n ? <Text style={styles.body}>Additional funding from your wallet: {ckbText(preview.additionalFundingShannons)} (you have {ckbText(preview.walletAvailableShannons)})</Text> : null}
              {BigInt(preview.refundShannons) > 0n ? <Text style={styles.body}>Returned to your wallet: {ckbText(preview.refundShannons)} (money nobody is owed)</Text> : null}
              <ActionButton label="Apply changes" busy={busy} onPress={apply} />
            </> : null}
            <Pressable accessibilityRole="button" onPress={() => setPreview(null)} style={{ minHeight: 44, justifyContent: 'center' }}><Text style={styles.link}>Keep editing</Text></Pressable>
          </View>}
        </>}
      </View> : null}

      {manage.revisions.length ? <View style={styles.card}><Text style={styles.section}>Change history</Text>{manage.revisions.map(r => <View key={r.id}><Text style={styles.body}>{niceDateTime(r.at)}: {r.summary}{r.fundingDeltaShannons !== '0' ? ` (${BigInt(r.fundingDeltaShannons) > 0n ? '+' : '−'}${ckbText(r.fundingDeltaShannons.replace('-', ''))})` : ''}</Text></View>)}</View> : null}
    </> : error ? null : <Text style={styles.body}>Loading…</Text>}
  </KeyboardAwareScrollView>{detail && manage ? <ShareSheet visible={shareOpen} onClose={() => setShareOpen(false)} data={campaignShareData({ ...detail, cover: manage.cover, reward_pool: manage.pool, lifecycle: manage.lifecycle }, `${API_URL}/c/${detail.id}`)} /> : null}</SafeAreaView>;
}
const styles = StyleSheet.create({
  strong: { fontWeight: '900', color: colors.forest },
  safe: { backgroundColor: colors.background, flex: 1 }, content: { gap: 14, padding: 20, paddingBottom: 60 },
  header: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }, back: { paddingVertical: 8, width: 40 }, heading: { color: colors.ink, fontSize: 18, fontWeight: '800' },
  card: { backgroundColor: '#FFFFFF', borderColor: colors.border, borderRadius: 20, borderWidth: 1, gap: 10, padding: 16 }, rowBetween: { alignItems: 'center', flexDirection: 'row', gap: 10, justifyContent: 'space-between' },
  title: { color: colors.ink, flex: 1, fontSize: 18, fontWeight: '800' }, section: { color: colors.ink, fontSize: 16, fontWeight: '800' }, body: { color: colors.muted, fontSize: 14, lineHeight: 20 }, hint: { color: colors.muted, fontSize: 13, lineHeight: 18 },
  field: { gap: 4 }, fieldLabel: { color: colors.ink, fontSize: 13, fontWeight: '700' }, input: { backgroundColor: '#FFFFFF', borderColor: colors.border, borderRadius: 12, borderWidth: 1, color: colors.ink, fontSize: 16, minHeight: 46, paddingHorizontal: 12 },
  inputOff: { backgroundColor: '#EEF0E8', color: colors.muted }, half: { flex: 1 }, fixed: { color: colors.ink, fontSize: 15 }, why: { color: '#8A5D12', fontSize: 12, lineHeight: 17 },
  review: { backgroundColor: '#F3F6EC', borderRadius: 14, gap: 8, padding: 12 }, error: { color: '#A33A2C', fontSize: 14, lineHeight: 20 }, ok: { color: colors.forest, fontSize: 14, fontWeight: '700' }, link: { color: colors.forest, fontWeight: '700', textDecorationLine: 'underline' },
});
