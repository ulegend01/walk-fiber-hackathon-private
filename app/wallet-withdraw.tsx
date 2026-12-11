import { router } from 'expo-router';
import { ArrowLeft, CheckCircle2, Clock, XCircle } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { apiRequest } from '../src/api/client';
import { InvoiceInput, ckb } from '../src/components/invoice';
import { KeyboardAwareScrollView } from '../src/components/keyboard';
import { Pill } from '../src/components/walletUi';
import { ActionButton } from '../src/components/ui';
import { colors } from '../src/theme';

type Preview = { amountShannons: string; network: string; destination: string | null; expiresAt: string | null; description: string | null; feeShannons: string; feeNote: string; availableShannons: string; balanceAfterShannons: string; canWithdraw: boolean; problems: string[] };
type Phase = { phase: 'preparing' | 'sending' | 'confirming' | 'completed' | 'failed' | 'uncertain'; label: string; detail: string; final: boolean };
type Result = { id: string; payment?: Phase; status: string; amountShannons: string; failureReason: string | null; note?: string; paymentHash: string | null; settledAt: string | null };
const friendly = (text: string) => /already used/.test(text) ? 'That invoice was already used for a withdrawal. Ask for a new one.' : /too low/.test(text) ? 'Your available balance is lower than this invoice.' : /outbound|do not cover|paused/.test(text) ? 'Withdrawals are paused for a moment while Walk checks its funds. Your balance is untouched. Try again shortly.' : /not valid|read that invoice|could not read/i.test(text) ? text : /confirm/i.test(text) ? text : 'We could not complete that. Nothing was taken from your balance. Please try again.';
const short = (text: string | null) => (text ? `${text.slice(0, 8)}…${text.slice(-6)}` : 'Not shown in the invoice');

function Row({ k, v, strong }: { k: string; v: string; strong?: boolean }) { return <View style={styles.line}><Text style={styles.k}>{k}</Text><Text style={[styles.v, strong && { fontSize: 17 }]}>{v}</Text></View>; }

