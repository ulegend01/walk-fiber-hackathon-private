import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Clipboard from 'expo-clipboard';
import { router, useLocalSearchParams } from 'expo-router';
import { emitDataChanged, useRefreshOn } from '../src/data/refresh';
import { CheckCircle2, Footprints } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { Alert, Pressable, RefreshControl, StyleSheet, Text, TextInput, View } from 'react-native';
import { KeyboardAwareScrollView as ScrollView } from '../src/components/keyboard';
import { SafeAreaView } from 'react-native-safe-area-context';

import { apiRequest } from '../src/api/client';
import { ActionButton, SectionTitle, StatePanel, StatusPill } from '../src/components/ui';
import { normalizePayoutInvoice } from '../src/domain';
import { colors } from '../src/theme';
import { RewardRow, type RewardItem } from '../src/components/reward-row';

type Claim = { id: string; challenge_id: string; amount_shannons: string; status: 'queued' | 'paying' | 'paid' | 'failed'; payment?: { label: string; detail: string; phase: string }; fiber_payment_hash: string | null; failure_reason: string | null; created_at: string; paid_at: string | null };
type Eligibility = { eligible: boolean; funded: boolean; joined: boolean; verifiedSteps: number; targetSteps: number; claimStatus: string | null; reason: string | null };
type Challenge = { reward_model?: string; id: string; title: string; target_steps: number; reward_per_user: string; starts_on: string; ends_on: string };

