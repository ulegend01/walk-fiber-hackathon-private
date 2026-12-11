import { router } from 'expo-router';
import { ArrowLeft } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { apiRequest } from '../src/api/client';
import { KeyboardAwareScrollView } from '../src/components/keyboard';
import { ActionButton, StatePanel, StatusPill } from '../src/components/ui';
import { colors } from '../src/theme';

type Dashboard = {
  network: string; note: string;
  grant: { capShannons: string | null; allocatedShannons: string; availableShannons: string | null } | null;
  challenges: {
    id: string; title: string; status: string; fundingStatus: string; startsOn: string; endsOn: string; targetSteps: number; windowMinutes: number | null;
    rewardPerUser: string; rewardSlots: number; requiredFundingShannons: string; reservedShannons: string; paidShannons: string; remainingShannons: string;
    participants: number; rewardsLeft: number; evidence: Record<string, number>; reviews?: Record<string, number>;
    allocation?: { maxPerParticipantShannons?: string | null; policy: string; modelMilestones: string | null; placesTotal: number | null; placesReserved: number; placesAvailable: number | null; rewardedParticipants: number; claimedShannons: string; reservedShannons: string; releasedShannons: string; refundableShannons: string | null; claimDeadline: string | null; closedAt: string | null; milestoneCompletion: { index: number; title: string; targetSteps: number; claimedBy: number }[] };
    claims: { id: string; status: string; amountShannons: string; participant: string; handle: string; paidAt: string | null; receipt: string | null; failureReason: string | null }[];
  }[];
};
const ckb = (shannons: string) => `${(Number(shannons) / 100_000_000).toLocaleString(undefined, { maximumFractionDigits: 4 })} CKB`;

