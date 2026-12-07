import { router } from 'expo-router';
import { Copy } from 'lucide-react-native';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';

import { apiRequest } from '../src/api/client';
import { ActionButton, PageHeader, StatusPill } from '../src/components/ui';
import { colors, spacing } from '../src/theme';

type CreatedChallenge = { id: string; funding_invoice: string; funding_payment_hash: string; funding_status?: string; status?: string };

export default function SponsorRoute() {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [target, setTarget] = useState('50000');
  const [rewardCkb, setRewardCkb] = useState('1');
  const [budgetCkb, setBudgetCkb] = useState('10');
  const [created, setCreated] = useState<CreatedChallenge | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function create() {
    try {
      setBusy(true);
      setError('');
      const today = new Date();
      const end = new Date(today); end.setDate(end.getDate() + 7);
      const result = await apiRequest<CreatedChallenge>('/v1/sponsor/challenges', {
        method: 'POST',
        body: JSON.stringify({
          title, description, targetSteps: Number(target),
          startsOn: dateKey(today), endsOn: dateKey(end),
          rewardPerUser: ckbToShannons(rewardCkb), budgetShannons: ckbToShannons(budgetCkb),
        }),
      });
      setCreated(result);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not create challenge.');
    } finally { setBusy(false); }
  }

  async function verifyFunding() {
    if (!created) return;
    try {
      setBusy(true); setError('');
      const result = await apiRequest<CreatedChallenge>(`/v1/challenges/${created.id}/verify-funding`, { method: 'POST', body: '{}' });
      setCreated(result);
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'Could not verify funding.'); }
    finally { setBusy(false); }
  }

  return <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
    <TouchableOpacity onPress={() => router.back()}><Text style={styles.back}>← Challenges</Text></TouchableOpacity>
    <PageHeader eyebrow="SPONSOR STUDIO" title="Turn a goal into a shared win." intro="Set the movement goal and reward budget. Walk keeps the challenge closed until the full budget is received." />
    {created ? <View style={styles.invoiceCard}><StatusPill label={created.funding_status === 'confirmed' ? 'CHALLENGE ACTIVE' : 'AWAITING PAYMENT'} tone={created.funding_status === 'confirmed' ? 'success' : 'warning'} /><Text style={styles.invoiceTitle}>{created.funding_status === 'confirmed' ? 'Ready for walkers' : 'Fund the reward pool'}</Text><Text style={styles.note}>{created.funding_status === 'confirmed' ? 'The budget is confirmed and the challenge is visible to participants.' : 'Pay this one-time testnet invoice from a compatible wallet. The reward pool activates only after settlement.'}</Text><View style={styles.invoiceBox}><Copy color={colors.muted} size={16}/><Text numberOfLines={5} selectable style={styles.invoice}>{created.funding_invoice}</Text></View>{error ? <Text style={styles.error}>{error}</Text> : null}{created.funding_status === 'confirmed' ? <ActionButton label="Return to challenges" onPress={() => router.replace('/(tabs)/challenges')} tone="lime" /> : <ActionButton busy={busy} label="I’ve paid — check status" onPress={verifyFunding} tone="lime" />}</View> : <View style={styles.form}>
      <TextInput onChangeText={setTitle} placeholder="Challenge title" placeholderTextColor={colors.muted} style={styles.input} value={title} />
      <TextInput multiline onChangeText={setDescription} placeholder="Tell walkers why this matters" placeholderTextColor={colors.muted} style={[styles.input, styles.multiline]} value={description} />
      <View style={styles.row}><TextInput keyboardType="number-pad" onChangeText={setTarget} placeholder="Target steps" placeholderTextColor={colors.muted} style={[styles.input, styles.flex]} value={target} /><TextInput keyboardType="decimal-pad" onChangeText={setRewardCkb} placeholder="Reward CKB" placeholderTextColor={colors.muted} style={[styles.input, styles.flex]} value={rewardCkb} /></View>
      <TextInput keyboardType="decimal-pad" onChangeText={setBudgetCkb} placeholder="Total budget CKB" placeholderTextColor={colors.muted} style={styles.input} value={budgetCkb} />
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <ActionButton busy={busy} disabled={title.trim().length < 3} label="Continue to funding" onPress={create} />
    </View>}
  </ScrollView>;
}

function dateKey(value: Date) { return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`; }
function ckbToShannons(value: string) { const [whole = '0', fraction = ''] = value.trim().split('.'); return (BigInt(whole || '0') * 100000000n + BigInt((fraction + '00000000').slice(0, 8))).toString(); }

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background }, content: { padding: spacing.lg, paddingBottom: 60, paddingTop: 56 },
  back: { color: colors.forest, fontSize: 14, fontWeight: '800', marginBottom: 34 }, eyebrow: { color: colors.moss, fontSize: 11, fontWeight: '800', letterSpacing: 2 },
  title: { color: colors.forest, fontSize: 36, fontWeight: '900', letterSpacing: -1.2, lineHeight: 40, marginTop: 8 }, intro: { color: colors.muted, fontSize: 15, lineHeight: 23, marginTop: 14 },
  form: { marginTop: 26 }, input: { backgroundColor: colors.card, borderColor: colors.border, borderRadius: 14, borderWidth: 1, color: colors.forest, fontSize: 15, marginTop: 12, minHeight: 54, paddingHorizontal: 15 },
  multiline: { minHeight: 100, paddingTop: 15, textAlignVertical: 'top' }, row: { flexDirection: 'row', gap: 10 }, flex: { flex: 1 },
  button: { alignItems: 'center', backgroundColor: colors.forest, borderRadius: 15, marginTop: 22, padding: 17 }, buttonText: { color: '#FFFFFF', fontWeight: '800' }, disabled: { opacity: 0.45 }, error: { color: '#A13B2A', marginTop: 12 },
  invoiceCard: { backgroundColor: colors.forest, borderRadius: 28, gap: 17, marginTop: 28, padding: 24 },
  invoiceTitle: { color: '#FFFFFF', fontSize: 25, fontWeight: '900' }, invoiceBox: { backgroundColor: '#0E3025', borderRadius: 14, flexDirection: 'row', gap: 10, padding: 14 }, invoice: { color: '#D6E0DA', flex: 1, fontSize: 10, lineHeight: 16 }, note: { color: '#D6E0DA', fontSize: 13, lineHeight: 20 },
});