export default function ClaimsRoute() {
  const params = useLocalSearchParams<{ challengeId?: string; title?: string }>();
  const challengeId = params.challengeId;
  const [walletOn, setWalletOn] = useState(false); const [showExternal, setShowExternal] = useState(false); const [credited, setCredited] = useState(false); const [invoice, setInvoice] = useState(''); const [claims, setClaims] = useState<Claim[]>([]); const [message, setMessage] = useState(''); const [eligibility, setEligibility] = useState<Eligibility | null>(null); const [challenge, setChallenge] = useState<Challenge | null>(null); const [loading, setLoading] = useState(true); const [busy, setBusy] = useState(false);

  const [rewards, setRewards] = useState<RewardItem[]>([]); const [claimNotice, setClaimNotice] = useState('');
  async function claimFromList(item: RewardItem) {
    setClaimNotice(''); setMessage('');
    try { const r = await apiRequest<{ amountShannons: string }>(`/v1/wallet/claim/${item.challengeId}`, { method: 'POST', body: '{}' }); setClaimNotice(`${formatCkb(r.amountShannons)} CKB was added to your Walk Wallet. This is a wallet credit, not a Fiber payment.`); emitDataChanged('wallet', 'claims', 'challenges'); await refresh(); }
    catch (caught) { setMessage(caught instanceof Error ? caught.message : 'Could not claim this reward. Nothing was charged.'); await refresh(); }
  }
  const refresh = useCallback(async () => {
    setLoading(true); setMessage('');
    try {
      const results = await Promise.all([
        apiRequest<{ claims: Claim[] }>('/v1/claims'),
        challengeId ? apiRequest<Eligibility>(`/v1/challenges/${challengeId}/eligibility`) : Promise.resolve(null),
        challengeId ? apiRequest<{ challenge: Challenge }>(`/v1/challenges/${challengeId}`) : Promise.resolve(null),
        apiRequest<{ enabled?: boolean }>('/v1/wallet').catch(() => ({ enabled: false })),
        apiRequest<{ rewards: RewardItem[] }>('/v1/rewards').catch(() => ({ rewards: [] as RewardItem[] })),
      ]);
      setRewards(results[4].rewards);
      // A milestone campaign is claimed milestone by milestone from its own page, which already knows the campaign: never show it the fixed-reward form.
      if (challengeId && results[2]?.challenge?.reward_model?.startsWith('milestones')) { router.replace({ pathname: '/challenges/[id]', params: { id: challengeId } }); return; }
      setWalletOn(Boolean(results[3].enabled));
      setClaims(results[0].claims); setEligibility(results[1]); setChallenge(results[2]?.challenge ?? null);
    } catch (caught) { setMessage(caught instanceof Error ? caught.message : 'Reward status could not be loaded.'); }
    finally { setLoading(false); }
  }, [challengeId]);
  useRefreshOn(refresh, { topics: ['wallet', 'claims', 'challenges'], poll: claims.some(item => item.status === 'queued' || item.status === 'paying') });

  const [permission, requestPermission] = useCameraPermissions(); const [scanning, setScanning] = useState(false); const [scanned, setScanned] = useState(false);
  async function pasteInvoice() {
    const text = await Clipboard.getStringAsync();
    const result = normalizePayoutInvoice(text);
    if (result.error) { setMessage(result.error); return; }
    setMessage(''); setInvoice(result.invoice);
  }
  async function startScan() {
    const granted = permission?.granted || (await requestPermission()).granted;
    if (!granted) { setMessage('Camera access is only used to scan an invoice QR code. You can paste the invoice instead.'); return; }
    setMessage(''); setScanned(false); setScanning(true);
  }
  function onScanned(data: string) {
    if (scanned) return;
    setScanned(true); setScanning(false);
    const result = normalizePayoutInvoice(data);
    if (result.error) { setMessage(result.error); return; }
    setMessage(''); setInvoice(result.invoice);
  }
  function confirmWalletClaim() {
    const amount = formatCkb(challenge?.reward_per_user ?? '0');
    Alert.alert('Claim to Walk Wallet?', `${amount} CKB will be credited to your Walk Wallet (custodial, testnet). This is an internal ledger entry, not a Fiber network payment. You can withdraw it later to your own wallet.`,
      [{ text: 'Cancel', style: 'cancel' }, { text: 'Claim', onPress: () => { void claimToWallet(); } }]);
  }
  async function claimToWallet() {
    if (!challengeId) return;
    try { setBusy(true); setMessage(''); await apiRequest(`/v1/wallet/claim/${challengeId}`, { method: 'POST', body: '{}' }); setCredited(true); emitDataChanged('wallet', 'claims', 'challenges'); await refresh(); }
    catch (caught) { setMessage(caught instanceof Error ? caught.message : 'This reward could not be claimed. Nothing was charged. Try again.'); await refresh(); }
    finally { setBusy(false); }
  }
  async function submitClaim() {
    if (!challengeId || !invoice.trim() || !eligibility?.eligible) return;
    const checked = normalizePayoutInvoice(invoice);
    if (checked.error) { setMessage(checked.error); return; }
    try { setBusy(true); setMessage(''); await apiRequest(`/v1/challenges/${challengeId}/claim`, { method: 'POST', body: JSON.stringify({ payoutInvoice: checked.invoice }) }); setInvoice(''); setMessage('Claim received. Walk is checking it against the confirmed reward pool.'); emitDataChanged('claims', 'challenges'); await refresh(); }
    catch (caught) { setMessage(caught instanceof Error ? caught.message : 'This reward could not be claimed. Check the invoice and try again.'); }
    finally { setBusy(false); }
  }

  const percentage = eligibility ? Math.min(eligibility.verifiedSteps / Math.max(eligibility.targetSteps, 1), 1) * 100 : 0;
  const lastClaim = challengeId ? claims.find(item => item.challenge_id === challengeId) : undefined;
  const existingClaim = lastClaim && lastClaim.status !== 'failed' ? lastClaim : undefined; // a failed payment moved no money and can be claimed again
  const showForm = Boolean(challengeId && eligibility?.eligible && !existingClaim);
  return <SafeAreaView edges={['top']} style={styles.screen}><ScrollView contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void refresh()} tintColor={colors.forest} colors={[colors.forest]} />}>
    <Pressable accessibilityRole="button" onPress={() => router.back()} style={styles.back}><Text style={styles.backText}>‹  Back</Text></Pressable>
    <Text style={styles.eyebrow}>REWARDS</Text><Text style={styles.title}>{challengeId ? 'Your reward' : 'Reward history'}</Text>
    {challengeId ? <Text style={styles.intro}>{challenge?.title ?? params.title ?? 'Checking this challenge’s verified progress.'}</Text> : <Text style={styles.intro}>See claim updates and confirmed payment receipts.</Text>}

    {challengeId && eligibility ? <View style={styles.progressCard}><View style={styles.progressTop}><View style={styles.progressIcon}><Footprints color={colors.forest} size={17}/></View><StatusPill label={existingClaim ? humanStatus(existingClaim.status, existingClaim.payment).toUpperCase() : eligibility.eligible ? 'READY TO CLAIM' : eligibility.joined ? 'IN PROGRESS' : 'NOT JOINED'} tone={existingClaim?.status === 'paid' ? 'success' : eligibility.eligible ? 'success' : 'neutral'}/></View>
      <Text style={styles.progressValue}>{eligibility.verifiedSteps.toLocaleString()} <Text style={styles.progressUnit}>/ {eligibility.targetSteps.toLocaleString()}</Text></Text><View style={styles.track}><View style={[styles.fill, { width: `${percentage}%` }]}/></View>
      <Text style={styles.reason}>{eligibility.reason || 'You have met the activity requirement with verified Health Connect steps.'}</Text>
    </View> : null}

    {showForm && walletOn ? <View style={styles.claimCard}><Text style={styles.cardTitle}>Claim to Walk Wallet</Text><Text style={styles.claimAmount}>{formatCkb(challenge?.reward_per_user ?? '0')} CKB</Text><Text style={styles.body}>Receiving account: your Walk Wallet (custodial, testnet). No invoice needed. This is an internal ledger credit, not a Fiber network payment, and you can withdraw it later.</Text><ActionButton busy={busy} label="Claim to Walk Wallet" onPress={confirmWalletClaim}/>{!showExternal ? <Pressable accessibilityRole="button" onPress={() => setShowExternal(true)}><Text style={styles.secondaryLink}>Claim to an external wallet instead</Text></Pressable> : null}</View> : null}
    {credited && existingClaim?.status === 'paid' ? <View style={styles.claimCard}><Text style={styles.cardTitle}>Reward added to your Walk Wallet</Text><Text style={styles.body}>{formatCkb(existingClaim.amount_shannons)} CKB is now in your available balance.</Text><ActionButton label="Open Walk Wallet" onPress={() => router.push('/wallet')}/></View> : null}
    {lastClaim?.status === 'failed' && showForm ? <Text style={styles.failure}>Your earlier payout attempt failed and nothing was paid, so you can claim again. {lastClaim.failure_reason ?? ''}</Text> : null}
    {showForm && (!walletOn || showExternal) ? <View style={styles.claimCard}><Text style={styles.cardTitle}>Claim to an external wallet</Text><Text style={styles.body}>This sends {formatCkb(challenge?.reward_per_user ?? '0')} CKB over Fiber to a wallet or node you control. Create a CKB testnet invoice for exactly {formatCkb(challenge?.reward_per_user ?? '0')} CKB in that wallet and paste or scan it here. Do not use a Walk Wallet deposit invoice; Walk cannot pay its own invoices.</Text><TextInput accessibilityLabel="Reward payout invoice" autoCapitalize="none" autoCorrect={false} multiline onChangeText={setInvoice} placeholder="Paste your CKB testnet invoice" placeholderTextColor={colors.muted} style={styles.invoiceInput} value={invoice}/><View style={styles.entryRow}><Pressable accessibilityRole="button" accessibilityLabel="Paste invoice from clipboard" onPress={() => void pasteInvoice()} style={styles.entryButton}><Text style={styles.entryText}>Paste</Text></Pressable><Pressable accessibilityRole="button" accessibilityLabel="Scan invoice QR code" onPress={() => void startScan()} style={styles.entryButton}><Text style={styles.entryText}>Scan QR</Text></Pressable></View>{scanning ? <View style={styles.scanBox}><CameraView barcodeScannerSettings={{ barcodeTypes: ['qr'] }} onBarcodeScanned={result => onScanned(result.data)} style={styles.camera}/><Pressable accessibilityRole="button" onPress={() => setScanning(false)} style={styles.entryButton}><Text style={styles.entryText}>Cancel scan</Text></Pressable></View> : null}<ActionButton busy={busy} disabled={!invoice.trim()} label="Claim reward" onPress={submitClaim}/><Text style={styles.testnet}>This hackathon demonstration pays on CKB testnet.</Text></View> : null}
    {challengeId && existingClaim ? <View style={styles.receiptBanner}><CheckCircle2 color={colors.forest} size={18}/><Text style={styles.receiptText}>{humanStatus(existingClaim.status, existingClaim.payment)} · {formatCkb(existingClaim.amount_shannons)} CKB</Text></View> : null}
    {message ? <Text accessibilityRole="alert" style={styles.message}>{message}</Text> : null}
    {!challengeId && rewards.length ? <View style={styles.claimCard}><Text style={styles.cardTitle}>Your rewards</Text>{claimNotice ? <Text style={styles.body}>{claimNotice}</Text> : null}{rewards.map(r => <RewardRow key={r.challengeId} item={r} onClaim={item => void claimFromList(item)} />)}</View> : null}
    {!challengeId ? <View style={styles.claimCard}>
      <Text style={styles.cardTitle}>{claims.filter(item => item.status === 'paid').length} paid · {claims.filter(item => item.status === 'queued' || item.status === 'paying').length} in progress · {claims.filter(item => item.status === 'failed').length} need attention</Text>
      <Text style={styles.body}>{walletOn ? 'Claimed rewards are credited to your Walk Wallet (test CKB). You can withdraw them to your own Fiber wallet or node from the Wallet screen, or claim straight to an external invoice.' : 'When you claim, you give Walk a payment invoice from a wallet or node you control, and the sponsor’s Fiber node pays that invoice.'}</Text>
    </View> : null}
    <View style={styles.claimCard}>
      <Text style={styles.cardTitle}>How rewards work</Text>
      <Text style={styles.body}>1. Join a sponsored challenge and finish it. Today these are CKB testnet challenges with test funds only, and each one is reviewed by a person before it counts.</Text>
      <Text style={styles.body}>{walletOn ? '2. Claim it. The reward is credited to your Walk Wallet, or you can paste an invoice for the exact amount to be paid to your own wallet.' : '2. Claim it by pasting or scanning an invoice for the exact reward amount.'}</Text>
      <Text style={styles.body}>{walletOn ? '3. A wallet credit is a record inside Walk, not a Fiber payment. Withdrawing sends a real Fiber payment, and “Paid” appears only once that payment is confirmed; its hash is the receipt.' : '3. Walk’s payer node sends a Fiber payment. “Paid” appears only once the payment is confirmed settled, and the Fiber payment hash is shown as the receipt.'}</Text>
      <Text style={styles.body}>{walletOn ? 'Everything here is test CKB with no real-world value. To receive over Fiber outside Walk you need your own Fiber-compatible wallet or node.' : 'Receiving needs your own Fiber-compatible wallet or node. Walk has no built-in wallet and nothing here is spendable money.'}</Text>
    </View>
    <SectionTitle>Recent claims</SectionTitle>
    {loading && claims.length === 0 ? <StatePanel title="Checking reward status" body="Loading your claims and payment receipts…" /> : claims.length === 0 ? <StatePanel title="Nothing claimed yet" body="When you finish an eligible sponsored challenge, the claim and any settled receipt appear here." /> : claims.map(claim => <View key={claim.id} style={styles.historyCard}><View style={styles.historyTop}><StatusPill label={humanStatus(claim.status, claim.payment).toUpperCase()} tone={claim.status === 'paid' ? 'success' : claim.status === 'failed' ? 'danger' : 'warning'}/><Text style={styles.amount}>{formatCkb(claim.amount_shannons)} CKB</Text></View><Text style={styles.date}>{claim.paid_at ? `Paid ${formatDate(claim.paid_at)}` : `Requested ${formatDate(claim.created_at)}`}</Text>{claim.fiber_payment_hash ? <Text selectable style={styles.hash}>Fiber payment hash · {claim.fiber_payment_hash}</Text> : null}{claim.failure_reason ? <Text style={styles.failure}>{claim.failure_reason}</Text> : null}</View>)}
    {message && !challengeId ? <ActionButton label="Try again" onPress={refresh} tone="light"/> : null}
  </ScrollView></SafeAreaView>;
}