export default function WalletWithdraw() {
  const [invoice, setInvoice] = useState(''); const [preview, setPreview] = useState<Preview | null>(null); const [result, setResult] = useState<Result | null>(null); const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  async function review() { setBusy(true); setError(''); try { setPreview(await apiRequest<Preview>('/v1/wallet/withdrawals/preview', { method: 'POST', body: JSON.stringify({ invoice }) })); } catch (caught) { setError(friendly(caught instanceof Error ? caught.message : '')); } finally { setBusy(false); } }
  async function send() { setBusy(true); setError(''); try { setResult(await apiRequest<Result>('/v1/wallet/withdrawals', { method: 'POST', body: JSON.stringify({ invoice, confirm: true }) })); } catch (caught) { setError(friendly(caught instanceof Error ? caught.message : '')); } finally { setBusy(false); } }
  useEffect(() => {
    if (!result || result.payment?.final) return;
    const timer = setInterval(() => { apiRequest<Result>('/v1/wallet/withdrawals/' + result.id).then(next => setResult(next)).catch(() => undefined); }, 2500);
    return () => clearInterval(timer);
  }, [result]);
  const step = result ? 3 : preview ? 2 : 1;
  return <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
    <View style={styles.header}><Pressable accessibilityLabel="Back" hitSlop={10} onPress={() => (preview && !result ? setPreview(null) : router.back())}><ArrowLeft color={colors.forest} size={22} /></Pressable><Text style={styles.title}>Withdraw</Text><Text style={styles.step}>Step {step} of 3</Text></View>
    <KeyboardAwareScrollView contentContainerStyle={styles.content}>
      {step === 1 ? <>
        <Text style={styles.h}>Where should it go?</Text>
        <View style={styles.methods}><View style={[styles.method, styles.methodOn]}><Text style={styles.methodTitle}>Fiber invoice</Text><Text style={styles.methodSub}>Testnet, instant</Text></View><View style={[styles.method, { opacity: 0.55 }]}><Text style={styles.methodTitle}>On-chain CKB</Text><Pill text="COMING SOON" /></View></View>
        <Text style={styles.k}>Paste or scan an invoice for the exact amount you want to receive.</Text>
        <InvoiceInput value={invoice} onChange={setInvoice} />
        <ActionButton label="Review" busy={busy} disabled={invoice.length < 40} onPress={() => void review()} />
      </> : null}
      {step === 2 && preview ? <>
        <Text style={styles.h}>Review withdrawal</Text>
        <View style={styles.card}>
          <Text style={styles.big}>{ckb(preview.amountShannons)}</Text>
          <Row k="To" v={short(preview.destination)} /><Row k="Network" v={preview.network} /><Row k="Fee" v="Free (Walk pays)" />
          <Row k="Available now" v={ckb(preview.availableShannons)} /><Row k="Balance after" v={ckb(preview.balanceAfterShannons)} strong />
        </View>
        {preview.problems.map(p => <Text key={p} style={styles.error}>{p}</Text>)}
        <Text style={styles.k}>This pays the invoice over Fiber and cannot be undone once sent. The amount is reserved first and returned if the payment fails.</Text>
        <ActionButton label="Confirm and withdraw" busy={busy} disabled={!preview.canWithdraw} onPress={() => void send()} />
        <ActionButton label="Back" tone="light" onPress={() => setPreview(null)} />
      </> : null}
      {step === 3 && result ? <View style={styles.resultCard}>
        {result.status === 'paid' ? <CheckCircle2 color={colors.moss} size={46} /> : result.status === 'failed' ? <XCircle color="#9B2C2C" size={46} /> : <Clock color="#8A5D12" size={46} />}
        <Text style={styles.h}>{result.payment?.label ?? (result.status === 'paid' ? 'Payment completed' : result.status === 'failed' ? 'Payment failed' : 'Confirming payment')}</Text>
        <Text style={styles.big}>{ckb(result.amountShannons)}</Text>
        <Text style={styles.k}>{result.status === 'paid' ? 'Paid over Fiber. This receipt is a genuine network payment.' : (result.payment?.detail ?? 'Held in reserve until Fiber confirms the result. You do not need to do anything.')}</Text>
        {result.paymentHash ? <Text selectable style={styles.mono}>Fiber payment hash{'\n'}{result.paymentHash}</Text> : null}
        <ActionButton label="Back to wallet" onPress={() => router.replace('/wallet')} />
      </View> : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </KeyboardAwareScrollView>
  </SafeAreaView>;
}
const styles = StyleSheet.create({ safe: { backgroundColor: colors.background, flex: 1 }, header: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 20, paddingVertical: 10 }, title: { color: colors.ink, fontSize: 18, fontWeight: '800' }, step: { color: colors.muted, fontSize: 12, fontWeight: '700' }, content: { gap: 14, padding: 20, paddingBottom: 60 },
  h: { color: colors.ink, fontSize: 22, fontWeight: '800' }, k: { color: colors.muted, fontSize: 13, lineHeight: 19 }, v: { color: colors.ink, fontSize: 14, fontWeight: '700' }, big: { color: colors.ink, fontSize: 32, fontWeight: '800' }, error: { color: '#9B2C2C', fontSize: 14, lineHeight: 20 },
  methods: { flexDirection: 'row', gap: 10 }, method: { backgroundColor: '#fff', borderColor: '#E1E5DB', borderRadius: 14, borderWidth: 1, flex: 1, gap: 4, padding: 12 }, methodOn: { borderColor: colors.forest, borderWidth: 2 }, methodTitle: { color: colors.ink, fontSize: 14, fontWeight: '800' }, methodSub: { color: colors.muted, fontSize: 12 },
  card: { backgroundColor: '#fff', borderRadius: 18, gap: 10, padding: 18 }, line: { flexDirection: 'row', justifyContent: 'space-between', gap: 10 }, resultCard: { alignItems: 'center', backgroundColor: '#fff', borderRadius: 20, gap: 10, padding: 24 }, mono: { color: colors.ink, fontFamily: 'monospace', fontSize: 10, textAlign: 'center' } });
