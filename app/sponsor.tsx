import { router } from 'expo-router';
import { Check, Circle, Plus, Trash2 } from 'lucide-react-native';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { KeyboardAwareScrollView as ScrollView } from '../src/components/keyboard';
import { SafeAreaView } from 'react-native-safe-area-context';

import { apiRequest, getSharedUser } from '../src/api/client';
import { ActionButton } from '../src/components/ui';
import { DateField, addDaysTo, humanDate, isoOf } from '../src/components/DateField';
import { useWalletStatus } from '../src/data/walletAccess';
import { emitDataChanged, useRefreshOn } from '../src/data/refresh';
import { deleteSponsorDraft, loadSponsorDraft, saveSponsorDraft } from '../src/data/database';
import { colors } from '../src/theme';

type Ms = { steps: string; ckb: string };
type Form = { title: string; description: string; startsOn: string; endsOn: string; useMilestones: boolean; cumulative: boolean; target: string; rewardCkb: string; ms: Ms[]; budgetCkb: string; maxPeople: string; claimDeadline: string; step: number };
type Grant = { capShannons: string | null; allocatedShannons: string; availableShannons: string | null } | null;
const STEP_NAMES = ['Details', 'Rewards', 'Budget', 'Review'];

const today0 = isoOf(new Date());
const freshForm = (): Form => ({ title: '', description: '', startsOn: today0, endsOn: addDaysTo(today0, 7), useMilestones: false, cumulative: true, target: '50000', rewardCkb: '1', ms: [{ steps: '5000', ckb: '0.1' }, { steps: '10000', ckb: '0.2' }, { steps: '20000', ckb: '0.3' }], budgetCkb: '1', maxPeople: '', claimDeadline: '', step: 0 });

