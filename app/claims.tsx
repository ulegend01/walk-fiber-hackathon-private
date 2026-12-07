import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Footprints } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';

import { apiRequest } from '../src/api/client';
import { ActionButton, PageHeader, SectionTitle, StatePanel, StatusPill } from '../src/components/ui';
import { colors, spacing } from '../src/theme';

type Claim = { id: string; challenge_id: string; amount_shannons: string; status: string; fiber_payment_hash: string | null; failure_reason: string | null };
type Eligibility = { eligible: boolean; funded: boolean; joined: boolean; verifiedSteps: number; targetSteps: number; claimStatus: string | null; reason: string | null };

export default function ClaimsRoute() {
  const params = useLocalSearchParams<{ challengeId?: string; title?: string }>();
  const [invoice, setInvoice] = useState('');
  const [claims, setClaims] = useState<Claim[]>([]);
  const [message, setMessage] = useState('');
  const [eligibility, setEligibility] = useState<Eligibility | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(() => {
    setLoading(true);
    void Promise.all([apiRequest<{ claims: Claim[] }>('/v1/claims'), params.challengeId ? apiRequest<Eligibility>(`/v1/challenges/${params.challengeId}/eligibility`) : Promise.resolve(null)])
      .then(([result, state]) => { setClaims(result.claims); setEligibility(state); })
      .catch(caught => setMessage(caught instanceof Error ? caught.message : 'Could not load claims.'))
      .finally(() => setLoading(false));
  }, [params.challengeId]);
  useFocusEffect(refresh);

  async function claim() {
    if (!params.challengeId) return;
    try {
      setBusy(true);
      setMessage('');
      await apiRequest(`/v1/challenges/${params.challengeId}/claim`, { method: 'POST', body: JSON.stringify({ payoutInvoice: invoice.trim() }) });
      setInvoice('');
      setMessage('Claim reserved. The payout worker will verify and settle it through Fiber.');
      refresh();
    } catch (caught) {
      setMessage(caught instanceof Error ? caught.message : 'Claim could not be created.');
    } finally { setBusy(false); }
  }

  return <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
    <TouchableOpacity onPress={() => router.back()}><Text style={styles.back}>← Challenges</Text></TouchableOpacity>
    <PageHeader eyebrow="REWARD" title="Your progress, verified." intro={params.title ? params.title : 'See eligible rewards and settlement receipts.'} />
    {eligibility ? <View style={styles.progressCard}><View style={styles.progressTop}><Footprints color={colors.lime} size={22}/><StatusPill label={eligibility.eligible ? 'READY TO CLAIM' : eligibility.claimStatus ? eligibility.claimStatus.toUpperCase() : 'IN PROGRESS'} tone={eligibility.eligible ? 'success' : 'neutral'} /></View><Text style={styles.progressValue}>{eligibility.verifiedSteps.toLocaleString()} <Text style={styles.progressUnit}>/ {eligibility.targetSteps.toLocaleString()} steps</Text></Text><View style={styles.track}><View style={[styles.fill, { width: `${Math.min(eligibility.verifiedSteps / eligibility.targetSteps, 1) * 100}%` }]} /></View>{eligibility.reason ? <Text style={styles.progressReason}>{eligibility.reason}</Text> : null}</View> : null}
    {params.challengeId && eligibility?.eligible ? <View style={styles.claimCard}>
      <Text style={styles.cardTitle}>Where should we send it?</Text>
      <Text style={styles.body}>Paste an invoice for the exact reward amount. Walk checks it before reserving funds, then records the payment receipt here.</Text>
      <TextInput autoCapitalize="none" multiline onChangeText={setInvoice} placeholder="fibt…" placeholderTextColor={colors.muted} style={styles.invoiceInput} value={invoice} />
      <ActionButton busy={busy} disabled={!invoice.trim()} label="Claim reward" onPress={claim} />
    </View> : null}
    {message ? <Text style={styles.message}>{message}</Text> : null}
    <SectionTitle>Receipts</SectionTitle>
    {loading ? <StatePanel title="Checking your rewards" body="Verifying participation and confirmed activity…" /> : claims.length === 0 ? <StatePanel title="Nothing claimed yet" body="When you finish an eligible challenge, your claim and payment receipt will appear here." /> : claims.map(item => <View key={item.id} style={styles.historyCard}>
      <View style={styles.historyTop}><StatusPill label={item.status.toUpperCase()} tone={item.status === 'paid' ? 'success' : item.status === 'failed' ? 'danger' : 'warning'} /><Text style={styles.amount}>{(Number(item.amount_shannons) / 100000000).toLocaleString()} CKB</Text></View>
      <Text style={styles.hash}>{item.fiber_payment_hash ?? 'Payment not settled yet'}</Text>
      {item.failure_reason ? <Text style={styles.failure}>{item.failure_reason}</Text> : null}
    </View>)}
  </ScrollView>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background }, content: { padding: spacing.lg, paddingBottom: 60, paddingTop: 56 }, back: { color: colors.forest, fontSize: 14, fontWeight: '800', marginBottom: 34 },
  progressCard: { backgroundColor: colors.forest, borderRadius: 26, marginTop: 26, padding: 22 }, progressTop: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }, progressValue: { color: '#FFFFFF', fontSize: 30, fontWeight: '900', marginTop: 20 }, progressUnit: { color: '#BFD0C8', fontSize: 14, fontWeight: '700' }, progressReason: { color: '#D1DED8', fontSize: 12, lineHeight: 18, marginTop: 12 }, track: { backgroundColor: '#315A4B', borderRadius: 8, height: 8, marginTop: 14, overflow: 'hidden' }, fill: { backgroundColor: colors.lime, borderRadius: 8, height: 8 },
  claimCard: { backgroundColor: colors.card, borderRadius: 22, marginTop: 26, padding: 22 }, cardTitle: { color: colors.forest, fontSize: 20, fontWeight: '900' }, body: { color: colors.muted, fontSize: 14, lineHeight: 21, marginTop: 8 },
  invoiceInput: { backgroundColor: colors.background, borderColor: colors.border, borderRadius: 13, borderWidth: 1, color: colors.forest, marginTop: 16, minHeight: 90, padding: 14, textAlignVertical: 'top' },
  button: { alignItems: 'center', backgroundColor: colors.forest, borderRadius: 13, marginTop: 14, padding: 15 }, buttonText: { color: '#FFFFFF', fontWeight: '800', textAlign: 'center' }, disabled: { opacity: 0.45 },
  message: { color: colors.forest, fontSize: 13, lineHeight: 19, marginTop: 16 }, section: { color: colors.forest, fontSize: 19, fontWeight: '800', marginBottom: 12, marginTop: 28 },
  empty: { backgroundColor: colors.card, borderRadius: 16, padding: 18 }, historyCard: { backgroundColor: colors.card, borderRadius: 16, marginBottom: 10, padding: 18 }, historyTop: { flexDirection: 'row', justifyContent: 'space-between' },
  status: { color: colors.moss, fontSize: 10, fontWeight: '900', letterSpacing: 1.2 }, amount: { color: colors.forest, fontSize: 15, fontWeight: '900' }, hash: { color: colors.muted, fontSize: 10, marginTop: 12 }, failure: { color: '#A13B2A', fontSize: 12, marginTop: 8 },
});
