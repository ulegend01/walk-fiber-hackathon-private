import { router } from 'expo-router';
import { ArrowLeft } from 'lucide-react-native';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { apiRequest } from '../src/api/client';
import { KeyboardAwareScrollView } from '../src/components/keyboard';
import { ActionButton, StatePanel } from '../src/components/ui';
import { colors } from '../src/theme';

type Dashboard = {
  enabled: boolean; custody: string; note?: string; network?: string;
  availableShannons?: string; pendingDepositShannons?: string; pendingWithdrawalShannons?: string; reservedCampaignShannons?: string;
  rewardsToClaim?: { challengeId: string; title: string; amountShannons: string; canCreditToWallet: boolean }[];
  lifetimeRewardsReceivedShannons?: string;
  rewardsReceived?: { kind: string; amountShannons: string; title: string; at: string; receipt: string }[];
  history?: { kind: string; at: string; deltaShannons: string }[];
};
type Deposit = { id: string; amountShannons: string; status: string; invoice?: string };

/** Exact integer shannons to a CKB string (1 CKB = 100,000,000 shannons), no floating point. */
const ckb = (shannons = '0') => { const n = BigInt(shannons); const sign = n < 0n ? '−' : ''; const abs = n < 0n ? -n : n; const frac = (abs % 100000000n).toString().padStart(8, '0').replace(/0+$/, ''); return `${sign}${abs / 100000000n}${frac ? `.${frac}` : ''} CKB`; };
const toShannons = (text: string) => { const m = /^(\d+)(?:\.(\d{1,8}))?$/.exec(text.trim()); return m ? (BigInt(m[1]) * 100000000n + BigInt((m[2] ?? '').padEnd(8, '0') || '0')).toString() : null; };
const LABEL: Record<string, string> = { deposit: 'Deposit', reward_credit: 'Reward credited', campaign_fund: 'Funded a campaign', campaign_refund: 'Unused campaign funds returned', withdrawal_reserve: 'Withdrawal reserved', withdrawal_release: 'Withdrawal released', withdrawal_paid: 'Withdrawal paid' };