export default function SponsorRoute() {
  const [form, setForm] = useState<Form>(freshForm);
  const [owner, setOwner] = useState<string | null | undefined>(undefined);
  const [draftSaved, setDraftSaved] = useState<string | null>(null);
  const [grant, setGrant] = useState<Grant | undefined>(undefined);
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const wallet = useWalletStatus();
  const patch = (next: Partial<Form>) => setForm(current => { const merged = { ...current, ...next }; if (owner) { void saveSponsorDraft(owner, JSON.stringify(merged)).then(() => setDraftSaved(new Date().toISOString())); } return merged; });
  useEffect(() => {
    let live = true;
    void getSharedUser().then(async user => {
      if (!live) return;
      setOwner(user?.id ?? null);
      if (!user) return;
      const saved = await loadSponsorDraft(user.id);
      if (!saved || !live) return;
      try {
        const parsed = { ...freshForm(), ...(JSON.parse(saved.body) as Partial<Form>) };
        // A stale draft can never bypass today's rules: past dates move to today, and the server re-validates everything on create.
        if (parsed.startsOn < today0) { parsed.endsOn = addDaysTo(today0, Math.max(0, daysSpan(parsed.startsOn, parsed.endsOn))); parsed.startsOn = today0; }
        if (parsed.claimDeadline && parsed.claimDeadline < parsed.endsOn) parsed.claimDeadline = '';
        setForm(parsed); setDraftSaved(saved.updatedAt);
      } catch { /* an unreadable draft is ignored */ }
    });
    return () => { live = false; };
  }, []);
  const loadGrant = useCallback(async () => { try { const result = await apiRequest<{ grant: Grant }>('/v1/sponsor/dashboard'); setGrant(result.grant); } catch { setGrant(null); } }, []);
  useRefreshOn(loadGrant, { topics: ['challenges', 'account'] });

  const { title, description, startsOn, endsOn, useMilestones, cumulative, target, rewardCkb, ms, budgetCkb, maxPeople, step } = form;
  const claimDeadline = form.claimDeadline || addDaysTo(endsOn, 7);
  // ---- exact integer maths (shannons); mirrors the server's rules ----
  const msValid = ms.length >= 1 && ms.every((row, i) => /^\d+$/.test(row.steps.trim()) && Number(row.steps) > 0 && validCkb(row.ckb) && (i === 0 || Number(row.steps) > Number(ms[i - 1].steps)));
  const budgetS = validCkb(budgetCkb) ? BigInt(ckbToShannons(budgetCkb)) : 0n;
  const rewardS = validCkb(rewardCkb) ? BigInt(ckbToShannons(rewardCkb)) : 0n;
  const tiers = useMilestones && msValid ? ms.map(row => BigInt(ckbToShannons(row.ckb))) : [];
  const perPerson = useMilestones ? (tiers.length ? (cumulative ? tiers.reduce((a, b) => a + b, 0n) : tiers.reduce((a, b) => (b > a ? b : a), 0n)) : 0n) : rewardS;
  const typedPeople = maxPeople.trim() === '' ? null : (/^\d+$/.test(maxPeople.trim()) ? BigInt(maxPeople.trim()) : -1n);
  const derivedPeople = perPerson > 0n ? budgetS / perPerson : 0n;
  const people = typedPeople === null ? derivedPeople : typedPeople;
  const liability = people > 0n ? people * perPerson : 0n;
  const peopleValid = typedPeople === null || (typedPeople >= 1n && typedPeople * perPerson <= budgetS);
  const budgetCovers = perPerson > 0n && people >= 1n && liability <= budgetS;
  const unusedS = budgetS > liability ? budgetS - liability : 0n;
  const shortfallS = liability > budgetS ? liability - budgetS : 0n;
  const dateOk = startsOn <= endsOn;
  const claimOk = claimDeadline >= endsOn;
  const allowanceLeft = grant && grant.availableShannons !== null ? BigInt(grant.availableShannons) : null;
  const allowanceOk = allowanceLeft === null ? true : budgetS <= allowanceLeft;
  const nameOk = title.trim().length >= 3;
  const goalOk = useMilestones ? msValid : /^\d+$/.test(target.trim()) && Number(target) > 0;
  const stepOk = [nameOk && dateOk, goalOk, validCkb(budgetCkb) && (useMilestones || validCkb(rewardCkb)) && peopleValid && budgetCovers, claimOk];
  const valid = stepOk.every(Boolean);
  const ckbText = (value: bigint) => { const whole = value / 100000000n; const frac = (value % 100000000n).toString().padStart(8, '0').replace(/0+$/, ''); return `${whole.toLocaleString()}${frac ? '.' + frac : ''}`; };

  async function create() {
    if (!valid || !allowanceOk) return;
    try {
      setBusy(true); setError('');
      const result = await apiRequest<{ id: string }>('/v1/sponsor/challenges', { method: 'POST', body: JSON.stringify({ title: title.trim(), description, targetSteps: useMilestones ? Number(ms[ms.length - 1].steps) : Number(target), startsOn, endsOn, rewardPerUser: useMilestones ? perPerson.toString() : ckbToShannons(rewardCkb), budgetShannons: ckbToShannons(budgetCkb), ...(typedPeople !== null ? { maxRewardedParticipants: Number(typedPeople) } : {}), claimDeadline, ...(useMilestones ? { cumulative, milestones: ms.map(row => ({ targetSteps: Number(row.steps), rewardShannons: ckbToShannons(row.ckb) })) } : {}) }) });
      if (owner) await deleteSponsorDraft(owner); emitDataChanged('challenges');
      router.replace({ pathname: '/campaign-funding', params: { id: result.id } });
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'Could not create this campaign.'); }
    finally { setBusy(false); }
  }
  const setMs = (fn: (list: Ms[]) => Ms[]) => patch({ ms: fn(ms) });
  const maxLabel = useMilestones ? (cumulative ? 'Maximum cumulative reward' : 'Maximum single reward (highest tier)') : 'Reward per finisher';

  return <SafeAreaView edges={['top']} style={styles.screen}><ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
    <Pressable accessibilityRole="button" onPress={() => router.back()} style={styles.back}><Text style={styles.backText}>‹  Back</Text></Pressable>
    <Text style={styles.pageTitle}>Sponsor a walk</Text>
    {draftSaved ? <View style={styles.draftRow}><Text style={styles.draftText}>Saved draft · stays on this phone, uses no allowance</Text><Pressable accessibilityRole="button" onPress={() => { if (owner) void deleteSponsorDraft(owner); setForm(freshForm()); setDraftSaved(null); }} style={styles.edit}><Text style={styles.editText}>Discard</Text></Pressable></View> : null}
    <View style={styles.steps} accessibilityLabel={`Step ${step + 1} of 4: ${STEP_NAMES[step]}`}>
      {STEP_NAMES.map((name, i) => <Pressable key={name} accessibilityRole="button" disabled={i > step} onPress={() => patch({ step: i })} style={styles.stepCell}>
        <View style={[styles.stepBar, i <= step && styles.stepBarOn]} /><Text style={[styles.stepName, i === step && styles.stepNameOn]}>{i < step ? '✓ ' : ''}{name}</Text>
      </Pressable>)}
    </View>

    <Text style={styles.allowanceLine}>{grant === undefined ? 'Checking your testnet allowance…' : grant === null ? 'No sponsor allowance on this account.' : (grant.availableShannons === null || grant.capShannons === null ? 'No sponsor limit on this account. Each campaign must be fully funded with testnet CKB.' : `Testnet allowance: ${ckbText(BigInt(grant.availableShannons))} of ${ckbText(BigInt(grant.capShannons))} CKB left`)}{wallet.availableShannons !== null ? ` · Wallet: ${ckbText(BigInt(wallet.availableShannons))} CKB` : ''}</Text>
    {step === 3 && !allowanceOk ? <View style={styles.allowanceBad}><Text style={styles.allowanceWarn}>{allowanceLeft !== null && allowanceLeft === 0n ? 'Your testnet sponsorship allowance has been fully used. You can prepare a draft, but funding is unavailable until additional allowance is authorized.' : `This budget is above your remaining testnet allowance of ${ckbText(allowanceLeft ?? 0n)} CKB. Lower the budget to ${ckbText(allowanceLeft ?? 0n)} CKB or less, or ask the host to authorize more.`}</Text></View> : null}

    <Text style={styles.stepHeading}>{['1. Campaign details', '2. Activity and rewards', '3. Participants and budget', '4. Review and fund'][step]}</Text>

    {step === 0 ? <View>
      <Text style={styles.label}>Challenge name <Text style={styles.req}>(required)</Text></Text>
      <TextInput accessibilityLabel="Challenge name" maxLength={80} onChangeText={v => patch({ title: v })} placeholder="A week of fresh air" placeholderTextColor="#5F6E67" style={styles.input} value={title}/>
      {!nameOk && title.length > 0 ? <Text style={styles.fieldError}>Use at least 3 characters.</Text> : null}
      <Text style={styles.label}>What’s it about? <Text style={styles.opt}>(optional)</Text></Text>
      <TextInput accessibilityLabel="Challenge description" multiline maxLength={500} onChangeText={v => patch({ description: v })} placeholder="Invite people to build a steady walking habit." placeholderTextColor="#5F6E67" style={[styles.input, styles.multiline]} value={description}/>
      <DateField label="Starts" value={startsOn} min={today0} onChange={v => patch({ startsOn: v, ...(endsOn < v ? { endsOn: addDaysTo(v, 7) } : {}) })} presets={[{ label: 'Today', value: today0 }, { label: 'Tomorrow', value: addDaysTo(today0, 1) }]}/>
      <DateField label="Ends" value={endsOn} min={startsOn} onChange={v => patch({ endsOn: v })} presets={[7, 14, 30].map(n => ({ label: `${n} days`, value: addDaysTo(startsOn, n - 1) }))}/>
      {!dateOk ? <Text style={styles.fieldError}>The end date must be on or after the start date.</Text> : <Text style={styles.hint}>{humanDate(startsOn)} to {humanDate(endsOn)}.</Text>}
      <Text style={styles.hint}>Cover artwork and visibility options are planned. For now, campaigns are visible to signed-in Walk users.</Text>
    </View> : null}

    {step === 1 ? <View>
      <Text style={styles.label}>How are people rewarded?</Text>
      <Option selected={!useMilestones} title="One reward per finisher" body="Everyone who reaches the step goal earns the same fixed reward." onPress={() => patch({ useMilestones: false })}/>
      <Option selected={useMilestones} title="Milestone rewards" body="People earn rewards at several step targets as they go." onPress={() => patch({ useMilestones: true })}/>
      {useMilestones ? <View>
        <Text style={styles.label}>If someone passes several milestones</Text>
        <Option selected={cumulative} title="Pay every milestone reached (cumulative)" body="Example: 0.1 + 0.2 + 0.3 CKB = up to 0.6 CKB per person." onPress={() => patch({ cumulative: true })}/>
        <Option selected={!cumulative} title="Pay only the highest milestone (highest only)" body="Example: reaching all three pays 0.3 CKB, the top one only." onPress={() => patch({ cumulative: false })}/>
        <Text style={styles.label}>Milestones</Text>
        {ms.map((row, i) => <View key={i} style={styles.msRow}>
          <View style={styles.flex}><Text style={styles.small}>Step target</Text><TextInput accessibilityLabel={`Milestone ${i + 1} step target`} keyboardType="number-pad" onChangeText={v => setMs(list => list.map((r, j) => j === i ? { ...r, steps: v } : r))} placeholder="5000" placeholderTextColor="#5F6E67" style={styles.input} value={row.steps}/></View>
          <View style={styles.flex}><Text style={styles.small}>Reward (CKB)</Text><TextInput accessibilityLabel={`Milestone ${i + 1} reward in CKB`} keyboardType="decimal-pad" onChangeText={v => setMs(list => list.map((r, j) => j === i ? { ...r, ckb: v } : r))} placeholder="0.1" placeholderTextColor="#5F6E67" style={styles.input} value={row.ckb}/></View>
          <Pressable accessibilityRole="button" accessibilityLabel={`Remove milestone ${i + 1}`} disabled={ms.length <= 1} onPress={() => setMs(list => list.filter((_, j) => j !== i))} style={[styles.remove, ms.length <= 1 && { opacity: 0.35 }]}><Trash2 color={colors.danger} size={20}/></Pressable>
        </View>)}
        {!msValid ? <Text style={styles.fieldError}>Each target must be a whole number of steps, higher than the one before, with a reward above zero.</Text> : null}
        <Pressable accessibilityRole="button" disabled={ms.length >= 10} onPress={() => setMs(list => [...list, { steps: String((Number(list[list.length - 1]?.steps) || 0) + 5000), ckb: '0.1' }])} style={styles.add}><Plus color={colors.forest} size={18}/><Text style={styles.addText}>Add milestone</Text></Pressable>
        {msValid ? <View style={styles.summary}>
          {ms.map((row, i) => <Text key={i} style={styles.summaryLine}>{Number(row.steps).toLocaleString()} steps: {row.ckb} CKB</Text>)}
          <Text style={styles.summaryTotal}>{maxLabel}: {ckbText(perPerson)} CKB</Text>
        </View> : null}
      </View> : <View>
        <Text style={styles.label}>Step goal <Text style={styles.req}>(required)</Text></Text>
        <TextInput accessibilityLabel="Step goal per participant" keyboardType="number-pad" onChangeText={v => patch({ target: v })} placeholder="50000" placeholderTextColor="#5F6E67" style={styles.input} value={target}/>
        {!goalOk ? <Text style={styles.fieldError}>Enter a whole number of steps above zero.</Text> : null}
        <Text style={styles.label}>Reward per finisher (CKB) <Text style={styles.req}>(required)</Text></Text>
        <TextInput accessibilityLabel="Reward per finisher in CKB" keyboardType="decimal-pad" onChangeText={v => patch({ rewardCkb: v })} placeholder="1" placeholderTextColor="#5F6E67" style={styles.input} value={rewardCkb}/>
        {!validCkb(rewardCkb) ? <Text style={styles.fieldError}>Enter an amount above zero, up to 8 decimal places.</Text> : null}
      </View>}
      <Text style={styles.hint}>Rewards are paid only after a participant’s activity is verified. Walk counts steps recorded after they join.</Text>
    </View> : null}

    {step === 2 ? <View>
      <Text style={styles.label}>Total campaign budget (CKB) <Text style={styles.req}>(required)</Text></Text>
      <TextInput accessibilityLabel="Total budget in CKB" keyboardType="decimal-pad" onChangeText={v => patch({ budgetCkb: v })} placeholder="1" placeholderTextColor="#5F6E67" style={styles.input} value={budgetCkb}/>
      {!validCkb(budgetCkb) ? <Text style={styles.fieldError}>Enter an amount above zero.</Text> : null}
      <Text style={styles.label}>Number of guaranteed places <Text style={styles.opt}>(optional)</Text></Text>
      <TextInput accessibilityLabel="Guaranteed rewarded places" keyboardType="number-pad" onChangeText={v => patch({ maxPeople: v })} placeholder="Leave empty to use what the budget funds" placeholderTextColor="#5F6E67" style={styles.input} value={maxPeople}/>
      <Text style={styles.hint}>Joining reserves a person’s potential reward. They receive it only after completing the activity requirements and passing verification. When every place is taken, joining closes; Walk does not take on extra participants without funding.</Text>
      <View style={styles.table}>
        <Row k="Total campaign budget" v={`${ckbText(budgetS)} CKB`}/>
        <Row k={maxLabel === 'Reward per finisher' ? 'Maximum reward per person' : maxLabel} v={perPerson > 0n ? `${ckbText(perPerson)} CKB` : '–'}/>
        <Row k="Guaranteed places" v={perPerson > 0n ? `${people.toString()}${typedPeople === null ? ' (from budget)' : ''}` : '–'}/>
        <Row k="Maximum total rewards" v={perPerson > 0n ? `${ckbText(liability)} CKB` : '–'} strong/>
        <Row k="Unallocated budget" v={budgetCovers ? `${ckbText(unusedS)} CKB` : '–'}/>
        {shortfallS > 0n ? <Row k="Funding shortfall" v={`${ckbText(shortfallS)} CKB`} bad/> : null}
        <Row k="Walk fee" v="None"/>
      </View>
      {budgetCovers && unusedS > 0n ? <View><Text style={styles.hint}>The unallocated {ckbText(unusedS)} CKB is not reserved for anyone. It stays in the campaign and returns to your Walk Wallet when you close the campaign after it ends.</Text>
        <Pressable accessibilityRole="button" onPress={() => patch({ budgetCkb: ckbText(liability) })} style={styles.add}><Text style={styles.addText}>Fund only {ckbText(liability)} CKB instead</Text></Pressable></View> : null}
      {perPerson > 0n && budgetS > 0n && !budgetCovers ? <Text style={styles.fieldError}>{typedPeople !== null && !peopleValid ? `${typedPeople.toString()} places would cost ${ckbText(liability)} CKB, which is ${ckbText(shortfallS)} CKB more than your budget. Lower the places or raise the budget.` : 'The budget does not fund even one person’s maximum reward.'}</Text> : null}
    </View> : null}

    {step === 3 ? <View>
      <Section title="Campaign" onEdit={() => patch({ step: 0 })}>
        <Row k="Name" v={title.trim() || '–'}/><Row k="Runs" v={`${humanDate(startsOn)} to ${humanDate(endsOn)}`}/><Row k="Organizer" v="You"/>
      </Section>
      <Section title="Activity and rewards" onEdit={() => patch({ step: 1 })}>
        <Row k="Model" v={useMilestones ? (cumulative ? 'Milestones, every one reached pays' : 'Milestones, highest reached pays') : 'One reward per finisher'}/>
        {useMilestones ? ms.map((row, i) => <Row key={i} k={`Milestone ${i + 1}`} v={`${Number(row.steps).toLocaleString()} steps · ${row.ckb} CKB`}/>) : <Row k="Goal" v={`${Number(target).toLocaleString()} steps · ${rewardCkb} CKB`}/>}
        <Row k="Eligibility" v="Verified activity after joining"/>
        <Row k={maxLabel === 'Reward per finisher' ? 'Maximum per person' : maxLabel} v={`${ckbText(perPerson)} CKB`}/>
      </Section>
      <Section title="Participants and funding" onEdit={() => patch({ step: 2 })}>
        <Row k="Guaranteed places" v={people.toString()}/><Row k="Maximum total rewards" v={`${ckbText(liability)} CKB`} strong/><Row k="Required funding" v={`${ckbText(budgetS)} CKB`}/><Row k="Unallocated" v={`${ckbText(unusedS)} CKB`}/><Row k="Walk fee" v="None"/>
        <Row k="Walk Wallet balance" v={wallet.availableShannons !== null ? `${ckbText(BigInt(wallet.availableShannons))} CKB` : 'not available'}/>
        <Row k="Allowance left" v={allowanceLeft !== null ? `${ckbText(allowanceLeft)} CKB` : 'no limit'} bad={!allowanceOk}/>
      </Section>
      <Section title="Deadlines">
        <Row k="Campaign ends" v={humanDate(endsOn)}/><Row k="Last day to claim" v={humanDate(claimDeadline)}/>
      </Section>
      <DateField label="Claim deadline" value={claimDeadline} min={endsOn} onChange={v => patch({ claimDeadline: v })} presets={[...[3, 7, 14, 30].map(n => ({ label: `+${n} days`, value: addDaysTo(endsOn, n) }))]}/>
      {!claimOk ? <Text style={styles.fieldError}>The claim deadline can’t be before the campaign ends.</Text> : <Text style={styles.hint}>Recommended: 7 days after the end. This is the latest day anyone can claim; if your review of someone’s evidence is still pending then, their reward stays reserved for them until you decide (see below). Participants see this date before they join.</Text>}
      <View style={styles.policy}>
        <Text style={styles.policyTitle}>What happens to the money</Text>
        <Text style={styles.policyLine}>• Each person who joins gets their maximum reward reserved straight away.</Text>
        <Text style={styles.policyLine}>• Earned rewards stay claimable until the claim deadline. If evidence is still waiting for your review, that person’s reward stays reserved until it is decided, so a late review can’t cost them their reward.</Text>
        <Text style={styles.policyLine}>• You can close the campaign once the deadline has passed and no evidence is pending. Expired and unreserved funds then return to your Walk Wallet. Funds tied to a payment that is still uncertain are held.</Text>
        <Text style={styles.policyLine}>• Next you choose how to pay: from your Walk Wallet, or from an external Fiber wallet. The campaign opens only once the payment is received.</Text>
      </View>
    </View> : null}

    {error ? <Text accessibilityRole="alert" style={styles.fieldError}>{error}</Text> : null}
    <View style={styles.navRow}>
      {step > 0 ? <View style={styles.flex}><ActionButton label="Back" tone="light" onPress={() => patch({ step: step - 1 })}/></View> : null}
      <View style={styles.flex}>{step < 3 ? <ActionButton disabled={!stepOk[step]} label="Next" onPress={() => { setError(''); patch({ step: step + 1 }); }}/> : <ActionButton busy={busy} disabled={!valid || !allowanceOk} label={!allowanceOk ? 'Allowance too low' : 'Create and choose payment'} onPress={create}/>}</View>
    </View>
        <Text style={styles.hint}>Testnet only. Nothing is created and no allowance is used until you tap “Create and choose payment”.</Text>
  </ScrollView></SafeAreaView>;
}