function humanStatus(status: Claim['status'], payment?: { label: string }) { return payment?.label ?? (status === 'queued' ? 'Preparing payment' : status === 'paying' ? 'Sending payment' : status === 'paid' ? 'Payment completed' : 'Payment failed'); }
function formatCkb(value: string) { return (Number(value) / 100_000_000).toLocaleString(undefined, { maximumFractionDigits: 8 }); }
function formatDate(value: string) { const date = new Date(value); return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }); }
const styles = StyleSheet.create({
  claimAmount: { color: colors.forest, fontSize: 34, fontWeight: '800' }, secondaryLink: { color: colors.forest, fontWeight: '700', textDecorationLine: 'underline', paddingVertical: 8 }, entryRow: { flexDirection: 'row', gap: 10, marginTop: 10 }, entryButton: { alignItems: 'center', borderColor: colors.border, borderRadius: 12, borderWidth: 1, flex: 1, justifyContent: 'center', minHeight: 44 }, entryText: { color: colors.forest, fontSize: 12, fontWeight: '900' }, scanBox: { gap: 10, marginTop: 10 }, camera: { aspectRatio: 1, borderRadius: 14, overflow: 'hidden', width: '100%' }, screen: { backgroundColor: colors.background, flex: 1 }, content: { paddingHorizontal: 22, paddingTop: 12, paddingBottom: 35 }, back: { alignSelf: 'flex-start', justifyContent: 'center', minHeight: 42, paddingRight: 10 }, backText: { color: colors.forest, fontSize: 13, fontWeight: '800' }, eyebrow: { color: colors.moss, fontSize: 10, fontWeight: '900', letterSpacing: 1.7, marginTop: 16 }, title: { color: colors.ink, fontSize: 29, fontWeight: '900', letterSpacing: -0.8, marginTop: 5 }, intro: { color: colors.muted, fontSize: 13, lineHeight: 19, marginTop: 6, marginBottom: 17 }, progressCard: { backgroundColor: colors.forest, borderRadius: 19, padding: 18 }, progressTop: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }, progressIcon: { alignItems: 'center', backgroundColor: colors.lime, borderRadius: 11, height: 32, justifyContent: 'center', width: 32 }, progressValue: { color: '#FFFFFF', fontSize: 27, fontWeight: '900', marginTop: 14 }, progressUnit: { color: '#D6E0DA', fontSize: 13, fontWeight: '700' }, track: { backgroundColor: '#345B4C', borderRadius: 6, height: 7, marginTop: 11, overflow: 'hidden' }, fill: { backgroundColor: colors.lime, borderRadius: 6, height: 7 }, reason: { color: '#D6E0DA', fontSize: 11, lineHeight: 17, marginTop: 10 }, claimCard: { backgroundColor: '#FFFEFA', borderColor: colors.border, borderRadius: 17, borderWidth: 1, marginTop: 13, padding: 16 }, cardTitle: { color: colors.ink, fontSize: 15, fontWeight: '900' }, body: { color: colors.muted, fontSize: 12, lineHeight: 18, marginTop: 6 }, invoiceInput: { backgroundColor: colors.background, borderColor: colors.border, borderRadius: 12, borderWidth: 1, color: colors.ink, fontSize: 12, marginTop: 13, minHeight: 82, padding: 12, textAlignVertical: 'top' }, testnet: { color: colors.muted, fontSize: 10, marginTop: 8, textAlign: 'center' }, receiptBanner: { alignItems: 'center', backgroundColor: '#E8F0D6', borderRadius: 14, flexDirection: 'row', gap: 8, marginTop: 12, padding: 13 }, receiptText: { color: colors.forest, fontSize: 12, fontWeight: '900' }, message: { color: colors.forest, fontSize: 12, lineHeight: 18, marginTop: 12 }, historyCard: { backgroundColor: '#FFFEFA', borderColor: colors.border, borderRadius: 15, borderWidth: 1, marginBottom: 8, padding: 14 }, historyTop: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }, amount: { color: colors.forest, fontSize: 14, fontWeight: '900' }, date: { color: colors.muted, fontSize: 10, marginTop: 7 }, hash: { color: colors.forestSoft, fontSize: 9, lineHeight: 15, marginTop: 8 }, failure: { color: colors.danger, fontSize: 11, lineHeight: 16, marginTop: 7 } });
