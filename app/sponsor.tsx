import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';

import { apiRequest } from '../src/api/client';
import { colors, spacing } from '../src/theme';

type CreatedChallenge = { id: string; funding_invoice: string; funding_payment_hash: string };

export default function SponsorRoute() {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [target, setTarget] = useState('50000');
  const [rewardCkb, setRewardCkb] = useState('1');
  const [budgetCkb, setBudgetCkb] = useState('10');
  const [created, setCreated] = useState<CreatedChallenge | null>(null);
  const [error, setError] = useState('');

  async function create() {
    try {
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
    }
  }

  return <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
    <TouchableOpacity onPress={() => router.back()}><Text style={styles.back}>← Challenges</Text></TouchableOpacity>
    <Text style={styles.eyebrow}>SPONSOR STUDIO</Text><Text style={styles.title}>Fund movement, transparently.</Text>
    <Text style={styles.intro}>Walk creates a real Fiber invoice for the entire reward budget. The challenge stays inactive until that exact invoice is paid.</Text>
    {created ? <View style={styles.invoiceCard}><Text style={styles.invoiceKicker}>FUNDING INVOICE READY</Text><Text style={styles.invoiceTitle}>Challenge remains locked</Text><Text selectable style={styles.invoice}>{created.funding_invoice}</Text><Text style={styles.note}>After payment, use the backend funding-verification endpoint. Only a `Paid` invoice activates rewards.</Text></View> : <View style={styles.form}>
      <TextInput onChangeText={setTitle} placeholder="Challenge title" placeholderTextColor={colors.muted} style={styles.input} value={title} />
      <TextInput multiline onChangeText={setDescription} placeholder="Tell walkers why this matters" placeholderTextColor={colors.muted} style={[styles.input, styles.multiline]} value={description} />
      <View style={styles.row}><TextInput keyboardType="number-pad" onChangeText={setTarget} placeholder="Target steps" placeholderTextColor={colors.muted} style={[styles.input, styles.flex]} value={target} /><TextInput keyboardType="decimal-pad" onChangeText={setRewardCkb} placeholder="Reward CKB" placeholderTextColor={colors.muted} style={[styles.input, styles.flex]} value={rewardCkb} /></View>
      <TextInput keyboardType="decimal-pad" onChangeText={setBudgetCkb} placeholder="Total budget CKB" placeholderTextColor={colors.muted} style={styles.input} value={budgetCkb} />
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <TouchableOpacity disabled={title.trim().length < 3} onPress={create} style={[styles.button, title.trim().length < 3 && styles.disabled]}><Text style={styles.buttonText}>Create funding invoice</Text></TouchableOpacity>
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
  invoiceCard: { backgroundColor: colors.forest, borderRadius: 24, marginTop: 28, padding: 24 }, invoiceKicker: { color: colors.lime, fontSize: 10, fontWeight: '900', letterSpacing: 1.5 },
  invoiceTitle: { color: '#FFFFFF', fontSize: 23, fontWeight: '900', marginTop: 8 }, invoice: { color: '#D6E0DA', fontSize: 11, lineHeight: 17, marginTop: 18 }, note: { color: '#D6E0DA', fontSize: 12, lineHeight: 18, marginTop: 18 },
});
