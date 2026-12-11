import { StyleSheet, Text, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import Svg, { Circle, Line, Path, Rect } from 'react-native-svg';

import { CoverArt } from './cover';
import { colors } from '../theme';

/**
 * Walk share artwork. Each kind has its own composition: the number that matters is the hero, the colours and the drawing change with the achievement.
 * Cards are drawn on the phone from data the app already holds and carry no balance, e-mail or health history beyond the figure the person chose to share.
 */
export type ShareFormat = 'post' | 'story';
export type ShareCard =
  | { kind: 'daily'; steps: number; goal: number; dateLabel: string }
  | { kind: 'best'; steps: number; dateLabel: string }
  | { kind: 'streak'; days: number; goal: number; recent: boolean[] }
  | { kind: 'week'; days: { label: string; steps: number }[]; goal: number; rangeLabel: string }
  | { kind: 'done'; eyebrow: string; title: string; big: string; unit: string; line?: string; reward?: string }
  | { kind: 'campaign'; cover?: string | null; title: string; organizer?: string | null; pool: string; perPerson: string; places?: string | null; goal: string; dates: string; status: string; link: string };

export const CARD_W = 360;
export const cardHeight = (format: ShareFormat) => (format === 'story' ? 640 : 450);
const n = (v: number) => v.toLocaleString('en-US');
const FOREST = colors.forest; const LIME = colors.lime; const CREAM = colors.background;

function Brand({ dark = false, right }: { dark?: boolean; right?: string }) {
  return <View style={s.top}><Text style={[s.brand, { color: dark ? FOREST : LIME }]}>walk.</Text>{right ? <Text style={[s.badge, dark ? { backgroundColor: FOREST, color: LIME } : null]}>{right}</Text> : null}</View>;
}

function Ring({ size, stroke, pct, track, color }: { size: number; stroke: number; pct: number; track: string; color: string }) {
  const r = (size - stroke) / 2; const c = 2 * Math.PI * r; const p = Math.max(0.02, Math.min(1, pct));
  return <Svg width={size} height={size}><Circle cx={size / 2} cy={size / 2} r={r} stroke={track} strokeWidth={stroke} fill="none" /><Circle cx={size / 2} cy={size / 2} r={r} stroke={color} strokeWidth={stroke} fill="none" strokeLinecap="round" strokeDasharray={`${c * p} ${c}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} /></Svg>;
}

/** A hill line that rises to a peak: the personal-best motif. */
function Peak({ w, h }: { w: number; h: number }) {
  return <Svg width={w} height={h} viewBox={`0 0 ${w} ${h}`}><Path d={`M0 ${h} L0 ${h * 0.72} L${w * 0.2} ${h * 0.55} L${w * 0.34} ${h * 0.68} L${w * 0.58} ${h * 0.12} L${w * 0.74} ${h * 0.5} L${w * 0.88} ${h * 0.36} L${w} ${h * 0.6} L${w} ${h} Z`} fill={FOREST} /><Path d={`M${w * 0.58} ${h * 0.12} L${w * 0.5} ${h * 0.3} L${w * 0.58} ${h * 0.25} L${w * 0.65} ${h * 0.33} Z`} fill={LIME} /></Svg>;
}

export function ShareArt({ card, format = 'post', sample = false }: { card: ShareCard; format?: ShareFormat; sample?: boolean }) {
  const H = cardHeight(format); const story = format === 'story';
  const frame = (bg: string, children: React.ReactNode) => <View collapsable={false} style={[s.card, { backgroundColor: bg, height: H }, sample ? { paddingBottom: 30 } : null]}>{children}{sample ? <Text style={s.sample}>ILLUSTRATIVE SAMPLE · NOT REAL DATA</Text> : null}</View>;

  if (card.kind === 'daily') {
    const hit = card.steps >= card.goal; const pct = card.steps / Math.max(1, card.goal); const size = story ? 270 : 230;
    return frame(FOREST, <>
      <View style={[s.deco, { right: -120, top: story ? 190 : 120, borderColor: '#1C4938', borderWidth: 34, width: 330, height: 330, borderRadius: 165 }]} />
      <Brand />
      <Text style={s.eyebrowLight}>{card.dateLabel.toUpperCase()}</Text>
      <View style={s.center}>
        <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}><View style={StyleSheet.absoluteFill}><Ring size={size} stroke={22} pct={pct} track="#24503F" color={LIME} /></View>
          <Text adjustsFontSizeToFit numberOfLines={1} style={[s.ringNum, { width: size - 70 }]}>{n(card.steps)}</Text><Text style={s.ringUnit}>steps</Text></View>
        <Text style={s.headline}>{hit ? (pct >= 3 ? `${(pct).toFixed(1)}× my daily goal` : 'Daily goal reached') : `${Math.round(pct * 100)}% of my daily goal`}</Text>
        <Text style={s.sub}>Goal {n(card.goal)} steps</Text>
      </View>
      <Text style={s.footLight}>Made with Walk</Text></>);
  }
  if (card.kind === 'best') {
    return frame(CREAM, <>
      <Brand dark />
      <View style={s.center}><Text style={s.eyebrowDark}>NEW PERSONAL BEST</Text>
        <Text adjustsFontSizeToFit numberOfLines={1} style={s.bestNum}>{n(card.steps)}</Text><Text style={s.bestUnit}>steps in one day</Text><Text style={s.dateDark}>{card.dateLabel}</Text></View>
      <View style={{ marginHorizontal: -22, marginBottom: -22 }}><Peak w={CARD_W} h={story ? 190 : 120} /></View></>);
  }
  if (card.kind === 'streak') {
    return frame(LIME, <>
      <Brand dark />
      <View style={s.center}><Text style={s.eyebrowDark}>GOAL STREAK</Text>
        <Text adjustsFontSizeToFit numberOfLines={1} style={s.streakNum}>{card.days}</Text><Text style={s.streakUnit}>{card.days === 1 ? 'day' : 'days'} in a row</Text>
        <View style={s.dots}>{card.recent.map((on, i) => <View key={i} style={[s.dot, on ? s.dotOn : s.dotOff]} />)}</View>
        <Text style={s.dateDark}>Daily goal {n(card.goal)} steps</Text></View>
      <Text style={s.footDark}>Made with Walk</Text></>);
  }
  if (card.kind === 'week') {
    const max = Math.max(card.goal, ...card.days.map(d => d.steps), 1); const bh = story ? 230 : 150; const total = card.days.reduce((a, d) => a + d.steps, 0);
    const hits = card.days.filter(d => d.steps >= card.goal).length; const avg = Math.round(total / Math.max(1, card.days.length));
    return frame(FOREST, <>
      <Brand /><Text style={s.eyebrowLight}>MY WEEK · {card.rangeLabel.toUpperCase()}</Text>
      <View style={s.center}><Text adjustsFontSizeToFit numberOfLines={1} style={[s.bigLime, { fontSize: 58 }]}>{n(total)}</Text><Text style={s.sub}>steps this week</Text>
        <View style={{ height: bh, flexDirection: 'row', alignItems: 'flex-end', gap: 8, marginTop: 22, width: '100%' }}>
          {card.days.map((d, i) => <View key={i} style={{ flex: 1, alignItems: 'center' }}><View style={{ width: '100%', height: Math.max(6, (d.steps / max) * bh), borderRadius: 7, backgroundColor: d.steps >= card.goal ? LIME : '#3A6B58' }} /><Text style={s.dayLabel}>{d.label}</Text></View>)}
          <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: 18 + (card.goal / max) * (bh - 18), height: 1, borderTopWidth: 1, borderColor: '#B9CCC2', borderStyle: 'dashed' }} />
        </View>
        <Text style={[s.sub, { marginTop: 22 }]}>Goal reached {hits} of {card.days.length} days · average {n(avg)} a day</Text></View>
      <Text style={s.footLight}>Made with Walk</Text></>);
  }
  if (card.kind === 'done') {
    return frame(FOREST, <>
      <Brand right={card.reward ? 'TEST NETWORK' : undefined} />
      <View style={s.center}>
        <View style={s.badgeCircle}><Svg width={64} height={64} viewBox="0 0 24 24"><Path d="M5 12.5l4.5 4.5L19 7.500" stroke={FOREST} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" fill="none" /></Svg></View>
        <Text style={[s.eyebrowLight, { marginTop: 22 }]}>{card.eyebrow.toUpperCase()}</Text>
        <Text adjustsFontSizeToFit numberOfLines={3} style={s.doneTitle}>{card.title}</Text>
        <Text style={s.bigLime}>{card.big}</Text><Text style={s.sub}>{card.unit}</Text>
        {card.line ? <Text style={[s.sub, { marginTop: 10 }]}>{card.line}</Text> : null}
        {card.reward ? <View style={s.rewardPill}><Text style={s.rewardText}>{card.reward}</Text></View> : null}</View>
      <Text style={s.footLight}>{card.reward ? 'Test rewards on a test network. No real-world value.' : 'Made with Walk'}</Text></>);
  }
  // campaign invitation
  return frame(CREAM, <>
    <View style={[s.band, { paddingTop: 22 }]}><Brand right="TEST NETWORK" />
      <View style={s.heroRow}><CoverArt cover={card.cover} size={50} /><View style={{ flex: 1 }}><Text numberOfLines={1} style={s.eyebrowLight}>YOU&apos;RE INVITED{card.organizer ? ` · ${card.organizer.toUpperCase()}` : ''}</Text><Text numberOfLines={story ? 3 : 2} style={s.campTitle}>{card.title}</Text></View></View></View>
    <View style={{ paddingHorizontal: 22, flex: 1, paddingTop: 16 }}>
      <Text style={s.eyebrowDark}>REWARD POOL</Text><Text adjustsFontSizeToFit numberOfLines={1} style={[s.poolBig, story ? null : { fontSize: 42, marginTop: 6 }]}>{card.pool}</Text>
      <View style={s.facts}><View style={s.fact}><Text style={s.factV}>{card.perPerson}</Text><Text style={s.factL}>up to each</Text></View>{card.places ? <View style={s.fact}><Text style={s.factV}>{card.places}</Text><Text style={s.factL}>places</Text></View> : null}</View>
      <Text numberOfLines={story ? 2 : 1} style={s.campLine}>{card.goal}</Text><Text style={s.campLine}>{card.dates}</Text>
      <View style={s.qrRow}><View style={s.qr}><QRCode value={card.link} size={story ? 120 : 62} backgroundColor="#FFFFFF" color={FOREST} /></View><View style={{ flex: 1 }}><Text style={s.join}>Scan to view and join</Text><Text style={s.fine}>Test rewards on a test network. No real-world value.</Text></View></View>
    </View></>);
}

export function cardAlt(card: ShareCard) { return card.kind === 'campaign' ? `Invitation to ${card.title}` : `Walk ${card.kind} card`; }
void Line; void Rect;

const s = StyleSheet.create({
  sample: { backgroundColor: '#FFFFFF', borderRadius: 6, bottom: 6, color: '#8A1F11', fontSize: 8, fontWeight: '900', left: 6, letterSpacing: 0.6, overflow: 'hidden', paddingHorizontal: 6, paddingVertical: 2, position: 'absolute' },
  card: { overflow: 'hidden', padding: 22, width: CARD_W }, deco: { position: 'absolute' },
  top: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }, brand: { fontSize: 24, fontWeight: '900', letterSpacing: -0.8 },
  badge: { backgroundColor: LIME, borderRadius: 8, color: FOREST, fontSize: 9, fontWeight: '900', letterSpacing: 1, overflow: 'hidden', paddingHorizontal: 8, paddingVertical: 4 },
  center: { alignItems: 'center', flex: 1, justifyContent: 'center' },
  eyebrowLight: { color: '#B9CCC2', fontSize: 11, fontWeight: '800', letterSpacing: 1.4, marginTop: 14 }, eyebrowDark: { color: '#56655E', fontSize: 11, fontWeight: '900', letterSpacing: 1.6 },
  ringNum: { color: '#FFFFFF', fontSize: 52, fontWeight: '900', letterSpacing: -2, textAlign: 'center' }, ringUnit: { color: LIME, fontSize: 15, fontWeight: '800', letterSpacing: 1 },
  headline: { color: '#FFFFFF', fontSize: 22, fontWeight: '900', letterSpacing: -0.4, marginTop: 24, textAlign: 'center' }, sub: { color: '#B9CCC2', fontSize: 14, textAlign: 'center', marginTop: 4 },
  footLight: { color: '#8FAA9C', fontSize: 11, fontWeight: '700', textAlign: 'center' }, footDark: { color: FOREST, fontSize: 11, fontWeight: '800', textAlign: 'center' },
  bestNum: { color: FOREST, fontSize: 92, fontWeight: '900', letterSpacing: -4, marginTop: 8, textAlign: 'center', width: '100%' }, bestUnit: { color: FOREST, fontSize: 20, fontWeight: '800' }, dateDark: { color: '#56655E', fontSize: 14, marginTop: 10, fontWeight: '600' },
  streakNum: { color: FOREST, fontSize: 150, fontWeight: '900', letterSpacing: -8, lineHeight: 160, marginTop: 6 }, streakUnit: { color: FOREST, fontSize: 24, fontWeight: '900' },
  dots: { flexDirection: 'row', gap: 8, marginVertical: 22 }, dot: { borderRadius: 7, height: 14, width: 14 }, dotOn: { backgroundColor: FOREST }, dotOff: { backgroundColor: '#B9D26A' },
  bigLime: { color: LIME, fontSize: 54, fontWeight: '900', letterSpacing: -1.5, marginTop: 6 }, dayLabel: { color: '#B9CCC2', fontSize: 11, fontWeight: '700', marginTop: 6 },
  badgeCircle: { alignItems: 'center', backgroundColor: LIME, borderRadius: 48, height: 96, justifyContent: 'center', width: 96 },
  doneTitle: { color: '#FFFFFF', fontSize: 22, fontWeight: '900', letterSpacing: -0.5, marginTop: 8, textAlign: 'center' },
  rewardPill: { backgroundColor: '#24503F', borderRadius: 999, marginTop: 14, paddingHorizontal: 16, paddingVertical: 8 }, rewardText: { color: LIME, fontSize: 14, fontWeight: '900' },
  band: { backgroundColor: FOREST, marginHorizontal: -22, marginTop: -22, paddingHorizontal: 22, paddingBottom: 18 }, heroRow: { alignItems: 'center', flexDirection: 'row', gap: 12, marginTop: 14 },
  campTitle: { color: '#FFFFFF', fontSize: 21, fontWeight: '900', letterSpacing: -0.4, lineHeight: 25, marginTop: 3 },
  poolBig: { color: FOREST, fontSize: 52, fontWeight: '900', letterSpacing: -2, marginTop: 14 },
  facts: { flexDirection: 'row', gap: 10, marginTop: 8 }, fact: { backgroundColor: '#FFFFFF', borderColor: colors.border, borderRadius: 12, borderWidth: 1, flex: 1, padding: 10 }, factV: { color: FOREST, fontSize: 16, fontWeight: '900' }, factL: { color: '#56655E', fontSize: 10, marginTop: 2 },
  campLine: { color: colors.ink, fontSize: 13, fontWeight: '600', marginTop: 6 },
  qrRow: { alignItems: 'center', flexDirection: 'row', gap: 12, marginTop: 'auto', marginBottom: 6 }, qr: { backgroundColor: '#FFFFFF', borderColor: colors.border, borderRadius: 10, borderWidth: 1, padding: 6 }, join: { color: FOREST, fontSize: 14, fontWeight: '900' }, fine: { color: '#56655E', fontSize: 10, lineHeight: 14, marginTop: 4 },
});
