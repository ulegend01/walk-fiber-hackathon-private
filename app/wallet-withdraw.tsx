import { router } from 'expo-router';
import { ArrowLeft } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { apiRequest } from '../src/api/client';
import { InvoiceInput } from '../src/components/invoice';
import { KeyboardAwareScrollView } from '../src/components/keyboard';
import { ActionButton } from '../src/components/ui';
import { colors } from '../src/theme';

type Result = { id: string; status: string; amountShannons: string; failureReason: string | null; note?: string; paymentHash: string | null };

export default function WalletWithdraw() {
  const [invoice, setInvoice] = useState(''); const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [result, setResult] = useState<Result | null>(null); const [confirming, setConfirming] = useState(false);
  async function send() {
    setBusy(true); setError('');
    try { setResult(await apiRequest<Result>('/v1/wallet/withdrawals', { method: 'POST', body: JSON.stringify({ invoice, confirm: true }) })); } catch (caught) { setError(caught instanceof Error ? caught.message : 'The withdrawal could not start.'); setConfirming(false); } finally { setBusy(false); }
  }
  return <SafeAreaView style={styles.safe} edges={['top', 'bottom']}><KeyboardAwareScrollView contentContainerStyle={styles.content}>
    <Pressable accessibilityLabel="Back" onPress={() => router.back()} style={styles.back}><ArrowLeft color={colors.forest} size={22} /></Pressable>
    <Text style={styles.title}>Withdraw</Text>
    <Text style={styles.body}>Paste or scan a Fiber testnet invoice with the exact amount you want. Walk reserves that amount first, then pays the invoice over Fiber. If the payment definitely fails, the amount comes back. Up to 100 CKB each. Walk pays the routing fee.</Text>
    {result ? <View style={styles.box}>
      <Text style={styles.status}>{result.status === 'paid' ? 'Paid over Fiber' : result.status === 'failed' ? 'Failed, nothing was taken' : 'Pending'}</Text>
      {result.failureReason ? <Text style={styles.body}>{result.failureReason}</Text> : null}
      {result.note ? <Text style={styles.body}>{result.note}</Text> : null}
      {result.paymentHash ? <Text selectable style={styles.mono}>Fiber payment hash{'\n'}{result.paymentHash}</Text> : null}
      <ActionButton label="Back to wallet" onPress={() => router.back()} />
    </View> : <>
      <InvoiceInput value={invoice} onChange={setInvoice} />
      {confirming ? <View style={styles.box}><Text style={styles.body}>This pays the invoice from your Walk Wallet balance. It cannot be undone once sent.</Text><ActionButton label="Confirm withdrawal" busy={busy} onPress={() => void send()} /><ActionButton label="Cancel" tone="light" onPress={() => setConfirming(false)} /></View>
        : <ActionButton label="Review withdrawal" disabled={invoice.length < 40} onPress={() => setConfirming(true)} />}
    </>}
    {error ? <Text style={styles.error}>{error}</Text> : null}
  </KeyboardAwareScrollView></SafeAreaView>;
}
const styles = StyleSheet.create({ safe: { backgroundColor: colors.background, flex: 1 }, content: { gap: 14, padding: 20, paddingBottom: 60 }, back: { paddingVertical: 8, width: 40 }, title: { color: colors.ink, fontSize: 32, fontWeight: '800' }, body: { color: colors.muted, fontSize: 14, lineHeight: 20 }, box: { backgroundColor: '#fff', borderRadius: 18, gap: 10, padding: 16 }, status: { color: colors.ink, fontSize: 20, fontWeight: '800' }, mono: { color: colors.ink, fontFamily: 'monospace', fontSize: 11 }, error: { color: '#9B2C2C', fontSize: 14 } });
