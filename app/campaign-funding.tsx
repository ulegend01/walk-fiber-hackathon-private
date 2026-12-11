import { router, useLocalSearchParams } from 'expo-router';
import { ArrowLeft, CheckCircle2, QrCode, Wallet as WalletIcon } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { Alert, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { API_URL, apiRequest } from '../src/api/client';
import { InvoiceReceive, ckb } from '../src/components/invoice';
import { KeyboardAwareScrollView } from '../src/components/keyboard';
import { ActionButton } from '../src/components/ui';
import { emitDataChanged, useRefreshOn } from '../src/data/refresh';
import { colors } from '../src/theme';
import { campaignShareData, ckbText, earnLine, goalLine, niceDay, type Lifecycle, type RewardPool, type RewardSummary } from '../src/components/campaign';
import { ShareSheet } from '../src/components/share-card';
import { Share } from 'react-native';

type Funding = { title: string; amountShannons: string; network: string; status: string; invoice?: string; expiresAt?: string; receivingLiquidity?: string; note?: string; receipt?: { mechanism: string; fiberPaymentHash: string | null } };
type Detail = { cover?: string; sponsor_name?: string; reward_pool?: RewardPool; id: string; title: string; starts_on: string; ends_on: string; target_steps: number; reward_per_user?: string; max_reward_per_person?: string; lifecycle?: Lifecycle; reward_summary?: RewardSummary; allocation?: { places?: { total: number; taken: number; available: number } } };
type Wallet = { enabled: boolean; availableShannons?: string };

export default function CampaignFunding() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [detail, setDetail] = useState<Detail | null>(null); const [funding, setFunding] = useState<Funding | null>(null); const [wallet, setWallet] = useState<Wallet | null>(null); const [error, setError] = useState(''); const [busy, setBusy] = useState(false); const [mode, setMode] = useState<'choose' | 'external'>('choose');
  const load = useCallback(async () => {
    try {
      const [next, walletState] = await Promise.all([apiRequest<Funding>(`/v1/wallet/campaigns/${id}/funding`), apiRequest<Wallet>('/v1/wallet').catch(() => ({ enabled: false }) as Wallet)]);
      setFunding(next); setWallet(walletState); setError('');
      if (next.status === 'funded') { try { setDetail((await apiRequest<{ challenge: Detail }>(`/v1/challenges/${id}`)).challenge); } catch { /* the confirmation still shows */ } }
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'Could not load funding.'); }
  }, [id]);
  // Refresh on focus and foreground; poll every few seconds only while an external payment is awaited.
  useRefreshOn(load, { topics: ['wallet', 'challenges'], poll: mode === 'external' && funding?.status === 'awaiting-payment', pollMs: 5000 });
  async function payFromWallet() {
    setBusy(true); setError('');
    try { await apiRequest(`/v1/wallet/fund/${id}`, { method: 'POST', body: JSON.stringify({ confirm: true }) }); emitDataChanged('wallet', 'challenges'); await load(); }
    catch (caught) { setError(caught instanceof Error ? caught.message : 'Funding failed, nothing was taken.'); }
    finally { setBusy(false); }
  }
  function confirmWalletFunding() {
    Alert.alert('Fund this campaign from your wallet?', `${ckb(funding?.amountShannons ?? '0')} moves from your Walk Wallet into this campaign's reserve. This is an internal ledger entry, not a Fiber payment. Unused funds return to your wallet after the campaign ends.`,
      [{ text: 'Cancel', style: 'cancel' }, { text: 'Fund campaign', onPress: () => { void payFromWallet(); } }]);
  }
  function confirmCancel() {
    Alert.alert('Cancel this unfunded campaign?', 'Nothing has been paid, so nothing is lost. The campaign is cancelled and its testnet allowance becomes available again. Do not pay its invoice afterwards: a payment made after cancelling would not be matched to any campaign.',
      [{ text: 'Keep it', style: 'cancel' }, { text: 'Cancel campaign', style: 'destructive', onPress: () => { void (async () => { setBusy(true); try { await apiRequest(`/v1/challenges/${id}/cancel-unfunded`, { method: 'POST', body: '{}' }); emitDataChanged('challenges'); router.replace('/(tabs)/challenges'); } catch (caught) { setError(caught instanceof Error ? caught.message : 'Could not cancel. If the invoice was paid, verify the funding instead.'); } finally { setBusy(false); } })(); } }]);
  }
  const enough = Boolean(wallet?.enabled && BigInt(wallet.availableShannons ?? '0') >= BigInt(funding?.amountShannons ?? '1'));
  const funded = funding?.status === 'funded';
  return <SafeAreaView style={styles.safe} edges={['top', 'bottom']}><KeyboardAwareScrollView contentContainerStyle={styles.content}>
    <View style={styles.header}><Pressable accessibilityLabel="Back" onPress={() => router.back()} style={styles.back}><ArrowLeft color={colors.forest} size={22} /></Pressable><Text style={styles.heading}>Fund campaign</Text><View style={styles.back} /></View>
    {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
    {funding ? <>
      <View style={styles.summary}>
        <View style={styles.summaryTop}><Text style={styles.summaryTitle} numberOfLines={2}>{funding.title}</Text><View style={styles.pill}><Text style={styles.pillText}>TESTNET</Text></View></View>
        <Text style={styles.amount}>{ckb(funding.amountShannons).replace(' CKB', '')}<Text style={styles.unit}> CKB</Text></Text>
        <Text style={styles.summaryNote}>{funded ? 'Funding confirmed.' : funding.status === 'expired' ? 'The funding invoice expired.' : 'The campaign activates only after this exact amount is confirmed.'}</Text>
      </View>
      {funded ? <FundedNext id={String(id)} funding={funding} detail={detail} /> 
        : funding.status === 'expired' ? <Text style={styles.error}>The funding invoice expired. Create a new campaign to get a fresh invoice.</Text>
        : mode === 'choose' ? <>
          <View style={styles.card}><View style={styles.row}><View style={styles.icon}><WalletIcon color={colors.forest} size={18} /></View><View style={{ flex: 1 }}><Text style={styles.label}>Pay from Walk Wallet</Text><Text style={styles.body}>{wallet?.enabled ? `Available ${ckb(wallet.availableShannons)}. Internal ledger entry, not a Fiber payment.` : 'The wallet is limited to authorised demonstration accounts.'}</Text></View></View>
            <ActionButton label={enough ? 'Pay from wallet' : wallet?.enabled ? 'Not enough in wallet' : 'Wallet unavailable'} busy={busy} disabled={!enough} onPress={confirmWalletFunding} /></View>
          <View style={styles.card}><View style={styles.row}><View style={styles.icon}><QrCode color={colors.forest} size={18} /></View><View style={{ flex: 1 }}><Text style={styles.label}>Pay from an external wallet</Text><Text style={styles.body}>A genuine Fiber payment to a unique invoice for this campaign. Scan the QR code or copy the invoice.</Text></View></View><ActionButton label="Show invoice" tone="light" onPress={() => setMode('external')} /></View>
        </> : <>
          <InvoiceReceive invoice={funding.invoice ?? ''} amountShannons={funding.amountShannons} expiresAt={funding.expiresAt} status={funding.status} network={funding.network} />
          {funding.invoice ? <ActionButton label="Get testnet CKB (Walk faucet)" tone="light" onPress={() => { void (async () => { let ticket = ''; try { ticket = (await apiRequest<{ ticket: string }>(`/v1/wallet/campaigns/${id}/faucet-link`, { method: 'POST', body: '{}' })).ticket; } catch { /* pasted invoices still work */ } void Linking.openURL(`${API_URL}/faucet#invoice=${encodeURIComponent(funding.invoice ?? '')}${ticket ? `&ticket=${encodeURIComponent(ticket)}` : ''}&back=${encodeURIComponent(`campaign-funding:${id}`)}`); })(); }} /> : null}
          <Text style={styles.summaryNote}>This is the original invoice for this campaign; reopening never creates a new one. The faucet opens in your browser and you still press its Request button. Testnet CKB has no real-world value.</Text>
          <Text style={styles.note}>Receiving liquidity on Walk’s node: {funding.receivingLiquidity}. {funding.note}</Text>
          <Pressable accessibilityRole="button" onPress={() => setMode('choose')}><Text style={styles.link}>Back to funding options</Text></Pressable>
        </>}
      {!funded && funding.status !== 'expired' ? <Pressable accessibilityRole="button" disabled={busy} onPress={confirmCancel} style={{ minHeight: 48, justifyContent: 'center' }}><Text style={styles.cancelLink}>Cancel this campaign and free its allowance</Text></Pressable> : null}
    </> : error ? null : <Text style={styles.body}>Loading…</Text>}
  </KeyboardAwareScrollView></SafeAreaView>;
}
const styles = StyleSheet.create({
  safe: { backgroundColor: colors.background, flex: 1 }, content: { gap: 14, padding: 20, paddingBottom: 60 },
  header: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }, back: { paddingVertical: 8, width: 40 }, heading: { color: colors.ink, fontSize: 18, fontWeight: '800' },
  summary: { backgroundColor: '#17402F', borderRadius: 24, gap: 6, padding: 20 }, summaryTop: { alignItems: 'flex-start', flexDirection: 'row', gap: 10, justifyContent: 'space-between' },
  summaryTitle: { color: '#E8F0E4', flex: 1, fontSize: 15, fontWeight: '700' }, pill: { borderColor: '#D8F36A', borderRadius: 999, borderWidth: 1.5, paddingHorizontal: 10, paddingVertical: 3 }, pillText: { color: '#D8F36A', fontSize: 11, fontWeight: '800', letterSpacing: 0.6 },
  amount: { color: '#D8F36A', fontSize: 44, fontWeight: '800' }, unit: { color: '#E8F0E4', fontSize: 18, fontWeight: '700' }, summaryNote: { color: '#C9D8C6', fontSize: 13, lineHeight: 18 },
  card: { backgroundColor: '#FFFFFF', borderColor: colors.border, borderRadius: 20, borderWidth: 1, gap: 12, padding: 16 }, row: { alignItems: 'center', flexDirection: 'row', gap: 12 },
  icon: { alignItems: 'center', backgroundColor: '#E6EFDD', borderRadius: 14, height: 40, justifyContent: 'center', width: 40 },
  label: { color: colors.ink, fontSize: 16, fontWeight: '800' }, body: { color: colors.muted, fontSize: 14, lineHeight: 20 }, note: { color: colors.muted, fontSize: 13, lineHeight: 18 },
  cancelLink: { color: '#8A2A1B', fontSize: 14, fontWeight: '800', textDecorationLine: 'underline' }, mono: { color: colors.ink, fontFamily: 'monospace', fontSize: 12 }, error: { color: '#A33A2C', fontSize: 14, lineHeight: 20 }, link: { color: colors.forest, fontWeight: '700', textDecorationLine: 'underline' },
});

