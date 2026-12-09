import { router, useLocalSearchParams } from 'expo-router';
import { ArrowLeft } from 'lucide-react-native';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { apiRequest } from '../src/api/client';
import { InvoiceReceive, ckb } from '../src/components/invoice';
import { KeyboardAwareScrollView } from '../src/components/keyboard';
import { ActionButton } from '../src/components/ui';
import { colors } from '../src/theme';

type Funding = { title: string; amountShannons: string; network: string; status: string; invoice?: string; expiresAt?: string; receivingLiquidity?: string; note?: string; receipt?: { mechanism: string; fiberPaymentHash: string | null } };
type Wallet = { enabled: boolean; availableShannons?: string };

export default function CampaignFunding() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [funding, setFunding] = useState<Funding | null>(null); const [wallet, setWallet] = useState<Wallet | null>(null); const [error, setError] = useState(''); const [busy, setBusy] = useState(false); const [mode, setMode] = useState<'choose' | 'external'>('choose');
  const load = useCallback(async () => { try { setFunding(await apiRequest<Funding>(`/v1/wallet/campaigns/${id}/funding`)); setError(''); } catch (caught) { setError(caught instanceof Error ? caught.message : 'Could not load funding.'); } }, [id]);
  useEffect(() => { apiRequest<Funding>(`/v1/wallet/campaigns/${id}/funding`).then(setFunding).catch(caught => setError(caught instanceof Error ? caught.message : 'Could not load funding.')); apiRequest<Wallet>('/v1/wallet').then(setWallet).catch(() => undefined); }, [id]);
  useEffect(() => { if (mode !== 'external' || funding?.status !== 'awaiting-payment') return; const timer = setInterval(() => { void load(); }, 5000); return () => clearInterval(timer); }, [mode, funding?.status, load]);
  async function payFromWallet() { setBusy(true); setError(''); try { await apiRequest(`/v1/wallet/fund/${id}`, { method: 'POST', body: JSON.stringify({ confirm: true }) }); await load(); } catch (caught) { setError(caught instanceof Error ? caught.message : 'Funding failed, nothing was taken.'); } finally { setBusy(false); } }
  const enough = wallet?.enabled && BigInt(wallet.availableShannons ?? '0') >= BigInt(funding?.amountShannons ?? '1');
  return <SafeAreaView style={styles.safe} edges={['top', 'bottom']}><KeyboardAwareScrollView contentContainerStyle={styles.content}>
    <Pressable accessibilityLabel="Back" onPress={() => router.back()} style={styles.back}><ArrowLeft color={colors.forest} size={22} /></Pressable>
    <Text style={styles.title}>Fund campaign</Text>
    {error ? <Text style={styles.error}>{error}</Text> : null}
    {funding ? <>
      <Text style={styles.body}>{funding.title} needs exactly {ckb(funding.amountShannons)} on {funding.network}. The campaign activates only after the payment is confirmed.</Text>
      {funding.status === 'funded' ? <View style={styles.card}><Text style={styles.ok}>Funded</Text><Text style={styles.body}>{funding.receipt?.mechanism}</Text>{funding.receipt?.fiberPaymentHash ? <Text selectable style={styles.mono}>Fiber payment hash{'\n'}{funding.receipt.fiberPaymentHash}</Text> : <Text style={styles.body}>No Fiber hash: internal ledger movement.</Text>}</View>
        : funding.status === 'expired' ? <Text style={styles.error}>The funding invoice expired. Create a new campaign to get a fresh invoice.</Text>
        : mode === 'choose' ? <>
          <View style={styles.card}><Text style={styles.label}>Pay from Walk Wallet</Text><Text style={styles.body}>{wallet?.enabled ? `Available ${ckb(wallet.availableShannons)}. Internal ledger entry, not a Fiber payment.` : 'The wallet is limited to authorised demonstration accounts.'}</Text>
            <ActionButton label={enough ? 'Pay from wallet' : 'Not enough in wallet'} busy={busy} disabled={!enough} onPress={() => void payFromWallet()} /></View>
          <View style={styles.card}><Text style={styles.label}>Pay from an external wallet</Text><Text style={styles.body}>A genuine Fiber payment to a unique invoice for this campaign.</Text><ActionButton label="Show invoice" tone="light" onPress={() => setMode('external')} /></View>
        </> : <>
          <InvoiceReceive invoice={funding.invoice ?? ''} amountShannons={funding.amountShannons} expiresAt={funding.expiresAt} status={funding.status} network={funding.network} />
          <Text style={styles.note}>Receiving liquidity on Walk’s node: {funding.receivingLiquidity}. {funding.note}</Text>
        </>}
    </> : error ? null : <Text style={styles.body}>Loading…</Text>}
  </KeyboardAwareScrollView></SafeAreaView>;
}
const styles = StyleSheet.create({ safe: { backgroundColor: colors.background, flex: 1 }, content: { gap: 14, padding: 20, paddingBottom: 60 }, back: { paddingVertical: 8, width: 40 }, title: { color: colors.ink, fontSize: 32, fontWeight: '800' }, body: { color: colors.muted, fontSize: 14, lineHeight: 20 }, note: { color: colors.muted, fontSize: 12, lineHeight: 17 }, card: { backgroundColor: '#fff', borderRadius: 18, gap: 10, padding: 16 }, label: { color: colors.ink, fontSize: 16, fontWeight: '800' }, mono: { color: colors.ink, fontFamily: 'monospace', fontSize: 11 }, ok: { color: colors.moss, fontSize: 18, fontWeight: '800' }, error: { color: '#9B2C2C', fontSize: 14 } });
