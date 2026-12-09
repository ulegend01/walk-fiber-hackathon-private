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
  const [step, setStep] = useState(0); const [claimDeadline, setClaimDeadline] = useState('');
  // ---- exact integer maths (shannons) for the liability preview; mirrors the server's rules ----
  const msRows = ms.filter(row => row.steps.trim() || row.ckb.trim());
  const msValid = msRows.length >= 1 && msRows.every((row, i) => Number.isInteger(Number(row.steps)) && Number(row.steps) > 0 && validCkb(row.ckb) && (i === 0 || Number(row.steps) > Number(msRows[i - 1].steps)));
  const budgetS = validCkb(budgetCkb) ? BigInt(ckbToShannons(budgetCkb)) : 0n;
  const rewardS = validCkb(rewardCkb) ? BigInt(ckbToShannons(rewardCkb)) : 0n;
  const tiers = useMilestones && msValid ? msRows.map(row => BigInt(ckbToShannons(row.ckb))) : [];
  const perPerson = useMilestones ? (tiers.length ? (cumulative ? tiers.reduce((a, b) => a + b, 0n) : tiers.reduce((a, b) => (b > a ? b : a), 0n)) : 0n) : rewardS;
  const typedPeople = maxPeople.trim() === '' ? null : (/^\d+$/.test(maxPeople.trim()) ? BigInt(maxPeople.trim()) : -1n);
  const derivedPeople = perPerson > 0n ? budgetS / perPerson : 0n;
  const people = typedPeople === null ? derivedPeople : typedPeople;
  const liability = people > 0n ? people * perPerson : 0n;
  const peopleValid = typedPeople === null || (typedPeople >= 1n && typedPeople * perPerson <= budgetS);
  const budgetCovers = perPerson > 0n && people >= 1n && liability <= budgetS;
  const unusedS = budgetS > liability ? budgetS - liability : 0n;
  const shortfallS = liability > budgetS ? liability - budgetS : 0n;
  const dateOk = /^\d{4}-\d{2}-\d{2}$/.test(startsOn) && /^\d{4}-\d{2}-\d{2}$/.test(endsOn) && startsOn <= endsOn;
  const claimOk = claimDeadline.trim() === '' || (/^\d{4}-\d{2}-\d{2}$/.test(claimDeadline.trim()) && claimDeadline.trim() >= endsOn);
  const goalOk = useMilestones ? msValid : Number.isInteger(Number(target)) && Number(target) > 0;
  const stepOk = [title.trim().length >= 3 && dateOk, goalOk, validCkb(budgetCkb) && (useMilestones || validCkb(rewardCkb)) && peopleValid && budgetCovers, claimOk];
  const valid = stepOk.every(Boolean);
  const ckbText = (value: bigint) => { const whole = value / 100000000n; const frac = (value % 100000000n).toString().padStart(8, '0').replace(/0+$/, ''); return `${whole.toLocaleString()}${frac ? '.' + frac : ''}`; };

  async function create() {
    if (!valid) { setError('Check the goal, dates, and reward amounts. Budget must cover at least one reward.'); return; }
    try {
      setBusy(true); setError('');
      const result = await apiRequest<CreatedChallenge>('/v1/sponsor/challenges', { method: 'POST', body: JSON.stringify({ title, description, targetSteps: Number(target), startsOn, endsOn, rewardPerUser: ckbToShannons(rewardCkb), budgetShannons: ckbToShannons(budgetCkb), ...(typedPeople !== null ? { maxRewardedParticipants: Number(typedPeople) } : {}), ...(claimDeadline.trim() ? { claimDeadline: claimDeadline.trim() } : {}), ...(useMilestones ? { cumulative, milestones: msRows.map((row, i) => ({ title: `Milestone ${i + 1}`, targetSteps: Number(row.steps), rewardShannons: ckbToShannons(row.ckb) })) } : {}) }) });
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
      <Text style={styles.stepTitle}>Step {step + 1} of 4 · {['Campaign details', 'Activity and rewards', 'People and budget', 'Review and fund'][step]}</Text>
      {step === 0 ? <View>
        <Text style={styles.label}>Challenge name</Text><TextInput accessibilityLabel="Challenge name" maxLength={80} onChangeText={setTitle} placeholder="A week of fresh air" placeholderTextColor={colors.muted} style={styles.input} value={title}/>
        <Text style={styles.label}>What’s the challenge about?</Text><TextInput accessibilityLabel="Challenge description" multiline maxLength={500} onChangeText={setDescription} placeholder="Invite people to build a steady walking habit." placeholderTextColor={colors.muted} style={[styles.input, styles.multiline]} value={description}/>
        <View style={styles.row}><View style={styles.flex}><Text style={styles.label}>Starts · YYYY-MM-DD</Text><TextInput accessibilityLabel="Challenge start date" onChangeText={setStartsOn} placeholder="2026-12-07" placeholderTextColor={colors.muted} style={styles.input} value={startsOn}/></View><View style={styles.flex}><Text style={styles.label}>Ends · YYYY-MM-DD</Text><TextInput accessibilityLabel="Challenge end date" onChangeText={setEndsOn} placeholder="2026-12-14" placeholderTextColor={colors.muted} style={styles.input} value={endsOn}/></View></View>
        {!dateOk ? <Text style={styles.formNote}>Use dates like 2026-12-14, with the end on or after the start.</Text> : null}
        <Text style={styles.formNote}>Cover artwork and visibility settings are planned. For now campaigns are visible to signed-in Walk users.</Text>
      </View> : null}
      {step === 1 ? <View>
        <Pressable accessibilityRole="switch" accessibilityState={{ checked: useMilestones }} onPress={() => setUseMilestones(v => !v)} style={styles.budget}><Text style={styles.budgetTitle}>{useMilestones ? 'Reward type: milestones' : 'Reward type: one reward per finisher'}</Text><Text style={styles.budgetCopy}>{useMilestones ? 'People earn smaller rewards as they pass step milestones. Tap to go back to one reward.' : 'Tap to pay smaller rewards at several step milestones instead.'}</Text></Pressable>
        {useMilestones ? <View>
          <Pressable accessibilityRole="switch" accessibilityState={{ checked: cumulative }} onPress={() => setCumulative(v => !v)} style={styles.budget}><Text style={styles.budgetTitle}>{cumulative ? 'Cumulative: every milestone reached pays' : 'Highest only: just the best milestone reached pays'}</Text><Text style={styles.budgetCopy}>{cumulative ? 'Tap to pay only the highest milestone instead.' : 'Participants claim once the campaign ends or they reach the top milestone. Tap to pay every milestone instead.'}</Text></Pressable>
          {ms.map((row, i) => <View key={i} style={styles.row}><View style={styles.flex}><Text style={styles.label}>Milestone {i + 1} steps</Text><TextInput accessibilityLabel={`Milestone ${i + 1} steps`} keyboardType="number-pad" onChangeText={v => setMs(list => list.map((r, j) => j === i ? { ...r, steps: v } : r))} placeholderTextColor={colors.muted} style={styles.input} value={row.steps}/></View><View style={styles.flex}><Text style={styles.label}>Reward · CKB</Text><TextInput accessibilityLabel={`Milestone ${i + 1} reward in CKB`} keyboardType="decimal-pad" onChangeText={v => setMs(list => list.map((r, j) => j === i ? { ...r, ckb: v } : r))} placeholderTextColor={colors.muted} style={styles.input} value={row.ckb}/></View></View>)}
          {!msValid ? <Text style={styles.formNote}>Each milestone needs a whole step target higher than the one before, and a reward above zero.</Text> : null}
        </View> : <View><Text style={styles.label}>Step goal per participant</Text><TextInput accessibilityLabel="Step goal per participant" keyboardType="number-pad" onChangeText={setTarget} placeholder="50,000" placeholderTextColor={colors.muted} style={styles.input} value={target}/></View>}
        <Text style={styles.formNote}>Rewards are only available after a participant’s activity is verified. Walk counts the steps recorded after they join.</Text>
      </View> : null}
      {step === 2 ? <View>
        {!useMilestones ? <View><Text style={styles.label}>Reward per finisher · CKB</Text><TextInput accessibilityLabel="Reward per finisher in CKB" keyboardType="decimal-pad" onChangeText={setRewardCkb} placeholder="1" placeholderTextColor={colors.muted} style={styles.input} value={rewardCkb}/></View> : null}
        <Text style={styles.label}>Total budget · CKB</Text><TextInput accessibilityLabel="Total budget in CKB" keyboardType="decimal-pad" onChangeText={setBudgetCkb} placeholder="1" placeholderTextColor={colors.muted} style={styles.input} value={budgetCkb}/>
        <Text style={styles.label}>Maximum people rewarded · optional</Text><TextInput accessibilityLabel="Maximum people rewarded" keyboardType="number-pad" onChangeText={setMaxPeople} placeholder="Leave empty to use everything the budget funds" placeholderTextColor={colors.muted} style={styles.input} value={maxPeople}/>
        <View style={styles.budget}>
          <Text style={styles.budgetTitle}>Budget check (exact)</Text>
          <Text style={styles.budgetCopy}>{perPerson > 0n ? `Most one person can earn: ${ckbText(perPerson)} CKB.\nGuaranteed reward places: ${people.toString()}${typedPeople === null ? ' (worked out from your budget)' : ''}.\nMost you can owe: ${people.toString()} × ${ckbText(perPerson)} = ${ckbText(liability)} CKB.` : 'Enter a reward and budget to see the most you could owe.'}</Text>
          {budgetCovers ? <Text style={styles.budgetCopy}>Your {ckbText(budgetS)} CKB budget covers that{unusedS > 0n ? `, with ${ckbText(unusedS)} CKB left over that you can reclaim after the campaign` : ''}.</Text> : perPerson > 0n && budgetS > 0n ? <Text style={[styles.budgetCopy, { color: colors.danger }]}>{typedPeople !== null && !peopleValid ? `That would cost ${ckbText(liability)} CKB, ${ckbText(shortfallS)} CKB more than your budget. Lower the number or raise the budget.` : 'The budget does not fund even one person’s maximum reward.'}</Text> : null}
        </View>
        <Text style={styles.formNote}>Places are guaranteed: a person who joins gets their reward reserved up front, and joining closes when all places are taken. Nobody can take another person’s reward by claiming faster.</Text>
      </View> : null}
      {step === 3 ? <View>
        <View style={styles.budget}><Text style={styles.budgetTitle}>{title.trim() || 'Untitled campaign'}</Text><Text style={styles.budgetCopy}>{`${startsOn} to ${endsOn}\n${useMilestones ? `Milestones (${cumulative ? 'cumulative' : 'highest only'}): ` + msRows.map(row => `${Number(row.steps).toLocaleString()} steps = ${row.ckb} CKB`).join(' · ') : `Goal: ${Number(target).toLocaleString()} steps, ${rewardCkb} CKB each`}\nGuaranteed places: ${people.toString()}\nMost you can owe: ${ckbText(liability)} CKB of your ${ckbText(budgetS)} CKB budget`}</Text></View>
        <Text style={styles.label}>Claim deadline · optional · YYYY-MM-DD</Text><TextInput accessibilityLabel="Claim deadline" onChangeText={setClaimDeadline} placeholder="Defaults to the end date" placeholderTextColor={colors.muted} style={styles.input} value={claimDeadline}/>
        {!claimOk ? <Text style={styles.formNote}>The claim deadline must be a date on or after the end date.</Text> : null}
        <Text style={styles.formNote}>After the campaign ends and the claim deadline passes, you can close it. Rewards participants earned stay theirs; reservations nobody claimed are released and the unused funds can be returned to your Walk Wallet. Funds are never released while a payout is still uncertain.</Text>
        <Text style={styles.formNote}>Creating the campaign produces a Fiber payment request for the full budget. The campaign opens only after that payment is verified.</Text>
      </View> : null}
      {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
      <View style={styles.navRow}>
        {step > 0 ? <View style={styles.flex}><ActionButton label="Back" tone="light" onPress={() => setStep(step - 1)}/></View> : null}
        <View style={styles.flex}>{step < 3 ? <ActionButton disabled={!stepOk[step]} label="Next" onPress={() => { setError(''); setStep(step + 1); }}/> : <ActionButton busy={busy} disabled={!valid} label="Create funding invoice" onPress={create}/>}</View>
      </View>
      <Text style={styles.demoNote}>Testnet only. No real funds are used. A sponsor account’s total testnet allowance is set by the host; once it is fully allocated, new campaigns are refused until it is raised.</Text>
    </View>}
  </ScrollView></SafeAreaView>;
}

function validCkb(value: string) { return /^\d+(\.\d{1,8})?$/.test(value.trim()) && Number(value) > 0; }
function dateKey(value: Date) { return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`; }
function ckbToShannons(value: string) { const [whole = '0', fraction = ''] = value.trim().split('.'); return (BigInt(whole || '0') * 100000000n + BigInt((fraction + '00000000').slice(0, 8))).toString(); }
const styles = StyleSheet.create({ screen: { backgroundColor: colors.background, flex: 1 }, content: { paddingHorizontal: 22, paddingTop: 12, paddingBottom: 36 }, back: { alignSelf: 'flex-start', justifyContent: 'center', minHeight: 42, paddingRight: 12 }, backText: { color: colors.forest, fontSize: 14, fontWeight: '800' }, form: { marginTop: 2 }, stepTitle: { color: colors.forest, fontSize: 15, fontWeight: '900', marginTop: 6 }, navRow: { flexDirection: 'row', gap: 10 }, label: { color: colors.forest, fontSize: 11, fontWeight: '900', marginBottom: 6, marginTop: 15 }, input: { backgroundColor: '#FFFEFA', borderColor: colors.border, borderRadius: 12, borderWidth: 1, color: colors.ink, fontSize: 14, minHeight: 48, paddingHorizontal: 13 }, multiline: { minHeight: 77, paddingTop: 12, textAlignVertical: 'top' }, row: { flexDirection: 'row', gap: 10 }, flex: { flex: 1 }, budget: { backgroundColor: '#E8F0D6', borderRadius: 13, marginVertical: 15, padding: 13 }, budgetTitle: { color: colors.forest, fontSize: 12, fontWeight: '900' }, budgetCopy: { color: colors.forestSoft, fontSize: 11, lineHeight: 16, marginTop: 4 }, error: { color: colors.danger, fontSize: 12, marginBottom: 11 }, demoNote: { color: colors.muted, fontSize: 10, lineHeight: 15, marginTop: 12, textAlign: 'center' }, invoiceCard: { backgroundColor: colors.forest, borderRadius: 21, gap: 13, marginTop: 4, padding: 19 }, invoiceTitle: { color: '#FFFFFF', fontSize: 23, fontWeight: '900' }, note: { color: '#D6E0DA', fontSize: 12, lineHeight: 18 }, formNote: { color: colors.muted, fontSize: 13, lineHeight: 19, marginVertical: 6 }, amount: { color: colors.lime, fontSize: 13, fontWeight: '900' }, invoiceBox: { backgroundColor: '#0E3025', borderRadius: 12, padding: 12 }, invoice: { color: '#E1E9E4', fontSize: 10, lineHeight: 16 }, share: { alignItems: 'center', alignSelf: 'flex-start', flexDirection: 'row', gap: 8, minHeight: 42, paddingHorizontal: 5 }, shareText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' } });