function Option({ selected, title, body, onPress }: { selected: boolean; title: string; body: string; onPress: () => void }) {
  return <Pressable accessibilityRole="radio" accessibilityState={{ selected, checked: selected }} accessibilityLabel={`${title}. ${body}`} onPress={onPress} style={[styles.option, selected && styles.optionOn]}>
    {selected ? <View style={styles.radioOn}><Check color="#FFFFFF" size={14}/></View> : <Circle color="#5F6E67" size={24}/>}
    <View style={styles.flex}><Text style={styles.optionTitle}>{title}</Text><Text style={styles.optionBody}>{body}</Text></View>
  </Pressable>;
}
function Row({ k, v, strong, bad }: { k: string; v: string; strong?: boolean; bad?: boolean }) {
  return <View style={styles.tr}><Text style={styles.trKey}>{k}</Text><Text style={[styles.trVal, strong && styles.trStrong, bad && { color: colors.danger }]}>{v}</Text></View>;
}
function Section({ title, onEdit, children }: { title: string; onEdit?: () => void; children: React.ReactNode }) {
  return <View style={styles.section}><View style={styles.sectionHead}><Text style={styles.sectionTitle}>{title}</Text>{onEdit ? <Pressable accessibilityRole="button" accessibilityLabel={`Edit ${title}`} onPress={onEdit} style={styles.edit}><Text style={styles.editText}>Edit</Text></Pressable> : null}</View>{children}</View>;
}

