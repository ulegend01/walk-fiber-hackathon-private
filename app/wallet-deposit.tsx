import { router } from 'expo-router';
import { ArrowLeft, CheckCircle2 } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { apiRequest } from '../src/api/client';
import { InvoiceReceive, ckb, toShannons } from '../src/components/invoice';
import { KeyboardAwareScrollView } from '../src/components/keyboard';
import { Pill } from '../src/components/walletUi';
import { ActionButton } from '../src/components/ui';
import { colors } from '../src/theme';

type Deposit = { id: string; amountShannons: string; status: string; invoice?: string; expiresAt: string; network: string };
const PRESETS = ['1', '2', '5', '10'];
const countdown = (iso: string, now: number) => { const s = Math.max(0, Math.floor((new Date(iso).getTime() - now) / 1000)); return `${Math.floor(s / 3600)}h ${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}m`; };

export default function WalletDeposit() {
  const [amount, setAmount] = useState('2'); const [deposit, setDeposit] = useState<Deposit | null>(null);
  const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(t); }, []);
  async function create() {
    const shannons = toShannons(amount); if (!shannons) { setError('Enter an amount like 2 or 1.5.'); return; }
    setBusy(true); setError('');
    try { setDeposit(await apiRequest<Deposit>('/v1/wallet/deposits', { method: 'POST', body: JSON.stringify({ amountShannons: shannons }) })); }
    catch (caught) { const text = caught instanceof Error ? caught.message : ''; setError(/3 open deposit/.test(text) ? 'You already have three unpaid deposit requests. Pay one or wait for it to expire.' : 'We could not create the payment request. Please try again in a moment.'); } finally { setBusy(false); }
  }
  // Settlement is read from Fiber on the server; this screen only asks and shows the answer.
  useEffect(() => {
    if (!deposit || deposit.status !== 'pending') return;
    const timer = setInterval(() => { apiRequest<Deposit>(`/v1/wallet/deposits/${deposit.id}`).then(setDeposit).catch(() => undefined); }, 4000);
    return () => clearInterval(timer);
  }, [deposit]);
  const done = deposit?.status === 'credited';
  return <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
    <View style={styles.header}><Pressable accessibilityLabel="Back" hitSlop={10} onPress={() => router.back()}><ArrowLeft color={colors.forest} size={22} /></Pressable><Text style={styles.title}>Deposit</Text><View style={{ width: 22 }} /></View>
    <KeyboardAwareScrollView contentContainerStyle={styles.content}>
      <View style={styles.assetRow}><View><Text style={styles.label}>Asset</Text><Text style={styles.value}>CKB</Text></View><View style={{ alignItems: 'flex-end' }}><Text style={styles.label}>Network</Text><Text style={styles.value}>Fiber testnet</Text></View></View>
      {done ? <View style={styles.success}><CheckCircle2 color={colors.moss} size={44} /><Text style={styles.successTitle}>Deposit received</Text><Text style={styles.successBody}>{ckb(deposit?.amountShannons)} was added to your wallet.</Text><ActionButton label="Back to wallet" onPress={() => router.replace('/wallet')} /></View>
      : !deposit ? <>
        <View style={styles.methods}><View style={[styles.method, styles.methodOn]}><Text style={styles.methodTitle}>Fiber invoice</Text><Text style={styles.methodSub}>Instant</Text></View><View style={[styles.method, { opacity: 0.55 }]}><Text style={styles.methodTitle}>On-chain CKB</Text><Pill text="COMING SOON" /></View></View>
        <Text style={styles.label}>Amount</Text>
        <View style={styles.presets}>{PRESETS.map(p => <Pressable key={p} onPress={() => setAmount(p)} style={[styles.chip, amount === p && styles.chipOn]}><Text style={[styles.chipText, amount === p && styles.chipTextOn]}>{p} CKB</Text></Pressable>)}</View>
        <TextInput accessibilityLabel="Deposit amount in CKB" keyboardType="decimal-pad" onChangeText={setAmount} placeholder="Other amount" placeholderTextColor={colors.muted} style={styles.input} value={amount} />
        <ActionButton label="Generate payment request" busy={busy} onPress={() => void create()} />
      </> : <>
        <Pill text={deposit.status === 'expired' ? 'EXPIRED' : 'WAITING FOR PAYMENT'} tone={deposit.status === 'expired' ? 'neutral' : 'warn'} />
        <InvoiceReceive invoice={deposit.invoice ?? ''} amountShannons={deposit.amountShannons} expiresAt={deposit.expiresAt} status={deposit.status} network={deposit.network} />
        <Text style={styles.small}>{deposit.status === 'expired' ? 'This request expired.' : `Expires in ${countdown(deposit.expiresAt, now)}. Your balance changes only after Fiber confirms the payment.`}</Text>
        {deposit.status === 'expired' ? <ActionButton label="Create a new request" onPress={() => setDeposit(null)} /> : null}
      </>}
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </KeyboardAwareScrollView>
  </SafeAreaView>;
}
const styles = StyleSheet.create({ safe: { backgroundColor: colors.background, flex: 1 }, header: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 20, paddingVertical: 10 }, title: { color: colors.ink, fontSize: 18, fontWeight: '800' }, content: { gap: 14, padding: 20, paddingBottom: 60 },
  assetRow: { backgroundColor: '#fff', borderRadius: 16, flexDirection: 'row', justifyContent: 'space-between', padding: 14 }, label: { color: colors.muted, fontSize: 12, fontWeight: '700' }, value: { color: colors.ink, fontSize: 16, fontWeight: '800', marginTop: 2 },
  methods: { flexDirection: 'row', gap: 10 }, method: { backgroundColor: '#fff', borderColor: '#E1E5DB', borderRadius: 14, borderWidth: 1, flex: 1, gap: 4, padding: 12 }, methodOn: { borderColor: colors.forest, borderWidth: 2 }, methodTitle: { color: colors.ink, fontSize: 14, fontWeight: '800' }, methodSub: { color: colors.muted, fontSize: 12 },
  presets: { flexDirection: 'row', gap: 8 }, chip: { backgroundColor: '#E8ECE4', borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8 }, chipOn: { backgroundColor: colors.forest }, chipText: { color: colors.muted, fontSize: 13, fontWeight: '700' }, chipTextOn: { color: '#fff' },
  input: { backgroundColor: '#fff', borderColor: '#D9DDD3', borderRadius: 12, borderWidth: 1, color: colors.ink, fontSize: 16, padding: 13 }, small: { color: colors.muted, fontSize: 12, textAlign: 'center' }, error: { color: '#9B2C2C', fontSize: 14 },
  success: { alignItems: 'center', backgroundColor: '#fff', borderRadius: 20, gap: 10, padding: 24 }, successTitle: { color: colors.ink, fontSize: 20, fontWeight: '800' }, successBody: { color: colors.muted, fontSize: 14, textAlign: 'center' } });
