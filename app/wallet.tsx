import { router } from 'expo-router';
import { emitDataChanged, useRefreshOn } from '../src/data/refresh';
import { ArrowDownLeft, ArrowLeft, ArrowUpRight, ChevronRight, Clock, Eye, EyeOff, Gift, Info, Megaphone } from 'lucide-react-native';
import { useCallback, useMemo, useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { apiRequest, getSharedUser } from '../src/api/client';
import { ckb } from '../src/components/invoice';
import { FILTERS, Pill, TxIcon, groupByDay, kindLabel } from '../src/components/walletUi';
import type { Tx } from '../src/components/walletUi';
import { colors } from '../src/theme';

type RewardItem = { challengeId: string; title: string; model: 'fixed' | 'cumulative' | 'highest'; state: 'claimable' | 'awaiting_review' | 'in_progress' | 'processing' | 'paid_wallet' | 'paid_fiber' | 'expired' | 'rejected'; claimableShannons: string; claimedShannons: string; processingShannons: string; maxShannons: string; message: string; canCreditToWallet: boolean; nextAction: { kind: string; label: string; route?: string } };
const STATE_PILL: Record<RewardItem['state'], { text: string; tone: 'good' | 'warn' | 'neutral' | 'bad' }> = { claimable: { text: 'READY TO CLAIM', tone: 'good' }, awaiting_review: { text: 'IN REVIEW', tone: 'warn' }, in_progress: { text: 'IN PROGRESS', tone: 'neutral' }, processing: { text: 'SENDING', tone: 'warn' }, paid_wallet: { text: 'IN WALLET', tone: 'good' }, paid_fiber: { text: 'PAID OVER FIBER', tone: 'good' }, expired: { text: 'EXPIRED', tone: 'neutral' }, rejected: { text: 'NOT ACCEPTED', tone: 'bad' } };
const MODEL_TEXT = { fixed: 'Fixed reward', cumulative: 'Milestones, all paid', highest: 'Milestones, highest paid' } as const;
type Dashboard = {
  enabled: boolean; note?: string;
  availableShannons?: string; reservedCampaignShannons?: string; lifetimeRewardsReceivedShannons?: string;
  pendingDeposits?: { id: string; amountShannons: string; returnOfOriginalReward: boolean; expiresAt?: string }[];
  pendingWithdrawals?: { id: string; amountShannons: string; status: string; payment?: { label: string; detail: string } }[];
  awaitingFunding?: { challengeId: string; title: string; amountShannons: string }[];
  rewardsToClaim?: { challengeId: string; title: string; model?: string; amountShannons: string; canCreditToWallet: boolean }[];
  rewards?: RewardItem[]; rewardsToWalletShannons?: string; rewardsViaFiberShannons?: string; claimableRewardsShannons?: string;
  rewardsUnderReview?: { challengeId: string; title: string; amountShannons: string }[];
  rewardsReceived?: { kind: string; recovered?: boolean; amountShannons: string; title: string; at: string }[];
  history?: (Tx & { ref: string })[];
};

const number = (shannons = '0') => ckb(shannons).replace(' CKB', '');

export default function Wallet() {
  const [data, setData] = useState<Dashboard | null>(null); const [error, setError] = useState(''); const [hidden, setHidden] = useState(false); const [filter, setFilter] = useState<(typeof FILTERS)[number]['id']>('all'); const [busy, setBusy] = useState(false);
  const [isSponsor, setIsSponsor] = useState(false); const [notice, setNotice] = useState('');
  const load = useCallback(async () => { void getSharedUser().then(user => setIsSponsor(user?.role === 'sponsor')).catch(() => setIsSponsor(false)); try { setData(await apiRequest<Dashboard>('/v1/wallet')); setError(''); } catch (caught) { setData(null); setError(caught instanceof Error ? caught.message : 'Could not load the wallet.'); } }, []);
  useRefreshOn(load, { topics: ['wallet', 'claims'], poll: Boolean(data?.pendingDeposits?.length || data?.pendingWithdrawals?.length) });
  const mask = (text: string) => (hidden ? '••••' : text);
  const groups = useMemo(() => {
    const kinds = FILTERS.find(f => f.id === filter)?.kinds; const items = (data?.history ?? []).filter(t => !kinds || (kinds as readonly string[]).includes(t.kind));
    return groupByDay(items);
  }, [data, filter]);
  function dismissDeposit(id: string) {
    Alert.alert('Remove this deposit request?', 'It has not been paid, so no funds are involved. If someone still pays this invoice before it expires, the funds are credited and appear in your history.',
      [{ text: 'Keep', style: 'cancel' }, { text: 'Remove', style: 'destructive', onPress: () => { void apiRequest(`/v1/wallet/deposits/${id}/dismiss`, { method: 'POST', body: '{}' }).then(() => load()).catch(caught => setError(caught instanceof Error ? caught.message : 'Could not remove the request.')); } }]);
  }
  async function claim(challengeId: string) {
    setBusy(true); setError(''); setNotice('');
    try {
      const result = await apiRequest<{ amountShannons: string; milestonesClaimed?: number }>(`/v1/wallet/claim/${challengeId}`, { method: 'POST', body: '{}' });
      setNotice(`${ckb(result.amountShannons)} was added to your Walk Wallet${result.milestonesClaimed ? ` for ${result.milestonesClaimed} milestone${result.milestonesClaimed === 1 ? '' : 's'}` : ''}. This is an internal wallet credit, not a Fiber payment.`);
      emitDataChanged('claims', 'challenges', 'wallet'); await load();
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'Could not claim this reward. Nothing was charged.'); await load(); } finally { setBusy(false); }
  }

  const action = (label: string, Icon: typeof ArrowUpRight, onPress: () => void) => <Pressable accessibilityRole="button" accessibilityLabel={label} key={label} onPress={onPress} style={styles.action}><View style={styles.actionIcon}><Icon color={colors.forest} size={22} strokeWidth={2.2} /></View><Text style={styles.actionLabel}>{label}</Text></Pressable>;
  const pending = (data?.pendingDeposits?.length ?? 0) + (data?.pendingWithdrawals?.length ?? 0) + (data?.awaitingFunding?.length ?? 0);
  const rewardsCount = (data?.rewardsToClaim?.length ?? 0) + (data?.rewardsUnderReview?.length ?? 0);

  return <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
    <View style={styles.header}>
      <Pressable accessibilityLabel="Back" hitSlop={10} onPress={() => router.back()}><ArrowLeft color={colors.forest} size={22} /></Pressable>
      <Text style={styles.headerTitle}>Wallet</Text>
      <Pressable accessibilityLabel="About this wallet" hitSlop={10} onPress={() => router.push('/wallet-info')}><Info color={colors.forest} size={21} /></Pressable>
    </View>
    <ScrollView contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={false} onRefresh={() => void load()} />}>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {notice ? <Text style={styles.notice}>{notice}</Text> : null}
      {!data ? (error ? null : <Text style={styles.muted}>Loading…</Text>) : !data.enabled ? <View style={styles.empty}><Text style={styles.emptyTitle}>Wallet not available</Text><Text style={styles.muted}>{data.note}</Text></View> : <>
        <View style={styles.card}>
          <View style={styles.cardTop}><Text style={styles.cardLabel}>Available balance</Text><Pill text="TESTNET" tone="testnet" /></View>
          <View style={styles.balanceRow}>
            <Text style={styles.balance} numberOfLines={1} adjustsFontSizeToFit>{mask(number(data.availableShannons))}<Text style={styles.symbol}> CKB</Text></Text>
            <Pressable accessibilityLabel={hidden ? 'Show balance' : 'Hide balance'} hitSlop={10} onPress={() => setHidden(h => !h)}>{hidden ? <EyeOff color="#D5E2D0" size={20} /> : <Eye color="#D5E2D0" size={20} />}</Pressable>
          </View>
          <View style={styles.statsRow}>
            <View style={styles.stat}><Text style={styles.statValue}>{mask(number(data.reservedCampaignShannons))}</Text><Text style={styles.statLabel}>In campaigns</Text></View>
            <View style={styles.statDivider} />
            <View style={styles.stat}><Text style={styles.statValue}>{mask(number(data.lifetimeRewardsReceivedShannons))}</Text><Text style={styles.statLabel}>Rewards earned</Text></View>
          </View>
        </View>

        <View style={styles.actions}>
          {action('Deposit', ArrowDownLeft, () => router.push('/wallet-deposit'))}
          {action('Withdraw', ArrowUpRight, () => router.push('/wallet-withdraw'))}
          {isSponsor ? action('Sponsor', Megaphone, () => router.push('/sponsor')) : null}
          {action('Rewards', Gift, () => router.push('/claims'))}
        </View>

        {pending ? <View style={styles.section}>
          <Text style={styles.sectionTitle}>Pending</Text>
          {data.pendingWithdrawals?.map(w => <Pressable key={w.id} style={styles.row} onPress={() => router.push('/wallet-withdraw')}><View style={styles.pendIcon}><Clock color="#8A5D12" size={18} /></View><View style={{ flex: 1 }}><Text style={styles.rowTitle}>{w.payment?.label ?? (w.status === 'uncertain' ? 'Confirming payment' : 'Sending payment')}</Text><Text style={styles.rowSub}>{w.payment?.detail ?? 'Held until Fiber confirms the result'}</Text></View><Text style={styles.rowAmount}>{mask(ckb(w.amountShannons))}</Text></Pressable>)}
          {data.pendingDeposits?.map(d => <Pressable key={d.id} style={styles.row} onPress={() => router.push({ pathname: '/wallet-deposit', params: { id: d.id } })} accessibilityRole="button" accessibilityLabel={`Open deposit request for ${ckb(d.amountShannons)}`}><View style={styles.pendIcon}><Clock color="#8A5D12" size={18} /></View><View style={{ flex: 1 }}><Text style={styles.rowTitle}>{d.returnOfOriginalReward ? 'Original reward return' : 'Deposit request'}</Text><Text style={styles.rowSub}>Waiting for payment. Tap to open the invoice.</Text></View><View style={{ alignItems: 'flex-end' }}><Text style={[styles.rowAmount, { color: colors.muted }]}>{ckb(d.amountShannons)}</Text>{d.returnOfOriginalReward ? null : <Pressable accessibilityRole="button" accessibilityLabel="Remove deposit request" hitSlop={10} onPress={() => dismissDeposit(d.id)}><Text style={styles.dismiss}>Remove</Text></Pressable>}</View></Pressable>)}
          {data.awaitingFunding?.map(c => <Pressable key={c.challengeId} style={styles.row} onPress={() => router.push({ pathname: '/campaign-funding', params: { id: c.challengeId } })}><View style={styles.pendIcon}><Megaphone color="#8A5D12" size={18} /></View><View style={{ flex: 1 }}><Text style={styles.rowTitle} numberOfLines={1}>{c.title}</Text><Text style={styles.rowSub}>Campaign awaiting funding</Text></View><Text style={[styles.rowAmount, { color: colors.muted }]}>{ckb(c.amountShannons)}</Text></Pressable>)}
        </View> : null}

        {data.rewards ? <View style={styles.section}>
          <Text style={styles.sectionTitle}>Rewards</Text>
          <Text style={styles.rowSub}>{data.claimableRewardsShannons && data.claimableRewardsShannons !== '0' ? `${ckb(data.claimableRewardsShannons)} ready to claim. ` : ''}Added to your wallet so far: {ckb(data.rewardsToWalletShannons ?? '0')} · paid over Fiber to your own wallet: {ckb(data.rewardsViaFiberShannons ?? '0')}</Text>
          {data.rewards.length === 0 ? <Text style={styles.muted}>Join a sponsored challenge to start earning test rewards. They appear here with what to do next.</Text> : null}
          {data.rewards.map(r => { const pill = STATE_PILL[r.state]; const amount = r.state === 'claimable' ? r.claimableShannons : r.state === 'processing' ? r.processingShannons : r.claimedShannons !== '0' ? r.claimedShannons : r.maxShannons; const sub = r.state === 'claimable' ? `${MODEL_TEXT[r.model]} · ${ckb(r.claimableShannons)} ready to claim` : `${MODEL_TEXT[r.model]} · ${r.message}`;
            return <Pressable key={r.challengeId} accessibilityRole="button" accessibilityLabel={`${r.title}. ${pill.text}. ${sub}`} onPress={() => router.push({ pathname: '/challenges/[id]', params: { id: r.challengeId } })} style={styles.row}><TxIcon kind={r.state === 'claimable' || r.state.startsWith('paid') ? 'reward_credit' : 'withdrawal_reserve'} /><View style={{ flex: 1 }}><Text style={styles.rowTitle} numberOfLines={1}>{r.title}</Text><Text style={styles.rowSub} numberOfLines={2}>{sub}</Text></View>
              {r.state === 'claimable' ? (r.canCreditToWallet ? <Pressable disabled={busy} accessibilityRole="button" accessibilityLabel={`Claim ${ckb(r.claimableShannons)} from ${r.title}`} onPress={() => void claim(r.challengeId)} style={styles.claim}><Text style={styles.claimText}>Claim</Text></Pressable> : <Pressable onPress={() => router.push({ pathname: '/claims', params: { challengeId: r.challengeId } })} style={styles.claimLight}><Text style={styles.claimLightText}>Claim</Text></Pressable>) : <View style={{ alignItems: 'flex-end' }}><Text style={[styles.rowAmount, { color: colors.muted }]}>{mask(ckb(amount))}</Text><Pill text={pill.text} tone={pill.tone === 'bad' ? 'warn' : pill.tone === 'good' ? 'good' : pill.tone === 'warn' ? 'warn' : 'neutral'} /></View>}</Pressable>; })}
        </View> : rewardsCount ? <View style={styles.section}>
          <Text style={styles.sectionTitle}>Rewards</Text>
          {data.rewardsToClaim?.map(r => <View key={r.challengeId} style={styles.row}><TxIcon kind="reward_credit" /><View style={{ flex: 1 }}><Text style={styles.rowTitle} numberOfLines={1}>{r.title}</Text><Text style={styles.rowSub}>Available to claim · {ckb(r.amountShannons)}</Text></View><Pressable disabled={busy} onPress={() => void claim(r.challengeId)} style={styles.claim}><Text style={styles.claimText}>Claim</Text></Pressable></View>)}
        </View> : null}

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Transactions</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters}>
            {FILTERS.map(f => <Pressable key={f.id} onPress={() => setFilter(f.id)} style={[styles.chip, filter === f.id && styles.chipOn]}><Text style={[styles.chipText, filter === f.id && styles.chipTextOn]}>{f.label}</Text></Pressable>)}
          </ScrollView>
          {groups.length ? groups.map(group => <View key={group.label}><Text style={styles.dateHead}>{group.label}</Text>
            {group.items.map(t => { const delta = BigInt(t.deltaShannons); return <Pressable key={t.id} style={styles.row} onPress={() => router.push({ pathname: '/wallet-transaction', params: { id: t.id } })}>
              <TxIcon kind={t.kind} /><View style={{ flex: 1 }}><Text style={styles.rowTitle}>{kindLabel(t.kind)}</Text><Text style={styles.rowSub} numberOfLines={1}>{t.title ? `${t.title} · ` : ''}{new Date(t.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</Text></View>
              <View style={{ alignItems: 'flex-end' }}><Text style={[styles.rowAmount, { color: delta < 0n ? '#9B2C2C' : colors.moss }]}>{mask(`${delta > 0n ? '+' : ''}${ckb(delta)}`)}</Text><Text style={styles.rowSub}>{t.status === 'pending' ? 'In progress' : t.status === 'returned' ? 'Returned' : 'Completed'}</Text></View><ChevronRight color={colors.muted} size={16} /></Pressable>; })}</View>)
            : <View style={styles.empty}><Text style={styles.emptyTitle}>{filter === 'all' ? 'No transactions yet' : 'Nothing here yet'}</Text><Text style={styles.muted}>{filter === 'all' ? 'Deposits, rewards and withdrawals will appear here.' : 'Try another filter.'}</Text></View>}
        </View>
        <Pressable onPress={() => router.push('/wallet-info')} style={styles.footer}><Text style={styles.footerText}>Custodial testnet wallet · no real-world value</Text><Text style={styles.footerLink}>Learn more</Text></Pressable>
      </>}
    </ScrollView>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  safe: { backgroundColor: colors.background, flex: 1 }, header: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 20, paddingVertical: 10 }, headerTitle: { color: colors.ink, fontSize: 18, fontWeight: '800' },
  content: { gap: 18, paddingBottom: 40, paddingHorizontal: 20 }, notice: { backgroundColor: '#E6F2DA', borderRadius: 12, color: colors.forest, fontSize: 13, fontWeight: '700', lineHeight: 19, padding: 12 }, error: { color: '#9B2C2C', fontSize: 14 }, muted: { color: colors.muted, fontSize: 14, lineHeight: 20 },
  card: { backgroundColor: colors.forest, borderRadius: 22, padding: 20 }, cardTop: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }, cardLabel: { color: '#D5E2D0', fontSize: 13, fontWeight: '700' },
  balanceRow: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 }, balance: { color: colors.lime, flex: 1, fontSize: 42, fontWeight: '800' }, symbol: { color: '#D5E2D0', fontSize: 18, fontWeight: '700' },
  statsRow: { alignItems: 'center', borderTopColor: 'rgba(255,255,255,0.14)', borderTopWidth: 1, flexDirection: 'row', marginTop: 16, paddingTop: 14 }, stat: { flex: 1 }, statDivider: { backgroundColor: 'rgba(255,255,255,0.14)', height: 28, marginHorizontal: 14, width: 1 },
  statValue: { color: '#fff', fontSize: 15, fontWeight: '800' }, statLabel: { color: '#B9CDB5', fontSize: 11, marginTop: 2 },
  actions: { flexDirection: 'row', justifyContent: 'space-between' }, action: { alignItems: 'center', flex: 1, gap: 6 }, actionIcon: { alignItems: 'center', backgroundColor: '#E3EBDD', borderRadius: 18, height: 52, justifyContent: 'center', width: 52 }, actionLabel: { color: colors.ink, fontSize: 12, fontWeight: '700' },
  section: { gap: 2 }, sectionTitle: { color: colors.ink, fontSize: 17, fontWeight: '800', marginBottom: 6 }, dateHead: { color: colors.muted, fontSize: 12, fontWeight: '800', letterSpacing: 0.4, marginTop: 10, textTransform: 'uppercase' },
  dismiss: { color: colors.muted, fontSize: 12, fontWeight: '700', paddingTop: 4, textDecorationLine: 'underline' },
  row: { alignItems: 'center', flexDirection: 'row', gap: 12, paddingVertical: 11 }, rowTitle: { color: colors.ink, fontSize: 15, fontWeight: '700' }, rowSub: { color: colors.muted, fontSize: 12, marginTop: 1 }, rowAmount: { color: colors.ink, fontSize: 15, fontWeight: '800' },
  pendIcon: { alignItems: 'center', backgroundColor: '#FFF0CC', borderRadius: 20, height: 40, justifyContent: 'center', width: 40 },
  claim: { backgroundColor: colors.forest, borderRadius: 999, paddingHorizontal: 16, paddingVertical: 8 }, claimText: { color: '#fff', fontSize: 13, fontWeight: '800' }, claimLight: { borderColor: '#CBD3C6', borderRadius: 999, borderWidth: 1, paddingHorizontal: 16, paddingVertical: 8 }, claimLightText: { color: colors.forest, fontSize: 13, fontWeight: '800' },
  filters: { gap: 8, paddingBottom: 4 }, chip: { backgroundColor: '#E8ECE4', borderRadius: 999, paddingHorizontal: 14, paddingVertical: 7 }, chipOn: { backgroundColor: colors.forest }, chipText: { color: colors.muted, fontSize: 13, fontWeight: '700' }, chipTextOn: { color: '#fff' },
  empty: { alignItems: 'center', gap: 4, paddingVertical: 28 }, emptyTitle: { color: colors.ink, fontSize: 15, fontWeight: '800' },
  footer: { alignItems: 'center', gap: 2, paddingVertical: 8 }, footerText: { color: colors.muted, fontSize: 12 }, footerLink: { color: colors.forest, fontSize: 12, fontWeight: '800' },
});