/** What the organizer sees once funding is confirmed: a short confirmation, the key facts, and the next step (bring people in). */
function FundedNext({ id, funding, detail }: { id: string; funding: Funding; detail: Detail | null }) {
  const [receipt, setReceipt] = useState(false); const [shareOpen, setShareOpen] = useState(false);
  const life = detail?.lifecycle;
  const places = detail?.allocation?.places;
  const when = detail ? `${niceDay(detail.starts_on)} to ${niceDay(detail.ends_on)}` : '';
  const statusLine = !life ? 'Funded' : life.state === 'upcoming' ? `Funded · starts ${niceDay(detail!.starts_on)}. People can join from that day.` : `Funded · ${life.label}`;
  const link = `${API_URL}/c/${id}`;
  return <View style={styles.card}>
    <View style={styles.row}><CheckCircle2 color={colors.forest} size={22} /><Text style={styles.label}>{funding.title} is funded</Text></View>
    <Text style={styles.body}>{ckbText(funding.amountShannons)} confirmed. {statusLine}</Text>
    {detail ? <View style={{ gap: 4 }}>
      {detail.reward_pool?.known && detail.reward_pool.poolShannons ? <Text style={styles.body}>Reward pool for participants: {ckbText(detail.reward_pool.poolShannons)} ({detail.reward_pool.places} places × up to {ckbText(detail.reward_pool.maxPerPerson)}).{detail.reward_pool.unallocatedShannons && detail.reward_pool.unallocatedShannons !== '0' ? ` ${ckbText(detail.reward_pool.unallocatedShannons)} of your funding is unallocated and stays yours.` : ''}</Text> : null}
      <Text style={styles.body}>Reward: {goalLine(detail.reward_summary, detail.target_steps)}. {earnLine(detail.reward_summary, detail.reward_per_user)}.</Text>
      {places ? <Text style={styles.body}>{places.available} of {places.total} reward places available.</Text> : null}
      <Text style={styles.body}>Dates: {when}.</Text>
    </View> : null}
    <ActionButton label="View campaign" onPress={() => router.replace({ pathname: '/challenges/[id]', params: { id } })} />
    {detail ? <ActionButton label="Share image" tone="light" onPress={() => setShareOpen(true)} /> : null}
    <ActionButton label="Share link" tone="light" onPress={() => { void Share.share({ message: `Join "${funding.title}" on Walk, a sponsored walking challenge (test network, no real money): ${link}`, title: 'Walk challenge' }); }} />
    <ActionButton label="Open sponsor dashboard" tone="light" onPress={() => router.replace('/sponsor-dashboard')} />
    <Pressable accessibilityRole="button" onPress={() => setReceipt(v => !v)} style={{ minHeight: 44, justifyContent: 'center' }}><Text style={styles.link}>{receipt ? 'Hide payment receipt' : 'View payment receipt'}</Text></Pressable>
    {detail ? <ShareSheet visible={shareOpen} onClose={() => setShareOpen(false)} data={campaignShareData(detail as never, link)} /> : null}
    {receipt ? <View style={{ gap: 6 }}><Text style={styles.body}>{funding.receipt?.mechanism}</Text>{funding.receipt?.fiberPaymentHash ? <Text selectable style={styles.mono}>Fiber payment hash{'\n'}{funding.receipt.fiberPaymentHash}</Text> : null}</View> : null}
  </View>;
}
