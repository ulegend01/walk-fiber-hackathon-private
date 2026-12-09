import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Clipboard from 'expo-clipboard';
import { useEffect, useState } from 'react';
import { Share, StyleSheet, Text, TextInput, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';

import { normalizePayoutInvoice } from '../domain';
import { colors } from '../theme';
import { ActionButton } from './ui';

/** Format exact integer shannons as CKB (1 CKB = 100,000,000 shannons) without floating point. */
export function ckb(shannons: string | number | bigint = '0') {
  const n = BigInt(shannons); const sign = n < 0n ? '−' : n > 0n ? '' : ''; const abs = n < 0n ? -n : n;
  const frac = (abs % 100000000n).toString().padStart(8, '0').replace(/0+$/, '');
  return `${sign}${abs / 100000000n}${frac ? `.${frac}` : ''} CKB`;
}
export function toShannons(text: string) {
  const m = /^(\d+)(?:\.(\d{1,8}))?$/.exec(text.trim());
  if (!m) return null; const value = BigInt(m[1]) * 100000000n + BigInt((m[2] ?? '').padEnd(8, '0') || '0');
  return value > 0n ? value.toString() : null;
}

/** QR code of the exact invoice string, plus Copy and Share, with the amount, network and expiry stated. */
export function InvoiceReceive({ invoice, amountShannons, expiresAt, status, network = 'CKB testnet (Fiber, currency Fibt)' }: { invoice: string; amountShannons: string; expiresAt?: string; status: string; network?: string }) {
  const [copied, setCopied] = useState(false); const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 15000); return () => clearInterval(timer); }, []);
  const expired = status === 'expired' || (expiresAt ? new Date(expiresAt).getTime() <= now : false);
  return <View style={styles.box}>
    <View style={styles.qrWrap}>{expired ? <Text style={styles.expired}>Expired</Text> : <QRCode value={invoice} size={220} backgroundColor="#FFFFFF" color={colors.ink} ecl="M" />}</View>
    <Text style={styles.amount}>{ckb(amountShannons)}</Text>
    <Text style={styles.meta}>{network}</Text>
    <Text style={styles.meta}>{status === 'credited' || status === 'funded' ? 'Paid' : expired ? 'Expired. Create a new invoice.' : expiresAt ? `Expires ${new Date(expiresAt).toLocaleString()}` : 'Waiting for payment'}</Text>
    <Text selectable numberOfLines={3} style={styles.mono}>{invoice}</Text>
    <View style={styles.row}>
      <View style={{ flex: 1 }}><ActionButton label={copied ? 'Copied' : 'Copy'} tone="light" onPress={async () => { await Clipboard.setStringAsync(invoice); setCopied(true); setTimeout(() => setCopied(false), 2000); }} /></View>
      <View style={{ flex: 1 }}><ActionButton label="Share" tone="light" onPress={() => void Share.share({ message: invoice })} /></View>
    </View>
  </View>;
}

/** Paste or scan a Fiber testnet invoice. Calls back with the cleaned invoice only. */
export function InvoiceInput({ value, onChange, placeholder = 'fibt…' }: { value: string; onChange: (invoice: string) => void; placeholder?: string }) {
  const [permission, requestPermission] = useCameraPermissions();
  const [scanning, setScanning] = useState(false); const [message, setMessage] = useState('');
  function accept(raw: string) { const result = normalizePayoutInvoice(raw); if (result.error) { setMessage(result.error); return; } setMessage(''); onChange(result.invoice); }
  return <View style={{ gap: 10 }}>
    <TextInput accessibilityLabel="Invoice" autoCapitalize="none" autoCorrect={false} multiline onChangeText={text => { setMessage(''); onChange(text.replace(/\s+/g, '')); }} placeholder={placeholder} placeholderTextColor={colors.muted} style={styles.input} value={value} />
    <View style={styles.row}>
      <View style={{ flex: 1 }}><ActionButton label="Paste" tone="light" onPress={async () => accept(await Clipboard.getStringAsync())} /></View>
      <View style={{ flex: 1 }}><ActionButton label={scanning ? 'Stop scanning' : 'Scan QR'} tone="light" onPress={async () => {
        if (scanning) { setScanning(false); return; }
        const granted = permission?.granted || (await requestPermission()).granted;
        if (!granted) { setMessage('Camera access is only used to scan an invoice QR code. You can paste the invoice instead.'); return; }
        setMessage(''); setScanning(true);
      }} /></View>
    </View>
    {scanning ? <View style={styles.camera}><CameraView style={{ flex: 1 }} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }} onBarcodeScanned={({ data }) => { setScanning(false); accept(data); }} /></View> : null}
    {message ? <Text style={styles.error}>{message}</Text> : null}
  </View>;
}

const styles = StyleSheet.create({
  box: { alignItems: 'center', backgroundColor: '#fff', borderRadius: 20, gap: 8, padding: 18 }, qrWrap: { alignItems: 'center', justifyContent: 'center', minHeight: 230 },
  expired: { color: '#9B2C2C', fontSize: 22, fontWeight: '800' }, amount: { color: colors.ink, fontSize: 26, fontWeight: '800' }, meta: { color: colors.muted, fontSize: 13, textAlign: 'center' },
  mono: { color: colors.ink, fontFamily: 'monospace', fontSize: 10, textAlign: 'center' }, row: { alignSelf: 'stretch', flexDirection: 'row', gap: 10 },
  input: { backgroundColor: colors.background, borderColor: '#D9DDD3', borderRadius: 12, borderWidth: 1, color: colors.ink, fontSize: 14, minHeight: 80, padding: 12 },
  camera: { borderRadius: 16, height: 260, overflow: 'hidden' }, error: { color: '#9B2C2C', fontSize: 13 },
});
