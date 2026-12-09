import { router } from 'expo-router';
import { Share2 } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Pressable, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import { KeyboardAwareScrollView as ScrollView } from '../src/components/keyboard';
import { SafeAreaView } from 'react-native-safe-area-context';

import { apiRequest } from '../src/api/client';
import { ActionButton, PageHeader, StatusPill } from '../src/components/ui';
import { colors } from '../src/theme';

type CreatedChallenge = { id: string; title?: string; funding_invoice: string; funding_payment_hash: string; funding_status: 'pending' | 'confirmed' | 'failed'; status: string };
export default function SponsorRoute() {
  const today = new Date(); const nextWeek = new Date(today); nextWeek.setDate(nextWeek.getDate() + 7);
  const [title, setTitle] = useState(''); const [description, setDescription] = useState(''); const [target, setTarget] = useState('50000'); const [rewardCkb, setRewardCkb] = useState('1'); const [budgetCkb, setBudgetCkb] = useState('1'); const [startsOn, setStartsOn] = useState(dateKey(today)); const [endsOn, setEndsOn] = useState(dateKey(nextWeek)); const [maxPeople, setMaxPeople] = useState(''); const [useMilestones, setUseMilestones] = useState(false); const [cumulative, setCumulative] = useState(true);
  const [ms, setMs] = useState([{ steps: '5000', ckb: '0.1' }, { steps: '10000', ckb: '0.2' }, { steps: '20000', ckb: '0.3' }]);
  const [created, setCreated] = useState<CreatedChallenge | null>(null); const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const validAmounts = validCkb(rewardCkb) && validCkb(budgetCkb) && Number(budgetCkb) >= Number(rewardCkb);
  const dateValid = /^\d{4}-\d{2}-\d{2}$/.test(startsOn) && /^\d{4}-\d{2}-\d{2}$/.test(endsOn) && startsOn <= endsOn;
  const maxPeopleNum = maxPeople.trim() === '' ? null : Number(maxPeople);
  const maxPeopleValid = maxPeopleNum === null || (Number.isInteger(maxPeopleNum) && maxPeopleNum >= 1 && (useMilestones || (validAmounts && maxPeopleNum * Number(rewardCkb) <= Number(budgetCkb) + 1e-9)));
  const msRows = ms.filter(row => row.steps.trim() || row.ckb.trim());
  const msValid = !useMilestones || (msRows.length >= 1 && msRows.every((row, i) => Number.isInteger(Number(row.steps)) && Number(row.steps) > 0 && validCkb(row.ckb) && (i === 0 || Number(row.steps) > Number(msRows[i - 1].steps))));
  const msPerPerson = useMilestones && msValid ? (cumulative ? msRows.reduce((sum, row) => sum + Number(row.ckb), 0) : Math.max(...msRows.map(row => Number(row.ckb)))) : 0;
  const msPeople = maxPeopleNum ?? 0;
  const msBudgetOk = !useMilestones || (msValid && msPeople >= 1 && msPerPerson * msPeople <= Number(budgetCkb) + 1e-9);
  const valid = (useMilestones ? msBudgetOk && validCkb(budgetCkb) && Number.isInteger(Number(target)) && Number(target) > 0 && title.trim().length >= 3 && dateValid : true) && maxPeopleValid && title.trim().length >= 3 && Number.isInteger(Number(target)) && Number(target) > 0 && validAmounts && dateValid;

  async function create() {
    if (!valid) { setError('Check the goal, dates, and reward amounts. Budget must cover at least one reward.'); return; }
    try {
      setBusy(true); setError('');
      const result = await apiRequest<CreatedChallenge>('/v1/sponsor/challenges', { method: 'POST', body: JSON.stringify({ title, description, targetSteps: Number(target), startsOn, endsOn, rewardPerUser: ckbToShannons(rewardCkb), budgetShannons: ckbToShannons(budgetCkb), ...(maxPeopleNum ? { maxRewardedParticipants: maxPeopleNum } : {}), ...(useMilestones ? { cumulative, milestones: msRows.map((row, i) => ({ title: `Milestone ${i + 1}`, targetSteps: Number(row.steps), rewardShannons: ckbToShannons(row.ckb) })) } : {}) }) });
      setCreated(result);
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'Could not create this challenge.'); }
    finally { setBusy(false); }
  }
  async function verifyFunding(showBusy = true) {
    if (!created) return;
    try { if (showBusy) setBusy(true); setError(''); const result = await apiRequest<CreatedChallenge>(`/v1/challenges/${created.id}/verify-funding`, { method: 'POST', body: '{}' }); setCreated(result); }
    catch (caught) { if (showBusy) setError(caught instanceof Error ? caught.message : 'Could not check funding yet.'); }
    finally { if (showBusy) setBusy(false); }
  }
  useEffect(() => {
    const challengeId = created?.id;
    const fundingStatus = created?.funding_status;
    if (!challengeId || fundingStatus !== 'pending') return;
    let live = true;
    const timer = setInterval(() => {
      void apiRequest<CreatedChallenge>(`/v1/challenges/${challengeId}/verify-funding`, { method: 'POST', body: '{}' })
        .then(result => { if (live) setCreated(result); })
        .catch(() => undefined);
    }, 15_000);
    return () => { live = false; clearInterval(timer); };
  }, [created?.id, created?.funding_status]);

  return <SafeAreaView edges={['top']} style={styles.screen}><ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
    <Pressable accessibilityRole="button" onPress={() => router.back()} style={styles.back}><Text style={styles.backText}>‹  Challenges</Text></Pressable>
    <PageHeader eyebrow="SPONSOR A WALK" title={created ? (created.funding_status === 'confirmed' ? 'Your challenge is live.' : 'Fund the reward pool.') : 'Put good movement in reach.'} intro={created ? 'Walk checks the payment directly before inviting participants.' : 'Set a step target, dates, and a reward. The challenge opens only after the full budget arrives.'} />
    {created ? <View style={styles.invoiceCard}>
      <StatusPill label={created.funding_status === 'confirmed' ? 'FUNDING CONFIRMED' : 'WAITING FOR PAYMENT'} tone={created.funding_status === 'confirmed' ? 'success' : 'warning'} />
      <Text style={styles.invoiceTitle}>{created.title || title}</Text>
      <Text style={styles.note}>{created.funding_status === 'confirmed' ? 'The paid invoice is verified. Walkers can now join when the challenge dates begin.' : 'Send the exact reward budget on the CKB testnet demo network. The challenge remains closed until it settles.'}</Text>
      {created.funding_status !== 'confirmed' ? <><Text style={styles.amount}>Pool: {budgetCkb} CKB · {Math.floor(Number(budgetCkb) / Number(rewardCkb))} possible rewards</Text><View style={styles.invoiceBox}><Text selectable style={styles.invoice}>{created.funding_invoice}</Text></View><Pressable accessibilityRole="button" onPress={() => void Share.share({ title: 'Walk sponsor funding', message: created.funding_invoice }, { dialogTitle: 'Share funding invoice' })} style={styles.share}><Share2 color={colors.lime} size={17}/><Text style={styles.shareText}>Share funding invoice</Text></Pressable></> : null}
      {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
      {created.funding_status === 'confirmed' ? <ActionButton label="See your challenge" onPress={() => router.replace({ pathname: '/challenges/[id]', params: { id: created.id } })} tone="lime" /> : <ActionButton busy={busy} label="Check payment status" onPress={() => verifyFunding(true)} tone="lime" />}
    </View> : <View style={styles.form}>
      <Text style={styles.label}>Challenge name</Text><TextInput accessibilityLabel="Challenge name" maxLength={80} onChangeText={setTitle} placeholder="A week of fresh air" placeholderTextColor={colors.muted} style={styles.input} value={title}/>
      <Text style={styles.label}>What’s the challenge about?</Text><TextInput accessibilityLabel="Challenge description" multiline maxLength={500} onChangeText={setDescription} placeholder="Invite people to build a steady walking habit." placeholderTextColor={colors.muted} style={[styles.input, styles.multiline]} value={description}/>
      <Text style={styles.label}>Step goal per participant</Text><TextInput accessibilityLabel="Step goal per participant" keyboardType="number-pad" onChangeText={setTarget} placeholder="50,000" placeholderTextColor={colors.muted} style={styles.input} value={target}/>
      <View style={styles.row}><View style={styles.flex}><Text style={styles.label}>Starts · YYYY-MM-DD</Text><TextInput accessibilityLabel="Challenge start date" onChangeText={setStartsOn} placeholder="2026-12-07" placeholderTextColor={colors.muted} style={styles.input} value={startsOn}/></View><View style={styles.flex}><Text style={styles.label}>Ends · YYYY-MM-DD</Text><TextInput accessibilityLabel="Challenge end date" onChangeText={setEndsOn} placeholder="2026-12-14" placeholderTextColor={colors.muted} style={styles.input} value={endsOn}/></View></View>
      <View style={styles.row}><View style={styles.flex}><Text style={styles.label}>Reward per finisher · CKB</Text><TextInput accessibilityLabel="Reward per finisher in CKB" keyboardType="decimal-pad" onChangeText={setRewardCkb} placeholder="1" placeholderTextColor={colors.muted} style={styles.input} value={rewardCkb}/></View><View style={styles.flex}><Text style={styles.label}>Total budget · CKB</Text><TextInput accessibilityLabel="Total challenge budget in CKB" keyboardType="decimal-pad" onChangeText={setBudgetCkb} placeholder="10" placeholderTextColor={colors.muted} style={styles.input} value={budgetCkb}/></View></View>
      <Pressable accessibilityRole="switch" accessibilityState={{ checked: useMilestones }} onPress={() => setUseMilestones(v => !v)} style={styles.budget}><Text style={styles.budgetTitle}>{useMilestones ? 'Reward type: milestones' : 'Reward type: one reward per finisher'}</Text><Text style={styles.budgetCopy}>{useMilestones ? 'People earn smaller rewards as they pass step milestones. Tap to go back to one reward.' : 'Tap to pay smaller rewards at several step milestones instead.'}</Text></Pressable>
      {useMilestones ? <View>
        <Pressable accessibilityRole="switch" accessibilityState={{ checked: cumulative }} onPress={() => setCumulative(v => !v)}><Text style={styles.formNote}>{cumulative ? 'Cumulative: every milestone reached pays. Tap to pay only the highest reached.' : 'Highest only: just the best milestone reached pays. Tap to make every milestone pay.'}</Text></Pressable>
        {ms.map((row, i) => <View key={i} style={styles.row}><View style={styles.flex}><Text style={styles.label}>Milestone {i + 1} steps</Text><TextInput accessibilityLabel={`Milestone ${i + 1} steps`} keyboardType="number-pad" onChangeText={v => setMs(list => list.map((r, j) => j === i ? { ...r, steps: v } : r))} placeholderTextColor={colors.muted} style={styles.input} value={row.steps}/></View><View style={styles.flex}><Text style={styles.label}>Reward · CKB</Text><TextInput accessibilityLabel={`Milestone ${i + 1} reward in CKB`} keyboardType="decimal-pad" onChangeText={v => setMs(list => list.map((r, j) => j === i ? { ...r, ckb: v } : r))} placeholderTextColor={colors.muted} style={styles.input} value={row.ckb}/></View></View>)}
        <Text style={styles.formNote}>{msBudgetOk ? `Most one person can earn: ${+msPerPerson.toFixed(8)} CKB. With ${msPeople} people the most you can owe is ${+(msPerPerson * msPeople).toFixed(8)} CKB, covered by your ${budgetCkb} CKB budget.` : 'Set increasing step targets, a reward for each, a maximum number of people below, and a budget that covers the most you could owe.'}</Text>
      </View> : null}
      <Text style={styles.label}>Maximum people rewarded · optional</Text><TextInput accessibilityLabel="Maximum people rewarded" keyboardType="number-pad" onChangeText={setMaxPeople} placeholder="Leave empty to reward as many as the budget funds" placeholderTextColor={colors.muted} style={styles.input} value={maxPeople}/>
      {maxPeopleNum !== null ? <Text style={styles.formNote}>{maxPeopleValid ? `Most you can owe: ${maxPeopleNum} × ${rewardCkb} CKB = ${+(maxPeopleNum * Number(rewardCkb)).toFixed(8)} CKB. Anyone after place ${maxPeopleNum} is told the places are gone.` : 'That many rewards would cost more than the budget. Lower the number or raise the budget.'}</Text> : null}
      <View style={styles.budget}><Text style={styles.budgetTitle}>Budget check</Text><Text style={styles.budgetCopy}>{validAmounts ? `${budgetCkb} CKB covers up to ${Math.floor(Number(budgetCkb) / Number(rewardCkb))} reward${Math.floor(Number(budgetCkb) / Number(rewardCkb)) === 1 ? '' : 's'}. This demo sponsor account is capped at 1 CKB total on testnet.` : 'Set a positive reward and a budget that can cover it.'}</Text></View>
      {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
      <ActionButton busy={busy} disabled={!valid} label="Create funding invoice" onPress={create}/>
      <Text style={styles.demoNote}>Testnet only. No real funds are used. Your total demo sponsorship is limited to 1 CKB.</Text>
    </View>}
  </ScrollView></SafeAreaView>;
}

function validCkb(value: string) { return /^\d+(\.\d{1,8})?$/.test(value.trim()) && Number(value) > 0; }
function dateKey(value: Date) { return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`; }
function ckbToShannons(value: string) { const [whole = '0', fraction = ''] = value.trim().split('.'); return (BigInt(whole || '0') * 100000000n + BigInt((fraction + '00000000').slice(0, 8))).toString(); }
const styles = StyleSheet.create({ screen: { backgroundColor: colors.background, flex: 1 }, content: { paddingHorizontal: 22, paddingTop: 12, paddingBottom: 36 }, back: { alignSelf: 'flex-start', justifyContent: 'center', minHeight: 42, paddingRight: 12 }, backText: { color: colors.forest, fontSize: 14, fontWeight: '800' }, form: { marginTop: 2 }, label: { color: colors.forest, fontSize: 11, fontWeight: '900', marginBottom: 6, marginTop: 15 }, input: { backgroundColor: '#FFFEFA', borderColor: colors.border, borderRadius: 12, borderWidth: 1, color: colors.ink, fontSize: 14, minHeight: 48, paddingHorizontal: 13 }, multiline: { minHeight: 77, paddingTop: 12, textAlignVertical: 'top' }, row: { flexDirection: 'row', gap: 10 }, flex: { flex: 1 }, budget: { backgroundColor: '#E8F0D6', borderRadius: 13, marginVertical: 15, padding: 13 }, budgetTitle: { color: colors.forest, fontSize: 12, fontWeight: '900' }, budgetCopy: { color: colors.forestSoft, fontSize: 11, lineHeight: 16, marginTop: 4 }, error: { color: colors.danger, fontSize: 12, marginBottom: 11 }, demoNote: { color: colors.muted, fontSize: 10, lineHeight: 15, marginTop: 12, textAlign: 'center' }, invoiceCard: { backgroundColor: colors.forest, borderRadius: 21, gap: 13, marginTop: 4, padding: 19 }, invoiceTitle: { color: '#FFFFFF', fontSize: 23, fontWeight: '900' }, note: { color: '#D6E0DA', fontSize: 12, lineHeight: 18 }, formNote: { color: colors.muted, fontSize: 13, lineHeight: 19, marginVertical: 6 }, amount: { color: colors.lime, fontSize: 13, fontWeight: '900' }, invoiceBox: { backgroundColor: '#0E3025', borderRadius: 12, padding: 12 }, invoice: { color: '#E1E9E4', fontSize: 10, lineHeight: 16 }, share: { alignItems: 'center', alignSelf: 'flex-start', flexDirection: 'row', gap: 8, minHeight: 42, paddingHorizontal: 5 }, shareText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' } });
