import { router, useLocalSearchParams } from 'expo-router';
import { ArrowLeft } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { apiRequest } from '../src/api/client';
import { ckb } from '../src/components/invoice';
import { KeyboardAwareScrollView } from '../src/components/keyboard';
import { colors } from '../src/theme';

type Detail = { id: string; kind: string; at: string; mechanism: string; fiberPaymentHash: string | null; entries: { account: string; deltaShannons: string }[]; feeShannons?: string; feeNote?: string; returnOfOriginalReward?: { originalPaymentHash: string; note: string } };
export const WALLET_LABEL: Record<string, string> = { deposit: 'Deposit', recovered_reward: 'Recovered reward', reward_credit: 'Reward added to wallet', campaign_fund: 'Funded a campaign from wallet', campaign_fund_external: 'Campaign funded from external wallet', campaign_refund: 'Unused campaign funds returned', withdrawal_reserve: 'Withdrawal reserved', withdrawal_release: 'Withdrawal released', withdrawal_paid: 'Withdrawal paid', reward_paid_external: 'Reward paid to external wallet' };

export default function WalletTransaction() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [detail, setDetail] = useState<Detail | null>(null); const [error, setError] = useState('');
  useEffect(() => { apiRequest<Detail>(`/v1/wallet/transactions/${id}`).then(setDetail).catch(caught => setError(caught instanceof Error ? caught.message : 'Could not load this transaction.')); }, [id]);
  return <SafeAreaView style={styles.safe} edges={['top', 'bottom']}><KeyboardAwareScrollView contentContainerStyle={styles.content}>
    <Pressable accessibilityLabel="Back" onPress={() => router.back()} style={styles.back}><ArrowLeft color={colors.forest} size={22} /></Pressable>
    {error ? <Text style={styles.error}>{error}</Text> : null}
    {detail ? <>
      <Text style={styles.title}>{WALLET_LABEL[detail.kind] ?? detail.kind}</Text>
      <Text style={styles.body}>{new Date(detail.at).toLocaleString()}</Text>
      <View style={styles.card}><Text style={styles.label}>How this happened</Text><Text style={styles.body}>{detail.mechanism}</Text></View>
      <View style={styles.card}><Text style={styles.label}>Accounting entries</Text>{detail.entries.map((e, i) => <View key={i} style={styles.line}><Text style={styles.body}>{e.account}</Text><Text style={styles.value}>{ckb(e.deltaShannons)}</Text></View>)}</View>
      {detail.fiberPaymentHash ? <View style={styles.card}><Text style={styles.label}>Fiber payment hash</Text><Text selectable style={styles.mono}>{detail.fiberPaymentHash}</Text></View> : <View style={styles.card}><Text style={styles.body}>No Fiber payment hash: this step was an internal ledger movement.</Text></View>}
      {detail.feeNote ? <Text style={styles.body}>Fee {ckb(detail.feeShannons ?? '0')}. {detail.feeNote}</Text> : null}
      {detail.returnOfOriginalReward ? <View style={styles.card}><Text style={styles.label}>Original reward</Text><Text style={styles.body}>{detail.returnOfOriginalReward.note}</Text><Text selectable style={styles.mono}>Original Fiber payment {detail.returnOfOriginalReward.originalPaymentHash}</Text></View> : null}
    </> : null}
  </KeyboardAwareScrollView></SafeAreaView>;
}
const styles = StyleSheet.create({ safe: { backgroundColor: colors.background, flex: 1 }, content: { gap: 12, padding: 20, paddingBottom: 60 }, back: { paddingVertical: 8, width: 40 }, title: { color: colors.ink, fontSize: 28, fontWeight: '800' }, body: { color: colors.muted, fontSize: 14, lineHeight: 20 }, card: { backgroundColor: '#fff', borderRadius: 16, gap: 6, padding: 14 }, label: { color: colors.ink, fontSize: 14, fontWeight: '800' }, line: { flexDirection: 'row', justifyContent: 'space-between', gap: 10 }, value: { color: colors.ink, fontSize: 14, fontWeight: '800' }, mono: { color: colors.ink, fontFamily: 'monospace', fontSize: 11 }, error: { color: '#9B2C2C', fontSize: 14 } });
