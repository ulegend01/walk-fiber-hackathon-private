import { router } from 'expo-router';
import { ArrowLeft } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { apiRequest } from '../src/api/client';
import { InvoiceReceive, ckb, toShannons } from '../src/components/invoice';
import { KeyboardAwareScrollView } from '../src/components/keyboard';
import { ActionButton } from '../src/components/ui';
import { colors } from '../src/theme';

type Deposit = { id: string; amountShannons: string; status: string; invoice?: string; expiresAt: string; network: string };

export default function WalletDeposit() {
  const [amount, setAmount] = useState(''); const [deposit, setDeposit] = useState<Deposit | null>(null);
  const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  async function create() {
    const shannons = toShannons(amount); if (!shannons) { setError('Enter an amount in CKB, for example 2 or 1.5.'); return; }
    setBusy(true); setError('');
    try { setDeposit(await apiRequest<Deposit>('/v1/wallet/deposits', { method: 'POST', body: JSON.stringify({ amountShannons: shannons }) })); } catch (caught) { setError(caught instanceof Error ? caught.message : 'Could not create the invoice.'); } finally { setBusy(false); }
  }
  // Settlement is read from Fiber on the server; the screen only asks and shows the answer.
  useEffect(() => {
    if (!deposit || deposit.status !== 'pending') return;
    const timer = setInterval(() => { apiRequest<Deposit>(`/v1/wallet/deposits/${deposit.id}`).then(setDeposit).catch(() => undefined); }, 4000);
    return () => clearInterval(timer);
  }, [deposit]);
  return <SafeAreaView style={styles.safe} edges={['top', 'bottom']}><KeyboardAwareScrollView contentContainerStyle={styles.content}>
    <Pressable accessibilityLabel="Back" onPress={() => router.back()} style={styles.back}><ArrowLeft color={colors.forest} size={22} /></Pressable>
    <Text style={styles.title}>Add funds</Text>
    <Text style={styles.body}>Pay a Fiber testnet invoice from any Fiber wallet or node. Your balance changes only after Fiber confirms the payment. Test tokens only. Walk holds the funds.</Text>
    {!deposit ? <>
      <TextInput accessibilityLabel="Deposit amount in CKB" keyboardType="decimal-pad" onChangeText={setAmount} placeholder="Amount in CKB, e.g. 2" placeholderTextColor={colors.muted} style={styles.input} value={amount} />
      <ActionButton label="Create deposit invoice" busy={busy} onPress={() => void create()} />
    </> : <>
      {deposit.status === 'credited' ? <Text style={styles.ok}>Received. {ckb(deposit.amountShannons)} was added to your wallet.</Text> : null}
      <InvoiceReceive invoice={deposit.invoice ?? ''} amountShannons={deposit.amountShannons} expiresAt={deposit.expiresAt} status={deposit.status} network={deposit.network} />
      <Text style={styles.note}>A valid invoice does not guarantee the payment can arrive: your wallet needs outbound liquidity and Walk needs inbound capacity.</Text>
      <ActionButton label={deposit.status === 'credited' ? 'Back to wallet' : 'Done'} tone="light" onPress={() => router.back()} />
    </>}
    {error ? <Text style={styles.error}>{error}</Text> : null}
  </KeyboardAwareScrollView></SafeAreaView>;
}
const styles = StyleSheet.create({ safe: { backgroundColor: colors.background, flex: 1 }, content: { gap: 14, padding: 20, paddingBottom: 60 }, back: { paddingVertical: 8, width: 40 }, title: { color: colors.ink, fontSize: 32, fontWeight: '800' }, body: { color: colors.muted, fontSize: 14, lineHeight: 20 }, note: { color: colors.muted, fontSize: 12, lineHeight: 17 }, input: { backgroundColor: '#fff', borderColor: '#D9DDD3', borderRadius: 12, borderWidth: 1, color: colors.ink, fontSize: 16, padding: 14 }, error: { color: '#9B2C2C', fontSize: 14 }, ok: { color: colors.moss, fontSize: 15, fontWeight: '800' } });
