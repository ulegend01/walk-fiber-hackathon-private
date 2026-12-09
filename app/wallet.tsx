import { router, useFocusEffect } from 'expo-router';
import { ArrowLeft } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { apiRequest } from '../src/api/client';
import { ckb } from '../src/components/invoice';
import { KeyboardAwareScrollView } from '../src/components/keyboard';
import { ActionButton, StatePanel } from '../src/components/ui';
import { colors } from '../src/theme';
import { WALLET_LABEL } from './wallet-transaction';

type Dashboard = {
  enabled: boolean; custody: string; note?: string;
  availableShannons?: string; pendingDepositShannons?: string; pendingWithdrawalShannons?: string; reservedCampaignShannons?: string;
  pendingDeposits?: { id: string; amountShannons: string; returnOfOriginalReward: boolean }[];
  rewardsToClaim?: { challengeId: string; title: string; amountShannons: string; canCreditToWallet: boolean }[];
  lifetimeRewardsReceivedShannons?: string;
  rewardsReceived?: { kind: string; amountShannons: string; title: string; at: string; receipt: string }[];
  history?: { id: string; kind: string; at: string; deltaShannons: string }[];
};

export default function Wallet() {
  const [data, setData] = useState<Dashboard | null>(null); const [error, setError] = useState(''); const [busy, setBusy] = useState(false); const [notice, setNotice] = useState('');
  const load = useCallback(async () => { try { setData(await apiRequest<Dashboard>('/v1/wallet')); setError(''); } catch (caught) { setError(caught instanceof Error ? caught.message : 'Could not load the wallet.'); } }, []);
  useFocusEffect(useCallback(() => { void load(); }, [load]));
  async function claim(challengeId: string) {
    setBusy(true); setError(''); setNotice('');
    try { await apiRequest(`/v1/wallet/claim/${challengeId}`, { method: 'POST', body: '{}' }); setNotice('Reward added to your wallet. This is a ledger entry, not a Fiber payment.'); await load(); } catch (caught) { setError(caught instanceof Error ? caught.message : 'Could not claim.'); } finally { setBusy(false); }
  }
  return <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
    <KeyboardAwareScrollView contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={false} onRefresh={() => void load()} />}>
      <Pressable accessibilityLabel="Back" onPress={() => router.back()} style={styles.back}><ArrowLeft color={colors.forest} size={22} /></Pressable>
      <Text style={styles.eyebrow}>Custodial · testnet only</Text>
      <Text style={styles.title}>Walk Wallet</Text>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {notice ? <Text style={styles.ok}>{notice}</Text> : null}
      {!data ? (error ? null : <Text style={styles.body}>Loading…</Text>) : !data.enabled ? <StatePanel title="Wallet not available" body={`${data.note ?? ''}`} /> : <>
        <View style={styles.hero}><Text style={styles.heroLabel}>Available to spend</Text><Text style={styles.heroValue}>{ckb(data.availableShannons)}</Text><Text style={styles.heroSub}>Test tokens, no real-world value</Text></View>
        <View style={styles.row}><View style={{ flex: 1 }}><ActionButton label="Add funds" onPress={() => router.push('/wallet-deposit')} /></View><View style={{ flex: 1 }}><ActionButton label="Withdraw" tone="light" onPress={() => router.push('/wallet-withdraw')} /></View></View>
        <ActionButton label="Sponsor a campaign" tone="light" onPress={() => router.push('/sponsor-dashboard')} />

        <View style={styles.grid}>
          <View style={styles.mini}><Text style={styles.miniValue}>{ckb(data.reservedCampaignShannons)}</Text><Text style={styles.miniLabel}>Committed to campaigns</Text></View>
          <View style={styles.mini}><Text style={styles.miniValue}>{ckb(data.pendingWithdrawalShannons)}</Text><Text style={styles.miniLabel}>Pending withdrawals</Text></View>
          <View style={styles.mini}><Text style={styles.miniValue}>{ckb(data.pendingDepositShannons)}</Text><Text style={styles.miniLabel}>Pending deposits</Text></View>
          <View style={styles.mini}><Text style={styles.miniValue}>{ckb(data.lifetimeRewardsReceivedShannons)}</Text><Text style={styles.miniLabel}>Rewards earned, all time</Text></View>
        </View>
        <Text style={styles.note}>Only “Available” can be spent. Committed and pending amounts are not spendable. “Rewards earned” is history, not a balance, and includes rewards paid to an external wallet.</Text>

        {data.pendingDeposits?.length ? <><Text style={styles.section}>Open deposit requests</Text>{data.pendingDeposits.map(d => <Pressable key={d.id} onPress={() => router.push('/wallet-deposit')} style={styles.card}><Text style={styles.cardTitle}>{ckb(d.amountShannons)}{d.returnOfOriginalReward ? ' · return of original reward' : ''}</Text><Text style={styles.body}>Waiting for a Fiber payment.</Text></Pressable>)}</> : null}

        {data.rewardsToClaim?.length ? <><Text style={styles.section}>Rewards ready to claim</Text>
          {data.rewardsToClaim.map(r => <View key={r.challengeId} style={styles.card}><Text style={styles.cardTitle}>{r.title}</Text><Text style={styles.body}>{ckb(r.amountShannons)}</Text>
            {r.canCreditToWallet ? <ActionButton label="Add to my wallet" busy={busy} onPress={() => void claim(r.challengeId)} /> : <Text style={styles.body}>This campaign was funded from an external wallet, so claim it with a Fiber invoice.</Text>}
            <ActionButton label="Pay to an external wallet instead" tone="light" onPress={() => router.push({ pathname: '/claims', params: { challengeId: r.challengeId } })} /></View>)}</> : null}

        <Text style={styles.section}>Activity</Text>
        {data.history?.length ? data.history.map(h => <Pressable key={h.id} onPress={() => router.push({ pathname: '/wallet-transaction', params: { id: h.id } })} style={styles.line}><View style={{ flex: 1 }}><Text style={styles.cardTitle}>{WALLET_LABEL[h.kind] ?? h.kind}</Text><Text style={styles.small}>{new Date(h.at).toLocaleString()}</Text></View><Text style={[styles.amount, { color: BigInt(h.deltaShannons) < 0n ? '#9B2C2C' : colors.moss }]}>{BigInt(h.deltaShannons) > 0n ? '+' : ''}{ckb(h.deltaShannons)}</Text></Pressable>) : <Text style={styles.body}>No wallet activity yet.</Text>}

        <Text style={styles.section}>Rewards earned</Text>
        {data.rewardsReceived?.length ? data.rewardsReceived.map((r, i) => <View key={i} style={styles.card}><Text style={styles.cardTitle}>{r.title} · {ckb(r.amountShannons)}</Text><Text style={styles.body}>{r.receipt}</Text></View>) : <Text style={styles.body}>No rewards yet.</Text>}

        <View style={styles.custody}><Text style={styles.custodyTitle}>Who holds these funds</Text><Text style={styles.custodyBody}>{data.custody}</Text><Text style={styles.custodyBody}>You will never be shown a private key because you do not hold one: Walk does. A user-controlled wallet is a planned later step.</Text></View>
      </>}
    </KeyboardAwareScrollView>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  safe: { backgroundColor: colors.background, flex: 1 }, content: { gap: 10, padding: 20, paddingBottom: 60 }, back: { paddingVertical: 8, width: 40 },
  eyebrow: { color: colors.moss, fontSize: 13, fontWeight: '800', letterSpacing: 1.2, textTransform: 'uppercase' }, title: { color: colors.ink, fontSize: 34, fontWeight: '800' },
  hero: { backgroundColor: colors.forest, borderRadius: 24, padding: 22 }, heroLabel: { color: '#D5E2D0', fontSize: 14, fontWeight: '700' }, heroValue: { color: colors.lime, fontSize: 38, fontWeight: '800', marginTop: 6 }, heroSub: { color: '#D5E2D0', fontSize: 12, marginTop: 4 },
  row: { flexDirection: 'row', gap: 10 }, grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 }, mini: { backgroundColor: '#fff', borderRadius: 16, flexBasis: '47%', flexGrow: 1, padding: 14 }, miniValue: { color: colors.ink, fontSize: 16, fontWeight: '800' }, miniLabel: { color: colors.muted, fontSize: 12, marginTop: 2 },
  note: { color: colors.muted, fontSize: 12, lineHeight: 17 }, section: { color: colors.ink, fontSize: 20, fontWeight: '800', marginTop: 18 },
  card: { backgroundColor: '#fff', borderRadius: 18, gap: 8, padding: 16 }, cardTitle: { color: colors.ink, fontSize: 15, fontWeight: '800' }, body: { color: colors.muted, fontSize: 14, lineHeight: 20 }, small: { color: colors.muted, fontSize: 12 },
  line: { alignItems: 'center', borderBottomColor: '#E4E7DF', borderBottomWidth: 1, flexDirection: 'row', gap: 10, paddingVertical: 12 }, amount: { fontSize: 15, fontWeight: '800' },
  custody: { backgroundColor: '#FFF6DD', borderRadius: 16, gap: 6, marginTop: 20, padding: 16 }, custodyTitle: { color: '#5C4A12', fontSize: 14, fontWeight: '800' }, custodyBody: { color: '#5C4A12', fontSize: 12, lineHeight: 18 },
  error: { color: '#9B2C2C', fontSize: 14 }, ok: { color: colors.moss, fontSize: 14, fontWeight: '700' },
});