export default function SponsorDashboard() {
  const [data, setData] = useState<Dashboard | null>(null);
  const [error, setError] = useState('');
  const [expired, setExpired] = useState(false);
  const [reload, setReload] = useState(0); const [closing, setClosing] = useState('');
  async function closeAndRecover(id: string, title: string) {
    Alert.alert('Close this campaign?', `Anything not earned or still claimable returns to your Walk Wallet. People who already earned a reward keep it. This cannot be undone.`, [{ text: 'Not now', style: 'cancel' }, { text: 'Close and return funds', onPress: () => { void (async () => {
      setClosing(id);
      try {
        try { await apiRequest(`/v1/wallet/close-campaign/${id}`, { method: 'POST', body: '{}' }); } catch (caught) { const m = (caught as Error).message; if (!/already closed|Only campaigns with reserved/i.test(m)) throw caught; }
        const back = await apiRequest<{ returnedShannons: string }>(`/v1/wallet/refund/${id}`, { method: 'POST', body: '{}' });
        Alert.alert('Funds returned', `${ckb(back.returnedShannons)} went back to your Walk Wallet from “${title}”.`);
      } catch (caught) { Alert.alert('Not yet', (caught as Error).message); } finally { setClosing(''); setReload(n => n + 1); }
    })(); } }]);
  }
  useEffect(() => { let live = true; apiRequest<Dashboard>('/v1/sponsor/dashboard').then(r => { if (live) setData(r); }).catch((caught: unknown) => { if (live) setExpired((caught as { status?: number }).status === 401); if (live) setError((caught as { status?: number }).status === 403 ? 'The sponsor dashboard is only available to authorised sponsor accounts.' : caught instanceof Error ? caught.message : 'Could not load the dashboard. Try again.'); }); return () => { live = false; }; }, [reload]);
  return <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
    <KeyboardAwareScrollView contentContainerStyle={styles.content}>
      <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => router.back()} style={styles.back}><ArrowLeft color={colors.forest} size={22} /></Pressable>
      <Text style={styles.eyebrow}>SPONSOR · TESTNET</Text>
      <Text style={styles.heading}>Campaigns and funds</Text>
      {error ? <StatePanel title={expired ? 'Signed out' : 'Not available'} body={error} /> : null}
      {error && expired ? <ActionButton label="Sign in again" onPress={() => router.replace('/auth')} tone="dark" /> : null}
      {error && !expired ? <ActionButton label="Try again" onPress={() => router.replace('/sponsor-dashboard')} tone="light" /> : null}
      {!data && !error ? <StatePanel title="Loading" body="Fetching your campaigns…" /> : null}
      {data ? <>
        <View style={styles.hero}>
          <Text style={styles.heroLabel}>TESTNET SPONSOR ALLOWANCE</Text>
          {data.grant && data.grant.availableShannons === null ? <><Text style={styles.heroNumber}>{ckb(data.grant.allocatedShannons)} <Text style={styles.heroSmall}>committed</Text></Text><Text style={styles.heroNote}>No cap is set on your account, so you can create campaigns as long as your wallet funds them. Each campaign must be funded with real testnet CKB before it opens.</Text></> : data.grant ? <><Text style={styles.heroNumber}>{ckb(data.grant.availableShannons ?? '0')} <Text style={styles.heroSmall}>available</Text></Text><Text style={styles.heroNote}>{ckb(data.grant.allocatedShannons)} already committed of a {ckb(data.grant.capShannons ?? '0')} cap set by the host. A new campaign cannot be created beyond it.</Text></> : <Text style={styles.heroNote}>No testnet sponsor allowance has been granted to this account.</Text>}
        </View>
        <ActionButton label="Create a campaign" tone="light" onPress={() => router.push('/sponsor')} />
        {data.challenges.length === 0 ? <StatePanel title="No campaigns yet" body="Create a campaign to set a step target, a reward per finisher and a budget. You will get an invoice to pay from your own Fiber node." /> : null}
        {data.challenges.map(c => <View key={c.id} style={styles.card}>
          <View style={styles.pills}><StatusPill label={c.status.toUpperCase()} tone={c.status === 'active' ? 'success' : 'warning'} /><StatusPill label={c.fundingStatus === 'confirmed' ? 'FUNDED' : c.fundingStatus === 'pending' ? 'AWAITING YOUR PAYMENT' : 'FUNDING FAILED'} tone={c.fundingStatus === 'confirmed' ? 'success' : 'warning'} /></View>
          <Text style={styles.title}>{c.title}</Text>
          <Text style={styles.body}>{c.targetSteps.toLocaleString()} steps{c.windowMinutes ? ` within ${c.windowMinutes} minutes of joining` : ''} · {c.startsOn} to {c.endsOn}</Text>
          <View style={styles.money}>
            <Text style={styles.moneyLine}>Funded budget <Text style={styles.moneyValue}>{ckb(c.requiredFundingShannons)}</Text></Text>
            {c.allocation?.policy === 'reserved-at-join' && c.allocation.maxPerParticipantShannons ? <Text style={styles.moneyLine}>Reserved when places were taken <Text style={styles.moneyValue}>{ckb((BigInt(c.allocation.maxPerParticipantShannons) * BigInt(c.allocation.placesReserved)).toString())}</Text> <Text style={styles.small}>({c.allocation.placesReserved} × {ckb(c.allocation.maxPerParticipantShannons)})</Text></Text> : null}
            <Text style={styles.moneyLine}>{c.allocation?.policy === 'reserved-at-join' ? 'Claimed so far' : 'Paid out'} <Text style={styles.moneyValue}>{ckb(c.paidShannons)}</Text></Text>
            <Text style={styles.moneyLine}>{c.allocation?.policy === 'reserved-at-join' ? 'Still reserved (not yet claimed)' : 'Reserved for claims'} <Text style={styles.moneyValue}>{ckb(c.reservedShannons)}</Text></Text>
            <Text style={styles.moneyLine}>{c.allocation?.policy === 'reserved-at-join' ? 'Unreserved, reclaimable after the end' : 'Remaining'} <Text style={styles.moneyValue}>{ckb(c.remainingShannons)}</Text></Text>
            <Text style={styles.small}>{c.allocation?.modelMilestones ? `Up to ${ckb(c.allocation.maxPerParticipantShannons ?? c.rewardPerUser)} per person (${c.allocation.modelMilestones === 'cumulative' ? 'every milestone reached pays' : 'only the highest milestone reached pays'})` : `${ckb(c.rewardPerUser)} per finisher`}{c.allocation?.policy === 'reserved-at-join' ? '' : ` · ${c.rewardsLeft} of ${c.rewardSlots} rewards unpaid (older first-valid-claim campaign)`}</Text>
          </View>
          {c.allocation?.policy === 'reserved-at-join' ? <View style={styles.money}>
            <Text style={styles.moneyLine}>Guaranteed places <Text style={styles.moneyValue}>{c.allocation.placesReserved} of {c.allocation.placesTotal} taken · {c.allocation.placesAvailable} open</Text></Text>
            <Text style={styles.moneyLine}>People rewarded so far <Text style={styles.moneyValue}>{c.allocation.rewardedParticipants}</Text></Text>
            <Text style={styles.moneyLine}>Claimed by participants <Text style={styles.moneyValue}>{ckb(c.allocation.claimedShannons)}</Text></Text>
            <Text style={styles.moneyLine}>Still reserved for them <Text style={styles.moneyValue}>{ckb(c.allocation.reservedShannons)}</Text></Text>
            <Text style={styles.moneyLine}>Released unused reservations <Text style={styles.moneyValue}>{ckb(c.allocation.releasedShannons)}</Text></Text>
            <Text style={styles.moneyLine}>Unreserved, reclaimable after the end <Text style={styles.moneyValue}>{ckb(c.allocation.refundableShannons ?? '0')}</Text></Text>
            {c.allocation.milestoneCompletion.map(m => <Text key={m.index} style={styles.small}>{m.title} ({m.targetSteps.toLocaleString()} steps): claimed by {m.claimedBy}</Text>)}
            <Text style={styles.small}>{c.allocation.closedAt ? `Closed ${new Date(c.allocation.closedAt).toLocaleDateString()}` : `Claims open until ${c.allocation.claimDeadline ?? c.endsOn}, then you can close the campaign to release unclaimed reservations.`}</Text>
          </View> : null}
          <Text style={styles.small}>{c.participants} joined · evidence: {Object.keys(c.evidence).length ? Object.entries(c.evidence).map(([k, v]) => `${v} ${k}`).join(', ') : 'none submitted'}</Text>
          {c.reviews ? <Text style={styles.small}>Reviews (due {c.reviews.reviewDeadlineHours} hours after submission): {[['pending', 'pending'], ['overdue', 'OVERDUE'], ['requires-clarification', 'need clarification'], ['approved', 'approved'], ['rejected', 'rejected'], ['resolved-through-escalation', 'resolved by escalation']].filter(([k]) => (c.reviews?.[k] ?? 0) > 0).map(([k, label]) => `${c.reviews?.[k]} ${label}`).join(' · ') || 'none yet'}. Approved participants always get at least 72 hours to claim; overdue reviews are escalated to the host&apos;s administrative reviewer.</Text> : null}
          {c.fundingStatus === 'confirmed' && !(c.allocation as { closedAt?: string | null } | undefined)?.closedAt && new Date().toISOString().slice(0, 10) > ((c.allocation as { claimDeadline?: string | null } | undefined)?.claimDeadline ?? c.endsOn) ? <ActionButton label={closing === c.id ? 'Closing…' : 'Close campaign and return unused funds'} tone="light" onPress={() => void closeAndRecover(c.id, c.title)} /> : null}
          {c.evidence.pending ? <ActionButton label={`Review ${c.evidence.pending} pending evidence`} onPress={() => router.push({ pathname: '/challenges/[id]', params: { id: c.id } })} /> : null}
          {c.claims.map(claim => <View key={claim.id} style={styles.claim}>
            <Text style={styles.name}>{claim.participant} <Text style={styles.small}>@{claim.handle}</Text></Text>
            <Text style={styles.small}>{ckb(claim.amountShannons)} · {claim.status}{claim.paidAt ? ` · ${new Date(claim.paidAt).toLocaleString()}` : ''}</Text>
            {claim.receipt ? <Text selectable style={styles.receipt}>Receipt (Fiber payment hash): {claim.receipt}</Text> : null}
            {claim.failureReason ? <Text style={styles.failure}>{claim.failureReason}</Text> : null}
          </View>)}
          {c.fundingStatus !== 'confirmed' ? <ActionButton label="Fund this campaign" onPress={() => router.push({ pathname: '/campaign-funding', params: { id: c.id } })} /> : null}
          {c.fundingStatus === 'confirmed' ? <ActionButton label="Manage campaign" onPress={() => router.push({ pathname: '/campaign-manage', params: { id: c.id } })} /> : null}
          <ActionButton label="Open challenge" tone="light" onPress={() => router.push({ pathname: '/challenges/[id]', params: { id: c.id } })} />
        </View>)}
        <Text style={styles.small}>{data.note}</Text>
      </> : null}
    </KeyboardAwareScrollView>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  safe: { backgroundColor: colors.background, flex: 1 }, content: { gap: 12, padding: 20, paddingBottom: 48 }, back: { height: 44, justifyContent: 'center', width: 44 },
  eyebrow: { color: colors.moss, fontSize: 11, fontWeight: '900', letterSpacing: 1.2 }, heading: { color: colors.ink, fontSize: 28, fontWeight: '900', letterSpacing: -0.6 },
  hero: { backgroundColor: colors.forest, borderRadius: 18, padding: 18 }, heroLabel: { color: colors.lime, fontSize: 11, fontWeight: '900', letterSpacing: 1 }, heroNumber: { color: '#FFFFFF', fontSize: 30, fontWeight: '900', marginTop: 6 }, heroSmall: { color: colors.lime, fontSize: 13 }, heroNote: { color: '#D8E4DB', fontSize: 12, lineHeight: 18, marginTop: 8 },
  card: { backgroundColor: colors.card, borderRadius: 18, gap: 8, padding: 16 }, pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 }, title: { color: colors.ink, fontSize: 18, fontWeight: '900' }, body: { color: colors.muted, fontSize: 13 },
  money: { backgroundColor: colors.sand, borderRadius: 12, gap: 4, padding: 12 }, moneyLine: { color: colors.ink, fontSize: 13 }, moneyValue: { fontWeight: '900' }, small: { color: colors.muted, fontSize: 12, lineHeight: 17 },
  claim: { borderTopColor: colors.border, borderTopWidth: 1, gap: 2, paddingTop: 8 }, name: { color: colors.ink, fontSize: 14, fontWeight: '800' }, receipt: { color: colors.forest, fontSize: 11 }, failure: { color: colors.danger, fontSize: 12 },
});
