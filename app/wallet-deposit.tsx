import { router, useLocalSearchParams } from 'expo-router';
import { ArrowLeft, CheckCircle2 } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, TextInput, View, Linking } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { API_URL, apiRequest } from '../src/api/client';
import { InvoiceReceive, ckb, toShannons } from '../src/components/invoice';
import { KeyboardAwareScrollView } from '../src/components/keyboard';
import { Pill } from '../src/components/walletUi';
import { ActionButton } from '../src/components/ui';
import { colors } from '../src/theme';
import { niceDateTime } from '../src/components/campaign';
import { emitDataChanged } from '../src/data/refresh';

type Deposit = { id: string; amountShannons: string; asset?: string; status: string; invoice?: string; createdAt?: string; removedFromList?: boolean; returnOfOriginalReward?: boolean; expiresAt: string; network: string; creditedAt?: string | null; txnId?: string | null };
const PRESETS = ['1', '2', '5', '10'];
const countdown = (iso: string, now: number) => { const s = Math.max(0, Math.floor((new Date(iso).getTime() - now) / 1000)); return `${Math.floor(s / 3600)}h ${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}m`; };

export default function WalletDeposit() {
  const [amount, setAmount] = useState('2'); const [deposit, setDeposit] = useState<Deposit | null>(null);
  const { id: openId } = useLocalSearchParams<{ id?: string }>();
  const [checking, setChecking] = useState(false);
  const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(t); }, []);
  // Reopening a pending request shows the ORIGINAL invoice: it is loaded from the server, never regenerated.
  useEffect(() => { if (!openId) return; let live = true; apiRequest<Deposit>(`/v1/wallet/deposits/${openId}`).then(d => { if (live) setDeposit(d); }).catch(() => { if (live) setError('Couldn’t load. Try again.'); }); return () => { live = false; }; }, [openId]);
  async function recheck() { if (!deposit) return; setChecking(true); setError(''); try { setDeposit(await apiRequest<Deposit>(`/v1/wallet/deposits/${deposit.id}`)); } catch { setError('We could not check the payment right now. Try again in a moment.'); } finally { setChecking(false); } }
  function removeFromList() { if (!deposit) return; Alert.alert('Remove from your wallet?', 'Hides it only. If the invoice is still paid, funds are credited.', [{ text: 'Keep', style: 'cancel' }, { text: 'Remove', style: 'destructive', onPress: () => { void apiRequest(`/v1/wallet/deposits/${deposit.id}/dismiss`, { method: 'POST', body: '{}' }).then(() => router.back()).catch(() => setError('Could not remove the request.')); } }]); }
  // The ticket proves the request comes from this signed-in account; it travels in the URL fragment, which is never sent to a server.
  async function openFaucet() {
    if (!deposit?.invoice) return;
    let ticket = '';
    try { ticket = (await apiRequest<{ ticket: string }>(`/v1/wallet/deposits/${deposit.id}/faucet-link`, { method: 'POST', body: '{}' })).ticket; } catch { /* the faucet still works for pasted invoices */ }
    void Linking.openURL(`${API_URL}/faucet#invoice=${encodeURIComponent(deposit.invoice)}${ticket ? `&ticket=${encodeURIComponent(ticket)}` : ''}&back=${encodeURIComponent(`wallet-deposit:${deposit.id}`)}`);
  }
  async function create() {
    const shannons = toShannons(amount); if (!shannons) { setError('Enter an amount like 2 or 1.5.'); return; }
    setBusy(true); setError('');
    try { setDeposit(await apiRequest<Deposit>('/v1/wallet/deposits', { method: 'POST', body: JSON.stringify({ amountShannons: shannons }) })); }
    catch (caught) { const text = caught instanceof Error ? caught.message : ''; setError(/3 open deposit/.test(text) ? 'You already have three unpaid deposit requests. Pay one or wait for it to expire.' : 'Couldn’t create the request. Try again.'); } finally { setBusy(false); }
  }
  // Settlement is read from Fiber on the server; this screen only asks and shows the answer.
  useEffect(() => {
    if (!deposit || deposit.status !== 'pending') return;
    const timer = setInterval(() => { apiRequest<Deposit>(`/v1/wallet/deposits/${deposit.id}`).then(setDeposit).catch(() => undefined); }, 4000);
    return () => clearInterval(timer);
  }, [deposit]);
  const done = deposit?.status === 'credited';
  const [balance, setBalance] = useState<string | null>(null);
  useEffect(() => { if (done) { emitDataChanged('wallet'); apiRequest<{ availableShannons?: string }>('/v1/wallet').then(w => setBalance(w.availableShannons ?? null)).catch(() => undefined); } }, [done]);
  return <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
    <View style={styles.header}><Pressable accessibilityLabel="Back" hitSlop={10} onPress={() => router.back()}><ArrowLeft color={colors.forest} size={22} /></Pressable><Text style={styles.title}>Deposit</Text><View style={{ width: 22 }} /></View>
    <KeyboardAwareScrollView contentContainerStyle={styles.content}>
      <View style={styles.assetRow}><View><Text style={styles.label}>Asset</Text><Text style={styles.value}>CKB</Text></View><View style={{ alignItems: 'flex-end' }}><Text style={styles.label}>Network</Text><Text style={styles.value}>Fiber testnet</Text></View></View>
      {done ? null : <HowToPay />}
      {done ? <View style={styles.success}><CheckCircle2 color={colors.moss} size={44} /><Text style={styles.successTitle}>Deposit received</Text><Text style={styles.successBody}>{ckb(deposit?.amountShannons)} was added to your wallet.</Text>{balance !== null ? <Text style={styles.successBody}>Available balance: {ckb(balance)}</Text> : null}<Text style={styles.small}>{deposit?.creditedAt ? niceDateTime(deposit.creditedAt) : ''} · {deposit?.network ?? 'CKB testnet'}</Text>{deposit?.txnId ? <ActionButton label="View receipt" tone="light" onPress={() => router.push({ pathname: '/wallet-transaction', params: { id: deposit.txnId! } })} /> : null}<ActionButton label="Back to wallet" onPress={() => router.replace('/wallet')} /></View>
      : !deposit ? <>
        <View style={styles.methods}><View style={[styles.method, styles.methodOn]}><Text style={styles.methodTitle}>Fiber invoice</Text><Text style={styles.methodSub}>Instant</Text></View><View style={[styles.method, { opacity: 0.55 }]}><Text style={styles.methodTitle}>On-chain CKB</Text><Pill text="COMING SOON" /></View></View>
        <Text style={styles.label}>Amount</Text>
        <View style={styles.presets}>{PRESETS.map(p => <Pressable key={p} onPress={() => setAmount(p)} style={[styles.chip, amount === p && styles.chipOn]}><Text style={[styles.chipText, amount === p && styles.chipTextOn]}>{p} CKB</Text></Pressable>)}</View>
        <TextInput accessibilityLabel="Deposit amount in CKB" keyboardType="decimal-pad" onChangeText={setAmount} placeholder="Other amount" placeholderTextColor={colors.muted} style={styles.input} value={amount} />
        <ActionButton label="Generate payment request" busy={busy} onPress={() => void create()} />
      </> : <>
        <Pill text={deposit.status === 'expired' ? 'EXPIRED' : 'WAITING FOR PAYMENT'} tone={deposit.status === 'expired' ? 'neutral' : 'warn'} />
        <InvoiceReceive invoice={deposit.invoice ?? ''} amountShannons={deposit.amountShannons} expiresAt={deposit.expiresAt} status={deposit.status} network={deposit.network} />
        <Text style={styles.small}>{deposit.status === 'expired' ? 'This request expired.' : `Created ${deposit.createdAt ? niceDateTime(deposit.createdAt) : ''}. Expires in ${countdown(deposit.expiresAt, now)}. Your balance changes only after Fiber confirms the payment.`}</Text>
        {deposit.status === 'pending' ? <>
          <ActionButton label={checking ? 'Checking…' : 'Check payment status'} tone="light" busy={checking} onPress={() => void recheck()} />
          {deposit.invoice ? <ActionButton label="Get testnet CKB (Walk faucet)" onPress={() => void openFaucet()} /> : null}
          <Text style={styles.small}>Opens the faucet with this invoice. Test CKB has no real value.</Text>
          {deposit.returnOfOriginalReward ? null : <Pressable accessibilityRole="button" onPress={removeFromList} hitSlop={10}><Text style={[styles.small, { textDecorationLine: 'underline' }]}>Remove request</Text></Pressable>}
        </> : null}
        {deposit.status === 'expired' ? <ActionButton label="Generate a new invoice" onPress={() => { setDeposit(null); router.setParams({ id: undefined }); }} /> : null}
      </>}
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </KeyboardAwareScrollView>
  </SafeAreaView>;
}

