import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';

import { apiRequest } from '../src/api/client';
import { colors, spacing } from '../src/theme';

type Claim = { id: string; challenge_id: string; amount_shannons: string; status: string; fiber_payment_hash: string | null; failure_reason: string | null };

export default function ClaimsRoute() {
  const params = useLocalSearchParams<{ challengeId?: string; title?: string }>();
  const [invoice, setInvoice] = useState('');
  const [claims, setClaims] = useState<Claim[]>([]);
  const [message, setMessage] = useState('');

  const refresh = useCallback(() => {
    void apiRequest<{ claims: Claim[] }>('/v1/claims')
      .then(result => setClaims(result.claims))
      .catch(caught => setMessage(caught instanceof Error ? caught.message : 'Could not load claims.'));
  }, []);
  useFocusEffect(refresh);

  async function claim() {
    if (!params.challengeId) return;
    try {
      setMessage('');
      await apiRequest(`/v1/challenges/${params.challengeId}/claim`, { method: 'POST', body: JSON.stringify({ payoutInvoice: invoice.trim() }) });
      setInvoice('');
      setMessage('Claim reserved. The payout worker will verify and settle it through Fiber.');
      refresh();
    } catch (caught) {
      setMessage(caught instanceof Error ? caught.message : 'Claim could not be created.');
    }
  }

  return <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
    <TouchableOpacity onPress={() => router.back()}><Text style={styles.back}>← Challenges</Text></TouchableOpacity>
    <Text style={styles.eyebrow}>REWARD CLAIMS</Text><Text style={styles.title}>Earned, then verified.</Text>
    <Text style={styles.intro}>{params.title ? `Claiming for ${params.title}. ` : ''}Walk checks participation, attested Health Connect progress, remaining sponsor budget, duplicate claims, and the exact invoice amount before reserving any payout.</Text>
    {params.challengeId ? <View style={styles.claimCard}>
      <Text style={styles.cardTitle}>Your Fiber invoice</Text>
      <Text style={styles.body}>Create an invoice for the displayed reward in a compatible Fiber wallet, then paste it here. Wallet setup remains optional until this moment.</Text>
      <TextInput autoCapitalize="none" multiline onChangeText={setInvoice} placeholder="fibt…" placeholderTextColor={colors.muted} style={styles.invoiceInput} value={invoice} />
      <TouchableOpacity disabled={!invoice.trim()} onPress={claim} style={[styles.button, !invoice.trim() && styles.disabled]}><Text style={styles.buttonText}>Verify eligibility and reserve reward</Text></TouchableOpacity>
    </View> : null}
    {message ? <Text style={styles.message}>{message}</Text> : null}
    <Text style={styles.section}>Claim history</Text>
    {claims.length === 0 ? <View style={styles.empty}><Text style={styles.body}>No reward claims yet.</Text></View> : claims.map(item => <View key={item.id} style={styles.historyCard}>
      <View style={styles.historyTop}><Text style={styles.status}>{item.status.toUpperCase()}</Text><Text style={styles.amount}>{(Number(item.amount_shannons) / 100000000).toLocaleString()} CKB</Text></View>
      <Text style={styles.hash}>{item.fiber_payment_hash ?? 'Payment not settled yet'}</Text>
      {item.failure_reason ? <Text style={styles.failure}>{item.failure_reason}</Text> : null}
    </View>)}
  </ScrollView>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background }, content: { padding: spacing.lg, paddingBottom: 60, paddingTop: 56 }, back: { color: colors.forest, fontSize: 14, fontWeight: '800', marginBottom: 34 },
  eyebrow: { color: colors.moss, fontSize: 11, fontWeight: '800', letterSpacing: 2 }, title: { color: colors.forest, fontSize: 36, fontWeight: '900', letterSpacing: -1.2, lineHeight: 40, marginTop: 8 }, intro: { color: colors.muted, fontSize: 15, lineHeight: 23, marginTop: 14 },
  claimCard: { backgroundColor: colors.card, borderRadius: 22, marginTop: 26, padding: 22 }, cardTitle: { color: colors.forest, fontSize: 20, fontWeight: '900' }, body: { color: colors.muted, fontSize: 14, lineHeight: 21, marginTop: 8 },
  invoiceInput: { backgroundColor: colors.background, borderColor: colors.border, borderRadius: 13, borderWidth: 1, color: colors.forest, marginTop: 16, minHeight: 90, padding: 14, textAlignVertical: 'top' },
  button: { alignItems: 'center', backgroundColor: colors.forest, borderRadius: 13, marginTop: 14, padding: 15 }, buttonText: { color: '#FFFFFF', fontWeight: '800', textAlign: 'center' }, disabled: { opacity: 0.45 },
  message: { color: colors.forest, fontSize: 13, lineHeight: 19, marginTop: 16 }, section: { color: colors.forest, fontSize: 19, fontWeight: '800', marginBottom: 12, marginTop: 28 },
  empty: { backgroundColor: colors.card, borderRadius: 16, padding: 18 }, historyCard: { backgroundColor: colors.card, borderRadius: 16, marginBottom: 10, padding: 18 }, historyTop: { flexDirection: 'row', justifyContent: 'space-between' },
  status: { color: colors.moss, fontSize: 10, fontWeight: '900', letterSpacing: 1.2 }, amount: { color: colors.forest, fontSize: 15, fontWeight: '900' }, hash: { color: colors.muted, fontSize: 10, marginTop: 12 }, failure: { color: '#A13B2A', fontSize: 12, marginTop: 8 },
});
