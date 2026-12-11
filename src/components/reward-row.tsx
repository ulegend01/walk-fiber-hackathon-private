import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { ckb } from './invoice';
import { colors } from '../theme';
import { Pill, TxIcon } from './walletUi';

export type RewardItem = {
  challengeId: string; title: string; model: 'fixed' | 'cumulative' | 'highest';
  state: 'claimable' | 'awaiting_review' | 'in_progress' | 'processing' | 'paid_wallet' | 'paid_fiber' | 'expired' | 'rejected';
  claimableShannons: string; claimedShannons: string; processingShannons: string; maxShannons: string; message: string; canCreditToWallet: boolean;
  nextAction: { kind: string; label: string; route?: string };
};
const STATE_PILL: Record<RewardItem['state'], { text: string; tone: 'good' | 'warn' | 'neutral' }> = {
  claimable: { text: 'READY TO CLAIM', tone: 'good' }, awaiting_review: { text: 'IN REVIEW', tone: 'warn' }, in_progress: { text: 'IN PROGRESS', tone: 'neutral' }, processing: { text: 'SENDING', tone: 'warn' },
  paid_wallet: { text: 'IN WALLET', tone: 'good' }, paid_fiber: { text: 'PAID OVER FIBER', tone: 'good' }, expired: { text: 'EXPIRED', tone: 'neutral' }, rejected: { text: 'NOT ACCEPTED', tone: 'warn' },
};
const MODEL_TEXT = { fixed: 'Fixed reward', cumulative: 'Milestones, each one paid', highest: 'Milestones, highest one paid' } as const;

/** One reward, one status, one next action. Tapping the row always opens that campaign by its id; Claim collects it (milestones included). */
export function RewardRow({ item, busy, onClaim, mask = (t: string) => t }: { item: RewardItem; busy?: boolean; onClaim: (item: RewardItem) => void; mask?: (text: string) => string }) {
  const pill = STATE_PILL[item.state];
  const amount = item.state === 'claimable' ? item.claimableShannons : item.state === 'processing' ? item.processingShannons : item.claimedShannons !== '0' ? item.claimedShannons : item.maxShannons;
  const sub = item.state === 'claimable' ? `${MODEL_TEXT[item.model]} · ${ckb(item.claimableShannons)} ready to claim` : `${MODEL_TEXT[item.model]} · ${item.message}`;
  return <Pressable accessibilityRole="button" accessibilityLabel={`${item.title}. ${pill.text}. ${sub}`} onPress={() => router.push({ pathname: '/challenges/[id]', params: { id: item.challengeId } })} style={styles.row}>
    <TxIcon kind={item.state === 'claimable' || item.state.startsWith('paid') ? 'reward_credit' : 'withdrawal_reserve'} />
    <View style={{ flex: 1 }}><Text style={styles.title} numberOfLines={1}>{item.title}</Text><Text style={styles.sub} numberOfLines={2}>{sub}</Text></View>
    {item.state === 'claimable'
      ? <Pressable disabled={busy} accessibilityRole="button" accessibilityLabel={`Claim ${ckb(item.claimableShannons)} from ${item.title}`} onPress={() => (item.canCreditToWallet || item.model !== 'fixed' ? onClaim(item) : router.push({ pathname: '/claims', params: { challengeId: item.challengeId } }))} style={styles.claim}><Text style={styles.claimText}>Claim</Text></Pressable>
      : <View style={{ alignItems: 'flex-end', gap: 4 }}><Text style={styles.amount}>{mask(ckb(amount))}</Text><Pill text={pill.text} tone={pill.tone} /></View>}
  </Pressable>;
}

const styles = StyleSheet.create({
  row: { alignItems: 'center', flexDirection: 'row', gap: 12, paddingVertical: 10 },
  title: { color: colors.ink, fontSize: 15, fontWeight: '800' }, sub: { color: colors.muted, fontSize: 12, lineHeight: 17, marginTop: 2 },
  amount: { color: colors.muted, fontSize: 13, fontWeight: '800' },
  claim: { backgroundColor: colors.lime, borderRadius: 999, paddingHorizontal: 18, paddingVertical: 10 }, claimText: { color: colors.forest, fontSize: 14, fontWeight: '900' },
});