function HowToPay() {
  const [open, setOpen] = useState(false);
  const link = (label: string, url: string) => <Text accessibilityRole="link" onPress={() => void Linking.openURL(url)} style={helpStyles.link}>{label}</Text>;
  return <View style={helpStyles.box}>
    <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpen(value => !value)}><Text style={helpStyles.title}>{open ? 'Hide' : 'How to pay'}</Text></Pressable>
    {open ? <View style={{ gap: 8 }}>
      <Text style={helpStyles.body}><Text style={helpStyles.bold}>A Fiber invoice, not an address.</Text> Ordinary CKB wallets can’t pay it.</Text>
      <Text style={helpStyles.body}><Text style={helpStyles.bold}>Needs:</Text> a Fiber testnet node with an open channel and spendable balance.</Text>
      <Text style={helpStyles.body}><Text style={helpStyles.bold}>Get one:</Text> run a Fiber node or try the browser node. Faucet CKB must still be put into a channel. Untested with Walk.</Text>
      <Text style={helpStyles.body}><Text style={helpStyles.bold}>You may not need this.</Text> Rewards are credited directly; deposits are for sponsors. Testnet only, no real value.</Text>
      <Text style={helpStyles.body}><Text style={helpStyles.bold}>After paying:</Text> your balance updates once Fiber confirms. Unpaid requests change nothing.</Text>
      <View style={{ gap: 6 }}>{link('Fiber documentation', 'https://www.fiber.world/docs/')}{link('Experimental browser node', 'https://www.fiber.world/labs/browser-node')}{link('Nervos testnet faucet', 'https://faucet.nervos.org/')}</View>
    </View> : null}
  </View>;
}
const helpStyles = StyleSheet.create({
  box: { backgroundColor: '#EEF2E8', borderRadius: 14, gap: 8, padding: 14 },
  title: { color: colors.forest, fontSize: 15, fontWeight: '800' },
  body: { color: colors.ink, fontSize: 13, lineHeight: 19 },
  bold: { fontWeight: '800' },
  link: { color: colors.forest, fontSize: 13, fontWeight: '700', textDecorationLine: 'underline' },
});
const styles = StyleSheet.create({ safe: { backgroundColor: colors.background, flex: 1 }, header: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 20, paddingVertical: 10 }, title: { color: colors.ink, fontSize: 18, fontWeight: '800' }, content: { gap: 14, padding: 20, paddingBottom: 60 },
  assetRow: { backgroundColor: '#fff', borderRadius: 16, flexDirection: 'row', justifyContent: 'space-between', padding: 14 }, label: { color: colors.muted, fontSize: 12, fontWeight: '700' }, value: { color: colors.ink, fontSize: 16, fontWeight: '800', marginTop: 2 },
  methods: { flexDirection: 'row', gap: 10 }, method: { backgroundColor: '#fff', borderColor: '#E1E5DB', borderRadius: 14, borderWidth: 1, flex: 1, gap: 4, padding: 12 }, methodOn: { borderColor: colors.forest, borderWidth: 2 }, methodTitle: { color: colors.ink, fontSize: 14, fontWeight: '800' }, methodSub: { color: colors.muted, fontSize: 12 },
  presets: { flexDirection: 'row', gap: 8 }, chip: { backgroundColor: '#E8ECE4', borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8 }, chipOn: { backgroundColor: colors.forest }, chipText: { color: colors.muted, fontSize: 13, fontWeight: '700' }, chipTextOn: { color: '#fff' },
  input: { backgroundColor: '#fff', borderColor: '#D9DDD3', borderRadius: 12, borderWidth: 1, color: colors.ink, fontSize: 16, padding: 13 }, small: { color: colors.muted, fontSize: 12, textAlign: 'center' }, error: { color: '#9B2C2C', fontSize: 14 },
  success: { alignItems: 'center', backgroundColor: '#fff', borderRadius: 20, gap: 10, padding: 24 }, successTitle: { color: colors.ink, fontSize: 20, fontWeight: '800' }, successBody: { color: colors.muted, fontSize: 14, textAlign: 'center' } });