function daysSpan(from: string, to: string) { return Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86400000); }
function validCkb(value: string) { return /^\d+(\.\d{1,8})?$/.test(value.trim()) && Number(value) > 0; }
function ckbToShannons(value: string) { const [whole = '0', fraction = ''] = value.trim().split('.'); return (BigInt(whole || '0') * 100000000n + BigInt((fraction + '00000000').slice(0, 8))).toString(); }

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.background, flex: 1 }, content: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 40 },
  back: { alignSelf: 'flex-start', justifyContent: 'center', minHeight: 44, paddingRight: 12 }, backText: { color: colors.forest, fontSize: 15, fontWeight: '800' },
  pageTitle: { color: colors.ink, fontSize: 26, fontWeight: '900' },
  steps: { flexDirection: 'row', gap: 6, marginTop: 12 }, stepCell: { flex: 1, minHeight: 44, justifyContent: 'center' }, stepBar: { backgroundColor: '#D5DBD3', borderRadius: 3, height: 6 }, stepBarOn: { backgroundColor: colors.forest },
  stepName: { color: '#4A5A53', fontSize: 12, fontWeight: '700', marginTop: 5 }, stepNameOn: { color: colors.forest, fontWeight: '900' },
  allowanceLine: { color: '#3E4E47', fontSize: 13, marginTop: 8 }, allowanceBad: { backgroundColor: '#FBE9E4', borderRadius: 14, marginTop: 12, padding: 12 },
  allowanceWarn: { color: '#8A2A1B', fontSize: 13, fontWeight: '700', lineHeight: 19, marginTop: 6 },
  stepHeading: { color: colors.ink, fontSize: 20, fontWeight: '900', marginTop: 18 },
  label: { color: colors.forest, fontSize: 14, fontWeight: '800', marginBottom: 6, marginTop: 16 }, req: { color: '#8A2A1B', fontSize: 12, fontWeight: '700' }, opt: { color: '#4A5A53', fontSize: 12, fontWeight: '700' },
  input: { backgroundColor: '#FFFEFA', borderColor: '#B9C3BC', borderRadius: 12, borderWidth: 1, color: colors.ink, fontSize: 15, minHeight: 48, paddingHorizontal: 13 }, multiline: { minHeight: 80, paddingTop: 12, textAlignVertical: 'top' },
  hint: { color: '#4A5A53', fontSize: 13, lineHeight: 19, marginTop: 8 }, fieldError: { color: '#8A2A1B', fontSize: 13, fontWeight: '700', lineHeight: 19, marginTop: 8 },
  flex: { flex: 1 }, small: { color: '#4A5A53', fontSize: 12, fontWeight: '700', marginBottom: 4 },
  option: { alignItems: 'center', backgroundColor: '#FFFFFF', borderColor: '#B9C3BC', borderRadius: 14, borderWidth: 1.5, flexDirection: 'row', gap: 12, marginBottom: 8, minHeight: 64, padding: 12 }, optionOn: { backgroundColor: '#EEF6D6', borderColor: colors.forest },
  radioOn: { alignItems: 'center', backgroundColor: colors.forest, borderRadius: 12, height: 24, justifyContent: 'center', width: 24 }, optionTitle: { color: colors.ink, fontSize: 15, fontWeight: '900' }, optionBody: { color: '#3E4E47', fontSize: 13, lineHeight: 18, marginTop: 2 },
  msRow: { alignItems: 'flex-end', flexDirection: 'row', gap: 8, marginBottom: 8 }, remove: { alignItems: 'center', height: 48, justifyContent: 'center', width: 44 },
  add: { alignItems: 'center', alignSelf: 'flex-start', flexDirection: 'row', gap: 6, minHeight: 46 }, addText: { color: colors.forest, fontSize: 14, fontWeight: '800', textDecorationLine: 'underline' },
  summary: { backgroundColor: '#EEF3E4', borderRadius: 12, marginTop: 6, padding: 12 }, summaryLine: { color: '#2F3F38', fontSize: 14, lineHeight: 22 }, summaryTotal: { color: colors.forest, fontSize: 15, fontWeight: '900', marginTop: 4 },
  table: { backgroundColor: '#FFFFFF', borderColor: colors.border, borderRadius: 14, borderWidth: 1, marginTop: 12, paddingHorizontal: 12 },
  tr: { alignItems: 'center', borderBottomColor: '#EDF0EA', borderBottomWidth: 1, flexDirection: 'row', gap: 10, justifyContent: 'space-between', minHeight: 40, paddingVertical: 6 }, trKey: { color: '#3E4E47', flexShrink: 1, fontSize: 13 }, trVal: { color: colors.ink, flexShrink: 1, fontSize: 14, fontWeight: '700', textAlign: 'right' }, trStrong: { color: colors.forest, fontWeight: '900' },
  section: { backgroundColor: '#FFFFFF', borderColor: colors.border, borderRadius: 14, borderWidth: 1, marginTop: 12, paddingHorizontal: 12, paddingBottom: 4 }, sectionHead: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', minHeight: 44 }, sectionTitle: { color: colors.forest, fontSize: 14, fontWeight: '900' },
  edit: { alignItems: 'center', justifyContent: 'center', minHeight: 44, minWidth: 44 }, editText: { color: colors.forest, fontSize: 14, fontWeight: '800', textDecorationLine: 'underline' },
  policy: { backgroundColor: '#F1EFE6', borderRadius: 14, marginTop: 14, padding: 12 }, policyTitle: { color: colors.ink, fontSize: 14, fontWeight: '900', marginBottom: 4 }, policyLine: { color: '#2F3F38', fontSize: 13, lineHeight: 19, marginTop: 3 },
  draftRow: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }, draftText: { color: '#3E4E47', flexShrink: 1, fontSize: 13 },
  navRow: { flexDirection: 'row', gap: 10, marginTop: 20 },
});
