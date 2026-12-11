import { router, useLocalSearchParams } from 'expo-router';
import { ArrowLeft } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { apiRequest } from '../src/api/client';
import { ckb } from '../src/components/invoice';
import { KIND_LABEL, Pill, TxIcon } from '../src/components/walletUi';
import { colors } from '../src/theme';

type Detail = { id: string; kind: string; at: string; mechanism: string; fiberPaymentHash: string | null; entries: { account: string; deltaShannons: string }[]; feeShannons?: string; feeNote?: string; returnOfOriginalReward?: { originalPaymentHash: string; note: string } };
const ACCOUNT: Record<string, string> = { available: 'Your wallet', withdrawing: 'Reserved for withdrawal', escrow: 'Campaign funds', fiber: 'Fiber network' };
const accountName = (a: string) => ACCOUNT[a.split(':').pop() ?? ''] ?? a;

function Row({ k, children }: { k: string; children: React.ReactNode }) { return <View style={styles.line}><Text style={styles.k}>{k}</Text><View style={{ flex: 1, alignItems: 'flex-end' }}>{children}</View></View>; }

export default function WalletTransaction() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [detail, setDetail] = useState<Detail | null>(null); const [error, setError] = useState('');
  useEffect(() => { apiRequest<Detail>(`/v1/wallet/transactions/${id}`).then(setDetail).catch(() => setError('We could not load this transaction.')); }, [id]);
  const mine = detail?.entries.find(e => e.account.startsWith('user:you'));
  const delta = mine ? BigInt(mine.deltaShannons) : 0n;
  return <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
    <View style={styles.header}><Pressable accessibilityLabel="Back" hitSlop={10} onPress={() => router.back()}><ArrowLeft color={colors.forest} size={22} /></Pressable><Text style={styles.title}>Transaction</Text><View style={{ width: 22 }} /></View>
    <ScrollView contentContainerStyle={styles.content}>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {detail ? <>
        <View style={styles.hero}><TxIcon kind={detail.kind} size={56} /><Text style={styles.kind}>{KIND_LABEL[detail.kind] ?? detail.kind}</Text>
          <Text style={[styles.amount, { color: delta < 0n ? '#9B2C2C' : colors.moss }]}>{delta > 0n ? '+' : ''}{ckb(delta)}</Text><Pill text="COMPLETED" tone="good" /></View>
        <View style={styles.card}>
          <Row k="Date"><Text style={styles.v}>{new Date(detail.at).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })}</Text></Row>
          <Row k="Type of movement"><Text style={[styles.v, { textAlign: 'right' }]}>{detail.fiberPaymentHash ? 'Fiber network payment' : 'Internal wallet entry'}</Text></Row>
          {detail.feeShannons ? <Row k="Fee"><Text style={styles.v}>{ckb(detail.feeShannons)}</Text></Row> : null}
        </View>
        <Text style={styles.note}>{detail.mechanism}</Text>
        {detail.returnOfOriginalReward ? <View style={styles.card}><Text style={styles.v}>Recovered reward</Text><Text style={styles.note}>{detail.returnOfOriginalReward.note}</Text><Text style={styles.k}>Original reward payment</Text><Text selectable style={styles.mono}>{detail.returnOfOriginalReward.originalPaymentHash}</Text></View> : null}
        {detail.fiberPaymentHash ? <View style={styles.card}><Text style={styles.k}>Fiber payment hash</Text><Text selectable style={styles.mono}>{detail.fiberPaymentHash}</Text></View> : null}
        <Text style={styles.section}>Accounting</Text>
        <View style={styles.card}>{detail.entries.map((e, i) => <View key={i} style={styles.line}><Text style={styles.k}>{accountName(e.account)}</Text><Text style={styles.v}>{BigInt(e.deltaShannons) > 0n ? '+' : ''}{ckb(e.deltaShannons)}</Text></View>)}</View>
      </> : null}
    </ScrollView>
  </SafeAreaView>;
}
const styles = StyleSheet.create({ safe: { backgroundColor: colors.background, flex: 1 }, header: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 20, paddingVertical: 10 }, title: { color: colors.ink, fontSize: 18, fontWeight: '800' }, content: { gap: 14, padding: 20, paddingBottom: 60 },
  hero: { alignItems: 'center', gap: 8, paddingVertical: 8 }, kind: { color: colors.ink, fontSize: 16, fontWeight: '800' }, amount: { fontSize: 34, fontWeight: '800' }, card: { backgroundColor: '#fff', borderRadius: 16, gap: 10, padding: 16 }, line: { alignItems: 'flex-start', flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  k: { color: colors.muted, fontSize: 13 }, v: { color: colors.ink, fontSize: 14, fontWeight: '700' }, note: { color: colors.muted, fontSize: 13, lineHeight: 19 }, section: { color: colors.ink, fontSize: 15, fontWeight: '800', marginTop: 4 }, mono: { color: colors.ink, fontFamily: 'monospace', fontSize: 10 }, error: { color: '#9B2C2C', fontSize: 14 } });
