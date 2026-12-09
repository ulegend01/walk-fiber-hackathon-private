import { router } from 'expo-router';
import { ArrowLeft, Coins, KeyRound, ShieldCheck, Waypoints } from 'lucide-react-native';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors } from '../src/theme';

const ITEMS = [
  { Icon: Coins, title: 'Test tokens only', body: 'Everything here is CKB testnet. It has no real-world monetary value and cannot be bought or sold.' },
  { Icon: KeyRound, title: 'Custodial', body: 'Walk holds the funds and the keys. Your balance is a claim recorded in Walk’s ledger, so there is no private key or recovery phrase to keep.' },
  { Icon: Waypoints, title: 'Real Fiber payments where it counts', body: 'Deposits and withdrawals are genuine Fiber payments. Rewards credited to the wallet and campaign funding from the wallet are internal ledger entries with no Fiber payment, and the app says which is which.' },
  { Icon: ShieldCheck, title: 'Limited preview', body: 'Open to authorised demonstration accounts. Withdrawals are limited to 100 CKB. Walk pays routing fees. On-chain deposits and withdrawals are coming later.' },
];

export default function WalletInfo() {
  return <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
    <View style={styles.header}><Pressable accessibilityLabel="Back" hitSlop={10} onPress={() => router.back()}><ArrowLeft color={colors.forest} size={22} /></Pressable><Text style={styles.title}>About this wallet</Text><View style={{ width: 22 }} /></View>
    <ScrollView contentContainerStyle={styles.content}>
      <View style={styles.banner}><Text style={styles.bannerText}>CUSTODIAL · TESTNET ONLY</Text></View>
      {ITEMS.map(({ Icon, title, body }) => <View key={title} style={styles.item}><View style={styles.icon}><Icon color={colors.forest} size={20} /></View><View style={{ flex: 1 }}><Text style={styles.itemTitle}>{title}</Text><Text style={styles.body}>{body}</Text></View></View>)}
    </ScrollView>
  </SafeAreaView>;
}
const styles = StyleSheet.create({ safe: { backgroundColor: colors.background, flex: 1 }, header: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 20, paddingVertical: 10 }, title: { color: colors.ink, fontSize: 18, fontWeight: '800' }, content: { gap: 18, padding: 20 },
  banner: { backgroundColor: colors.forest, borderRadius: 14, padding: 14 }, bannerText: { color: colors.lime, fontSize: 13, fontWeight: '800', letterSpacing: 1 },
  item: { flexDirection: 'row', gap: 14 }, icon: { alignItems: 'center', backgroundColor: '#E3EBDD', borderRadius: 18, height: 40, justifyContent: 'center', width: 40 }, itemTitle: { color: colors.ink, fontSize: 15, fontWeight: '800' }, body: { color: colors.muted, fontSize: 14, lineHeight: 20, marginTop: 2 } });