export default function Wallet() {
  const [data, setData] = useState<Dashboard | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [amount, setAmount] = useState('');
  const [deposit, setDeposit] = useState<Deposit | null>(null);
  const [invoice, setInvoice] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => { try { setData(await apiRequest<Dashboard>('/v1/wallet')); setError(''); } catch (caught) { setError(caught instanceof Error ? caught.message : 'Could not load the wallet.'); } }, []);
  useEffect(() => { apiRequest<Dashboard>('/v1/wallet').then(setData).catch(caught => setError(caught instanceof Error ? caught.message : 'Could not load the wallet.')); }, []);
  async function run(work: () => Promise<void>) { setBusy(true); setError(''); setNotice(''); try { await work(); await load(); } catch (caught) { setError(caught instanceof Error ? caught.message : 'That did not work.'); } finally { setBusy(false); } }

  const startDeposit = () => run(async () => {
    const shannons = toShannons(amount); if (!shannons) throw new Error('Enter an amount in CKB, for example 2 or 1.5.');
    setDeposit(await apiRequest<Deposit>('/v1/wallet/deposits', { method: 'POST', body: JSON.stringify({ amountShannons: shannons }) }));
  });
  const checkDeposit = () => run(async () => { if (!deposit) return; const next = await apiRequest<Deposit>(`/v1/wallet/deposits/${deposit.id}`); setDeposit(next); setNotice(next.status === 'credited' ? 'Deposit received and added to your balance.' : next.status === 'expired' ? 'This deposit request expired.' : 'Not paid yet. Pay the invoice from your Fiber wallet, then check again.'); });
  const claim = (challengeId: string) => run(async () => { await apiRequest(`/v1/wallet/claim/${challengeId}`, { method: 'POST', body: '{}' }); setNotice('Reward credited to your wallet. This is a ledger entry, not a Fiber payment.'); });
  const withdraw = () => run(async () => { const r = await apiRequest<{ status: string; failureReason?: string; note?: string }>('/v1/wallet/withdrawals', { method: 'POST', body: JSON.stringify({ invoice: invoice.trim(), confirm: true }) }); setInvoice(''); setNotice(r.status === 'paid' ? 'Withdrawal paid over Fiber.' : r.status === 'failed' ? `Withdrawal failed, nothing was taken. ${r.failureReason ?? ''}` : r.note ?? 'Withdrawal is being processed.'); });

  return <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
    <KeyboardAwareScrollView contentContainerStyle={styles.content}>
      <Pressable accessibilityLabel="Back" onPress={() => router.back()} style={styles.back}><ArrowLeft color={colors.forest} size={22} /></Pressable>
      <Text style={styles.eyebrow}>Walk Wallet · testnet</Text>
      <Text style={styles.title}>Wallet</Text>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {notice ? <Text style={styles.ok}>{notice}</Text> : null}
      {!data ? (error ? null : <Text style={styles.body}>Loading…</Text>) : !data.enabled ? <StatePanel title="Wallet not switched on" body={`${data.note ?? ''} You can still claim rewards to an external Fiber wallet from the challenge screen.`} /> : <>
        <View style={styles.hero}><Text style={styles.heroLabel}>Available to spend</Text><Text style={styles.heroValue}>{ckb(data.availableShannons)}</Text>
          <Text style={styles.heroSub}>Test tokens, no real-world value</Text></View>
        <View style={styles.row}>
          <View style={styles.mini}><Text style={styles.miniValue}>{ckb(data.pendingWithdrawalShannons)}</Text><Text style={styles.miniLabel}>Withdrawing</Text></View>
          <View style={styles.mini}><Text style={styles.miniValue}>{ckb(data.reservedCampaignShannons)}</Text><Text style={styles.miniLabel}>Held in your campaigns</Text></View>
        </View>
        <Text style={styles.note}>{data.note}</Text>

        {data.rewardsToClaim?.length ? <><Text style={styles.section}>Rewards ready to claim</Text>
          {data.rewardsToClaim.map(r => <View key={r.challengeId} style={styles.card}><Text style={styles.cardTitle}>{r.title}</Text><Text style={styles.body}>{ckb(r.amountShannons)}</Text>
            {r.canCreditToWallet ? <ActionButton label="Add to my wallet" onPress={() => void claim(r.challengeId)} disabled={busy} /> : <Text style={styles.body}>This campaign was funded from an external wallet, so claim it with a Fiber invoice on the challenge screen.</Text>}</View>)}</> : null}

        <Text style={styles.section}>Add funds</Text>
        <View style={styles.card}><Text style={styles.body}>Create a deposit invoice, then pay it from any Fiber testnet wallet or node. Your balance updates once Fiber confirms payment.</Text>
          <TextInput accessibilityLabel="Deposit amount in CKB" keyboardType="decimal-pad" onChangeText={setAmount} placeholder="Amount in CKB, e.g. 2" placeholderTextColor={colors.muted} style={styles.input} value={amount} />
          <ActionButton label="Create deposit invoice" onPress={() => void startDeposit()} disabled={busy} />
          {deposit?.invoice ? <><Text selectable style={styles.mono}>{deposit.invoice}</Text>
            <View style={styles.row}><View style={{ flex: 1 }}><ActionButton label="Share invoice" onPress={() => void Share.share({ message: deposit.invoice ?? '' })} /></View><View style={{ flex: 1 }}><ActionButton label="I paid it" onPress={() => void checkDeposit()} disabled={busy} /></View></View></> : deposit ? <Text style={styles.body}>Deposit {deposit.status}.</Text> : null}</View>

        <Text style={styles.section}>Withdraw</Text>
        <View style={styles.card}><Text style={styles.body}>Paste a Fiber testnet invoice for the exact amount to receive. The amount is reserved first and returned if the payment fails. Up to 100 CKB each.</Text>
          <TextInput accessibilityLabel="Withdrawal invoice" autoCapitalize="none" autoCorrect={false} multiline onChangeText={setInvoice} placeholder="fibt…" placeholderTextColor={colors.muted} style={[styles.input, { minHeight: 70 }]} value={invoice} />
          <ActionButton label="Withdraw to this invoice" onPress={() => void withdraw()} disabled={busy || invoice.trim().length < 20} /></View>

        <Text style={styles.section}>Rewards received</Text>
        {data.rewardsReceived?.length ? data.rewardsReceived.map((r, i) => <View key={i} style={styles.card}><Text style={styles.cardTitle}>{r.title} · {ckb(r.amountShannons)}</Text><Text style={styles.body}>{r.receipt}</Text></View>) : <Text style={styles.body}>No rewards received yet. Rewards are history, not a balance.</Text>}

        <Text style={styles.section}>Wallet activity</Text>
        {data.history?.length ? data.history.map((h, i) => <View key={i} style={styles.line}><Text style={styles.body}>{LABEL[h.kind] ?? h.kind}</Text><Text style={[styles.body, { fontWeight: '800' }]}>{ckb(h.deltaShannons)}</Text></View>) : <Text style={styles.body}>No activity yet.</Text>}

        <View style={styles.custody}><Text style={styles.custodyTitle}>Who holds these funds</Text><Text style={styles.custodyBody}>{data.custody}</Text></View>
      </>}
    </KeyboardAwareScrollView>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  safe: { backgroundColor: colors.background, flex: 1 }, content: { padding: 20, paddingBottom: 60 }, back: { paddingVertical: 8, width: 40 },
  eyebrow: { color: colors.moss, fontSize: 13, fontWeight: '800', letterSpacing: 1.2, marginTop: 12, textTransform: 'uppercase' }, title: { color: colors.ink, fontSize: 34, fontWeight: '800', marginBottom: 10 },
  hero: { backgroundColor: colors.forest, borderRadius: 24, marginTop: 8, padding: 22 }, heroLabel: { color: '#D5E2D0', fontSize: 14, fontWeight: '700' }, heroValue: { color: colors.lime, fontSize: 38, fontWeight: '800', marginTop: 6 }, heroSub: { color: '#D5E2D0', fontSize: 12, marginTop: 4 },
  row: { flexDirection: 'row', gap: 10, marginTop: 10 }, mini: { backgroundColor: '#fff', borderRadius: 16, flex: 1, padding: 14 }, miniValue: { color: colors.ink, fontSize: 16, fontWeight: '800' }, miniLabel: { color: colors.muted, fontSize: 12, marginTop: 2 },
  note: { color: colors.muted, fontSize: 12, lineHeight: 17, marginTop: 10 }, section: { color: colors.ink, fontSize: 20, fontWeight: '800', marginBottom: 8, marginTop: 24 },
  card: { backgroundColor: '#fff', borderRadius: 18, gap: 10, marginBottom: 10, padding: 16 }, cardTitle: { color: colors.ink, fontSize: 16, fontWeight: '800' }, body: { color: colors.muted, fontSize: 14, lineHeight: 20 },
  input: { backgroundColor: colors.background, borderColor: '#D9DDD3', borderRadius: 12, borderWidth: 1, color: colors.ink, fontSize: 15, padding: 12 }, mono: { color: colors.ink, fontFamily: 'monospace', fontSize: 11 },
  line: { borderBottomColor: '#E4E7DF', borderBottomWidth: 1, flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 10 },
  custody: { backgroundColor: '#FFF6DD', borderRadius: 16, marginTop: 24, padding: 16 }, custodyTitle: { color: '#5C4A12', fontSize: 14, fontWeight: '800' }, custodyBody: { color: '#5C4A12', fontSize: 12, lineHeight: 18, marginTop: 4 },
  error: { color: '#9B2C2C', fontSize: 14, marginVertical: 8 }, ok: { color: colors.moss, fontSize: 14, fontWeight: '700', marginVertical: 8 },
});
