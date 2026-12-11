import { ArrowDownLeft, ArrowUpRight, Clock, Gift, Megaphone, RotateCcw } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { colors } from '../theme';

export type Tx = { id: string; kind: string; title?: string | null; status: string; at: string; deltaShannons: string };

export const KIND_LABEL: Record<string, string> = {
  deposit: 'Deposit', recovered_reward: 'Recovered reward', reward_credit: 'Reward received', campaign_fund: 'Campaign funded', campaign_fund_external: 'Campaign funded', campaign_refund: 'Funds returned',
  withdrawal_reserve: 'Withdrawal reserved', withdrawal_release: 'Withdrawal returned', withdrawal_paid: 'Withdrawal sent', reward_paid_external: 'Reward paid out',
  campaign_topup: 'Campaign topped up', campaign_release: 'Unused campaign funds returned', campaign_cancel_refund: 'Campaign cancelled, funds returned',
};
/** Never show an internal identifier: unknown kinds become plain words. */
export const kindLabel = (kind: string) => KIND_LABEL[kind] ?? (kind.replace(/_/g, ' ').replace(/^./, c => c.toUpperCase()));
export const FILTERS = [
  { id: 'all', label: 'All', kinds: null },
  { id: 'deposits', label: 'Deposits', kinds: ['deposit', 'recovered_reward'] },
  { id: 'withdrawals', label: 'Withdrawals', kinds: ['withdrawal_reserve', 'withdrawal_release', 'withdrawal_paid'] },
  { id: 'rewards', label: 'Rewards', kinds: ['reward_credit', 'recovered_reward', 'reward_paid_external'] },
  { id: 'funding', label: 'Campaigns', kinds: ['campaign_fund', 'campaign_fund_external', 'campaign_refund', 'campaign_topup', 'campaign_release', 'campaign_cancel_refund'] },
] as const;

export function TxIcon({ kind, size = 40 }: { kind: string; size?: number }) {
  const inbound = ['deposit', 'withdrawal_release', 'campaign_refund'].includes(kind);
  const props = { size: size * 0.45, color: colors.forest, strokeWidth: 2.2 };
  const icon: ReactNode = kind === 'recovered_reward' ? <RotateCcw {...props} /> : kind.startsWith('reward') ? <Gift {...props} /> : kind.startsWith('campaign') ? <Megaphone {...props} /> : kind === 'withdrawal_reserve' ? <Clock {...props} /> : inbound ? <ArrowDownLeft {...props} /> : <ArrowUpRight {...props} />;
  return <View style={[styles.icon, { width: size, height: size, borderRadius: size / 2, backgroundColor: kind === 'recovered_reward' || kind.startsWith('reward') ? colors.lime : '#E3EBDD' }]}>{icon}</View>;
}

/** Groups newest-first transactions under Today / Yesterday / date headings. */
export function groupByDay(items: readonly Tx[]) {
  const groups: { label: string; items: Tx[] }[] = [];
  const today = new Date(); const key = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
  const yesterday = new Date(today.getTime() - 86_400_000);
  for (const item of items) {
    const d = new Date(item.at); const label = key(d) === key(today) ? 'Today' : key(d) === key(yesterday) ? 'Yesterday' : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
    const last = groups[groups.length - 1];
    if (last?.label === label) last.items.push(item); else groups.push({ label, items: [item] });
  }
  return groups;
}

export function Pill({ text, tone = 'neutral' }: { text: string; tone?: 'neutral' | 'good' | 'warn' | 'testnet' }) {
  const palette = { neutral: ['#E8ECE4', colors.muted], good: ['#E1F3C2', colors.moss], warn: ['#FFF0CC', '#8A5D12'], testnet: ['transparent', colors.lime] }[tone];
  return <View style={[styles.pill, { backgroundColor: palette[0], borderColor: tone === 'testnet' ? colors.lime : 'transparent', borderWidth: tone === 'testnet' ? 1 : 0 }]}><Text style={[styles.pillText, { color: palette[1] }]}>{text}</Text></View>;
}

const styles = StyleSheet.create({
  icon: { alignItems: 'center', justifyContent: 'center' },
  pill: { alignSelf: 'flex-start', borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3 }, pillText: { fontSize: 11, fontWeight: '800', letterSpacing: 0.3 },
});
