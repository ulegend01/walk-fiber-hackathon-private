import * as Sharing from 'expo-sharing';
import { useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { captureRef } from 'react-native-view-shot';

import { ActionButton } from './ui';
import { CoverArt, coverOf } from './cover';
import { colors } from '../theme';

/**
 * Branded share images are drawn on the phone from data the app already holds, then handed to Android's own share sheet. Nothing is uploaded or published by Walk,
 * and the card carries no wallet balance, e-mail address or health history. The person decides where (and whether) it goes.
 */
export type ShareCardData =
  | { kind: 'campaign'; cover?: string | null; title: string; organizer?: string | null; pool: string; perPerson: string; places?: string | null; goal: string; dates: string; status: string; link: string }
  | { kind: 'achievement'; eyebrow: string; big: string; unit: string; line1?: string; line2?: string; link?: string };

const CARD_W = 360; const CARD_H = 450;

export function ShareCardView({ data }: { data: ShareCardData }) {
  if (data.kind === 'campaign') {
    return <View collapsable={false} style={s.card}>
      <View style={s.top}><Text style={s.brand}>Walk</Text><Text style={s.badge}>TEST NETWORK</Text></View>
      <View style={s.heroRow}><CoverArt cover={data.cover} size={52} /><View style={{ flex: 1 }}><Text style={s.eyebrow}>{data.status.toUpperCase()}{data.organizer ? ` · BY ${data.organizer.toUpperCase()}` : ''}</Text><Text numberOfLines={3} style={s.title}>{data.title}</Text></View></View>
      <Text style={s.poolLabel}>REWARD POOL</Text><Text adjustsFontSizeToFit numberOfLines={1} style={s.poolValue}>{data.pool}</Text>
      <View style={s.facts}>
        <View style={s.fact}><Text style={s.factValue}>{data.perPerson}</Text><Text style={s.factLabel}>you can earn, up to</Text></View>
        {data.places ? <View style={s.fact}><Text style={s.factValue}>{data.places}</Text><Text style={s.factLabel}>places</Text></View> : null}
      </View>
      <Text numberOfLines={2} style={s.line}>{data.goal}</Text><Text style={s.line}>{data.dates}</Text>
      <View style={s.footer}><View style={s.qr}><QRCode value={data.link} size={70} backgroundColor="#FFFFFF" color={colors.forest} /></View><View style={{ flex: 1 }}><Text style={s.join}>Scan to view and join</Text><Text numberOfLines={2} style={s.url}>{data.link.replace(/^https?:\/\//, '')}</Text><Text style={s.fine}>Test rewards on a test network. No real-world value.</Text></View></View>
    </View>;
  }
  return <View collapsable={false} style={[s.card, { overflow: 'hidden' }]}>
    <View pointerEvents="none" style={s.ringBig} /><View pointerEvents="none" style={s.ringSmall} />
    <View style={s.top}><Text style={s.brand}>Walk</Text><Text style={s.badge}>TEST NETWORK</Text></View>
    <View style={{ flex: 1, justifyContent: 'center' }}>
      <Text style={s.eyebrow}>{data.eyebrow.toUpperCase()}</Text>
      <Text adjustsFontSizeToFit numberOfLines={1} style={s.bigValue}>{data.big}</Text><Text style={s.bigUnit}>{data.unit}</Text>
      {data.line1 ? <Text style={[s.line, { marginTop: 18 }]}>{data.line1}</Text> : null}{data.line2 ? <Text style={s.line}>{data.line2}</Text> : null}
    </View>
    <View style={s.footer}><View style={{ flex: 1 }}><Text style={s.join}>Walk · walk, earn, together</Text><Text style={s.fine}>{data.link ? data.link.replace(/^https?:\/\//, '') : 'Shared by choice. Private details are not included.'}</Text></View></View>
  </View>;
}

/** Preview, then share. The share sheet only opens when the person taps Share image. */
export function ShareSheet({ data, visible, onClose, fallbackText }: { data: ShareCardData | null; visible: boolean; onClose: () => void; fallbackText?: string }) {
  const ref = useRef<View>(null); const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  async function send() {
    if (!ref.current) return; setBusy(true); setError('');
    try {
      const uri = await captureRef(ref, { format: 'png', quality: 1, result: 'tmpfile', width: CARD_W * 3, height: CARD_H * 3 });
      if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing is not available on this device.');
      await Sharing.shareAsync(uri, { mimeType: 'image/png', dialogTitle: 'Share from Walk' });
    } catch (e) { setError(e instanceof Error ? e.message : 'The image could not be created.'); } finally { setBusy(false); }
  }
  return <Modal animationType="slide" transparent visible={visible && Boolean(data)} onRequestClose={onClose}>
    <View style={m.backdrop}><View style={m.sheet}>
      <Text accessibilityRole="header" style={m.title}>Share image</Text>
      <Text style={m.note}>Walk makes this picture on your phone. It is not posted anywhere until you choose where to send it. It shows no balances, e-mail or health history.</Text>
      <ScrollView contentContainerStyle={{ alignItems: 'center', paddingVertical: 8 }}><View ref={ref} collapsable={false} style={{ borderRadius: 18, overflow: 'hidden' }}>{data ? <ShareCardView data={data} /> : null}</View></ScrollView>
      {error ? <Text style={m.error}>{error}</Text> : null}
      <ActionButton busy={busy} label="Share image" onPress={() => void send()} />
      <Pressable accessibilityRole="button" onPress={onClose} style={m.close}><Text style={m.closeText}>Close</Text></Pressable>
    </View></View>
  </Modal>;
}

/** Shorter, readable amounts for the image: 4.8 CKB, 1,200 CKB. */
export const cardCkb = (shannons: string | number | bigint) => { const n = BigInt(shannons); const whole = n / 100000000n; const frac = (n % 100000000n).toString().padStart(8, '0').replace(/0+$/, ''); return `${whole.toLocaleString('en-US')}${frac ? '.' + frac : ''} CKB`; };

/** Personal records computed on the phone from stored day totals. Returns null when there is not enough recorded data (never a made-up zero). */
export function personalStats(totals: readonly { localDate: string; steps: number; goal?: number | null }[], today: string, goal: number) {
  const recorded = totals.filter(t => t.steps > 0); if (!recorded.length) return null;
  const best = recorded.reduce((a, b) => (b.steps > a.steps ? b : a));
  const byDay = new Map(totals.map(t => [t.localDate, t])); const prev = (d: string) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() - 1); return x.toISOString().slice(0, 10); };
  let day = byDay.get(today) && (byDay.get(today)!.steps >= (byDay.get(today)!.goal ?? goal)) ? today : prev(today); let streak = 0;
  while (byDay.has(day) && byDay.get(day)!.steps >= (byDay.get(day)!.goal ?? goal)) { streak += 1; day = prev(day); }
  return { best, streak };
}
void coverOf;

const s = StyleSheet.create({
  card: { backgroundColor: colors.forest, height: CARD_H, padding: 22, width: CARD_W },
  top: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  brand: { color: colors.lime, fontSize: 22, fontWeight: '900', letterSpacing: -0.5 },
  badge: { backgroundColor: colors.lime, borderRadius: 8, color: colors.forest, fontSize: 9, fontWeight: '900', letterSpacing: 1, overflow: 'hidden', paddingHorizontal: 8, paddingVertical: 4 },
  heroRow: { alignItems: 'center', flexDirection: 'row', gap: 12, marginTop: 18 },
  eyebrow: { color: '#B9CCC2', fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  title: { color: '#FFFFFF', fontSize: 21, fontWeight: '900', letterSpacing: -0.4, lineHeight: 25, marginTop: 4 },
  poolLabel: { color: '#B9CCC2', fontSize: 10, fontWeight: '900', letterSpacing: 1.4, marginTop: 20 },
  poolValue: { color: colors.lime, fontSize: 44, fontWeight: '900', letterSpacing: -1.2 },
  facts: { flexDirection: 'row', gap: 10, marginTop: 10 },
  fact: { backgroundColor: '#1F4B3C', borderRadius: 12, flex: 1, padding: 10 },
  factValue: { color: '#FFFFFF', fontSize: 16, fontWeight: '900' }, factLabel: { color: '#B9CCC2', fontSize: 10, marginTop: 2 },
  line: { color: '#DAE4DE', fontSize: 13, lineHeight: 18, marginTop: 8 },
  footer: { alignItems: 'center', flexDirection: 'row', gap: 12, marginTop: 'auto' },
  qr: { backgroundColor: '#FFFFFF', borderRadius: 10, padding: 6 },
  join: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' }, url: { color: colors.lime, fontSize: 11, marginTop: 2 }, fine: { color: '#9DB5A9', fontSize: 9, lineHeight: 12, marginTop: 4 },
  ringBig: { borderColor: '#2C5A49', borderRadius: 190, borderWidth: 36, height: 380, position: 'absolute', right: -150, top: 120, width: 380 },
  ringSmall: { borderColor: '#DDF58A', borderRadius: 60, borderWidth: 10, height: 120, left: -40, opacity: 0.18, position: 'absolute', bottom: 90, width: 120 },
  bigValue: { color: colors.lime, fontSize: 72, fontWeight: '900', letterSpacing: -2, marginTop: 6 }, bigUnit: { color: '#FFFFFF', fontSize: 20, fontWeight: '800' },
});
const m = StyleSheet.create({
  backdrop: { backgroundColor: 'rgba(0,0,0,0.5)', flex: 1, justifyContent: 'flex-end' },
  sheet: { backgroundColor: colors.background, borderTopLeftRadius: 24, borderTopRightRadius: 24, gap: 10, maxHeight: '92%', padding: 20 },
  title: { color: colors.forest, fontSize: 18, fontWeight: '900' }, note: { color: colors.muted, fontSize: 12, lineHeight: 17 },
  error: { color: colors.danger, fontSize: 12 }, close: { alignItems: 'center', minHeight: 44, justifyContent: 'center' }, closeText: { color: colors.forest, fontSize: 14, fontWeight: '800' },
});
