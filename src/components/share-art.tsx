import { StyleSheet, Text, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import Svg, { Circle, Defs, G, LinearGradient, Path, Polygon, RadialGradient, Rect, Stop } from 'react-native-svg';

import { CoverArt } from './cover';
import { colors } from '../theme';

/**
 * Walk share artwork. Every kind has its own illustrated scene (sunrise hills, flame, summit, medal, bars in the sun) so a card is a picture people
 * are glad to post, not an app screen. The hero number is always the biggest thing on it. Cards carry no balance, e-mail or health history beyond
 * the single figure the person chose to share, and only the campaign invitation carries a QR code.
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
const DEEP = '#0C2A20'; const MOSS = '#1F5A45'; const TEAL = '#4FB89B'; const BUTTER = '#FFE59A'; const SUN = '#FFC15E'; const CORAL = '#FF7F5C'; const BLUSH = '#FFD9C7';

/** Small deterministic random so a card always looks the same for the same kind. */
function rng(seed: number) { let t = seed; return () => { t = (t * 1664525 + 1013904223) % 4294967296; return t / 4294967296; }; }

function Sparkle({ x, y, r, color, o = 1 }: { x: number; y: number; r: number; color: string; o?: number }) {
  return <Path opacity={o} fill={color} d={`M${x} ${y - r} Q${x} ${y} ${x + r} ${y} Q${x} ${y} ${x} ${y + r} Q${x} ${y} ${x - r} ${y} Q${x} ${y} ${x} ${y - r}Z`} />;
}

function Confetti({ H, seed, count = 26, palette }: { H: number; seed: number; count?: number; palette: string[] }) {
  const r = rng(seed); const bits = [];
  for (let i = 0; i < count; i += 1) {
    const x = r() * CARD_W; const top = r() < 0.7; const y = top ? r() * H * 0.3 : H * 0.55 + r() * H * 0.4; const c = palette[Math.floor(r() * palette.length)]; const size = 3 + r() * 5; const rot = r() * 180; const kind = Math.floor(r() * 3);
    bits.push(kind === 0 ? <Circle key={i} cx={x} cy={y} r={size / 1.6} fill={c} opacity={0.9} /> : kind === 1 ? <Rect key={i} x={x} y={y} width={size * 1.8} height={size * 0.8} rx={1} fill={c} opacity={0.9} transform={`rotate(${rot} ${x} ${y})`} /> : <Sparkle key={i} x={x} y={y} r={size * 1.3} color={c} />);
  }
  return <G>{bits}</G>;
}

function Hills({ H, c1, c2, c3 }: { H: number; c1: string; c2: string; c3: string }) {
  const W = CARD_W;
  return <G>
    <Path d={`M0 ${H * 0.8} Q${W * 0.3} ${H * 0.68} ${W * 0.62} ${H * 0.78} T${W} ${H * 0.72} L${W} ${H} L0 ${H}Z`} fill={c1} />
    <Path d={`M0 ${H * 0.88} Q${W * 0.28} ${H * 0.78} ${W * 0.55} ${H * 0.86} T${W} ${H * 0.82} L${W} ${H} L0 ${H}Z`} fill={c2} />
    <Path d={`M0 ${H * 0.95} Q${W * 0.35} ${H * 0.9} ${W * 0.7} ${H * 0.95} T${W} ${H * 0.93} L${W} ${H} L0 ${H}Z`} fill={c3} />
  </G>;
}

function Rays({ cx, cy, R, count, color, o }: { cx: number; cy: number; R: number; count: number; color: string; o: number }) {
  const wedges = [];
  for (let i = 0; i < count; i += 1) {
    const a1 = (i / count) * Math.PI * 2; const a2 = a1 + (Math.PI / count) * 0.9;
    wedges.push(<Polygon key={i} fill={color} opacity={o} points={`${cx},${cy} ${cx + Math.cos(a1) * R},${cy + Math.sin(a1) * R} ${cx + Math.cos(a2) * R},${cy + Math.sin(a2) * R}`} />);
  }
  return <G>{wedges}</G>;
}

function Scene({ H, id, top, bottom, children }: { H: number; id: string; top: string; bottom: string; children: React.ReactNode }) {
  return <Svg pointerEvents="none" width={CARD_W} height={H} viewBox={`0 0 ${CARD_W} ${H}`} style={StyleSheet.absoluteFill}>
    <Defs><LinearGradient id={`${id}-bg`} x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor={top} /><Stop offset="1" stopColor={bottom} /></LinearGradient></Defs>
    <Rect width={CARD_W} height={H} fill={`url(#${id}-bg)`} />{children}
  </Svg>;
}

function Brand({ dark = false, right }: { dark?: boolean; right?: string }) {
  return <View style={s.top}><Text style={[s.brand, { color: dark ? FOREST : LIME }]}>walk.</Text>{right ? <Text style={[s.badge, dark ? { backgroundColor: FOREST, color: LIME } : null]}>{right}</Text> : null}</View>;
}

function Ring({ size, stroke, pct, track, id }: { size: number; stroke: number; pct: number; track: string; id: string }) {
  const r = (size - stroke) / 2; const c = 2 * Math.PI * r; const p = Math.max(0.03, Math.min(1, pct));
  return <Svg width={size} height={size}><Defs><LinearGradient id={`${id}-ring`} x1="0" y1="0" x2="1" y2="1"><Stop offset="0" stopColor={LIME} /><Stop offset="1" stopColor={SUN} /></LinearGradient></Defs>
    <Circle cx={size / 2} cy={size / 2} r={r} stroke={track} strokeWidth={stroke} fill="none" />
    <Circle cx={size / 2} cy={size / 2} r={r} stroke={`url(#${id}-ring)`} strokeWidth={stroke} fill="none" strokeLinecap="round" strokeDasharray={`${c * p} ${c}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} /></Svg>;
}

export function ShareArt({ card, format = 'post', sample = false }: { card: ShareCard; format?: ShareFormat; sample?: boolean }) {
  const H = cardHeight(format); const story = format === 'story'; const id = `${card.kind}-${format}`;
  const frame = (bg: string, scene: React.ReactNode, children: React.ReactNode) => <View collapsable={false} style={[s.card, { backgroundColor: bg, height: H }, sample ? { paddingBottom: 30 } : null]}>{scene}{children}{sample ? <Text style={s.sample}>ILLUSTRATIVE SAMPLE · NOT REAL DATA</Text> : null}</View>;

  if (card.kind === 'daily') {
    const hit = card.steps >= card.goal; const pct = card.steps / Math.max(1, card.goal); const size = story ? 270 : 224; const cy = story ? 250 : 205;
    return frame(DEEP,
      <Scene H={H} id={id} top="#0E3A2D" bottom="#2C7A62">
        <Defs><RadialGradient id={`${id}-sun`} cx="0.5" cy="0.5" r="0.5"><Stop offset="0" stopColor="#8FF0C4" stopOpacity="0.38" /><Stop offset="1" stopColor="#8FF0C4" stopOpacity="0" /></RadialGradient></Defs>
        <Circle cx={CARD_W / 2} cy={cy} r={size * 0.95} fill={`url(#${id}-sun)`} />
        {hit ? <Confetti H={H} seed={7} palette={[LIME, SUN, CORAL, '#FFFFFF', TEAL]} /> : <><Sparkle x={52} y={96} r={7} color={LIME} /><Sparkle x={314} y={150} r={5} color={BUTTER} /><Sparkle x={300} y={H * 0.62} r={6} color={LIME} o={0.8} /></>}
        <Hills H={H} c1="#2F8A6C" c2="#1F6B53" c3="#14503E" />
      </Scene>,
      <>
        <Brand /><Text style={s.eyebrowLight}>{card.dateLabel.toUpperCase()}</Text>
        <View style={s.center}>
          <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}><View style={StyleSheet.absoluteFill}><Ring id={id} size={size} stroke={22} pct={pct} track="rgba(255,255,255,0.16)" /></View>
            <Text adjustsFontSizeToFit numberOfLines={1} style={[s.ringNum, { width: size - 66 }]}>{n(card.steps)}</Text><Text style={s.ringUnit}>STEPS</Text></View>
          <Text style={s.headline}>{hit ? (pct >= 3 ? `${pct.toFixed(1)}× my daily goal!` : 'Goal smashed!') : `${Math.round(pct * 100)}% of today’s goal`}</Text>
          <Text style={s.subLight}>Goal {n(card.goal)} steps</Text>
        </View>
        <Text style={s.footLight}>Made with Walk</Text>
      </>);
  }

  if (card.kind === 'best') {
    const W = CARD_W; const base = H * 0.78;
    return frame(BUTTER,
      <Scene H={H} id={id} top="#FFD27A" bottom="#FFEFC9">
        <Circle cx={W * 0.78} cy={H * 0.3} r={H * 0.2} fill={CORAL} opacity={0.35} /><Circle cx={W * 0.78} cy={H * 0.3} r={H * 0.13} fill={CORAL} opacity={0.55} />
        <Sparkle x={48} y={H * 0.2} r={8} color="#FFFFFF" /><Sparkle x={W * 0.9} y={H * 0.12} r={6} color="#FFFFFF" /><Sparkle x={W * 0.18} y={H * 0.36} r={5} color={CORAL} />
        <Polygon points={`${W * 0.04},${H} ${W * 0.34},${base - 30} ${W * 0.5},${base + 10} ${W * 0.7},${base - 70} ${W},${H}`} fill={MOSS} />
        <Polygon points={`${W * -0.1},${H} ${W * 0.2},${base + 20} ${W * 0.44},${H}`} fill={FOREST} />
        <Polygon points={`${W * 0.7},${base - 70} ${W * 0.64},${base - 40} ${W * 0.7},${base - 48} ${W * 0.76},${base - 38}`} fill="#FFFFFF" />
        <Path d={`M${W * 0.7} ${base - 70} L${W * 0.7} ${base - 108}`} stroke={FOREST} strokeWidth={3} /><Polygon points={`${W * 0.7},${base - 108} ${W * 0.7 + 28},${base - 99} ${W * 0.7},${base - 90}`} fill={CORAL} />
        <Polygon points={`${W * 0.38},${H} ${W * 0.7},${base + 40} ${W * 1.1},${H}`} fill={FOREST} opacity={0.9} />
      </Scene>,
      <>
        <Brand dark />
        <View style={s.center}>
          <View style={s.pill}><Text style={s.pillText}>NEW PERSONAL BEST</Text></View>
          <Text adjustsFontSizeToFit numberOfLines={1} style={s.bestNum}>{n(card.steps)}</Text><Text style={s.bestUnit}>steps in one day</Text><Text style={s.dateDark}>{card.dateLabel}</Text>
        </View>
        <View style={{ height: story ? 150 : 100 }} />
      </>);
  }

  if (card.kind === 'streak') {
    const fs = story ? 280 : 210; const fh = fs * 1.2;
    return frame(CORAL,
      <Scene H={H} id={id} top="#FF9B6B" bottom="#FF6A55">
        <Defs><RadialGradient id={`${id}-glow`} cx="0.5" cy="0.5" r="0.5"><Stop offset="0" stopColor={BUTTER} stopOpacity="0.9" /><Stop offset="1" stopColor={BUTTER} stopOpacity="0" /></RadialGradient></Defs>
        <Circle cx={CARD_W / 2} cy={story ? 270 : 215} r={fs * 0.95} fill={`url(#${id}-glow)`} />
        <Rays cx={CARD_W / 2} cy={story ? 270 : 215} R={CARD_W} count={14} color="#FFFFFF" o={0.1} />
        <Sparkle x={46} y={H * 0.22} r={9} color="#FFFFFF" /><Sparkle x={316} y={H * 0.16} r={7} color={BUTTER} /><Sparkle x={300} y={H * 0.58} r={8} color="#FFFFFF" o={0.9} /><Sparkle x={60} y={H * 0.6} r={6} color={BUTTER} />
      </Scene>,
      <>
        <Brand />
        <View style={s.center}>
          <View style={{ width: fs, height: fh, alignItems: 'center', justifyContent: 'center' }}>
            <Svg width={fs} height={fh} viewBox="0 0 100 120" style={StyleSheet.absoluteFill}>
              <Defs><LinearGradient id={`${id}-fl`} x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor={BUTTER} /><Stop offset="1" stopColor={SUN} /></LinearGradient></Defs>
              <Path d="M50 2 C60 26 88 42 88 78 C88 102 71 117 50 117 C29 117 12 102 12 78 C12 58 27 49 33 32 C40 42 45 48 49 48 C52 32 45 18 50 2Z" fill="#FFFFFF" opacity={0.95} />
              <Path d="M50 14 C58 34 80 46 80 78 C80 98 66 110 50 110 C34 110 20 98 20 78 C20 62 31 55 36 42 C42 50 47 54 50 54 C53 40 48 28 50 14Z" fill={`url(#${id}-fl)`} />
            </Svg>
            <Text adjustsFontSizeToFit numberOfLines={1} style={[s.flameNum, { width: fs * 0.58, marginTop: fh * 0.16 }]}>{card.days}</Text>
          </View>
          <Text style={s.streakUnit}>{card.days === 1 ? 'day' : 'days'} in a row!</Text>
          <View style={s.dots}>{card.recent.map((on, i) => <View key={i} style={[s.dot, on ? s.dotOn : s.dotOff]} />)}</View>
          <Text style={s.streakSub}>Daily goal {n(card.goal)} steps</Text>
        </View>
        <Text style={s.footWhite}>Made with Walk</Text>
      </>);
  }

  if (card.kind === 'week') {
    const max = Math.max(card.goal, ...card.days.map(d => d.steps), 1); const bh = story ? 230 : 140; const total = card.days.reduce((a, d) => a + d.steps, 0);
    const hits = card.days.filter(d => d.steps >= card.goal).length; const avg = Math.round(total / Math.max(1, card.days.length)); const topDay = card.days.reduce((a, d) => (d.steps > a.steps ? d : a), card.days[0]);
    return frame(DEEP,
      <Scene H={H} id={id} top="#0E3A2D" bottom="#1F6B53">
        <Defs><RadialGradient id={`${id}-sun`} cx="0.5" cy="0.5" r="0.5"><Stop offset="0" stopColor="#8FF0C4" stopOpacity="0.32" /><Stop offset="1" stopColor="#8FF0C4" stopOpacity="0" /></RadialGradient></Defs>
        <Circle cx={CARD_W * 0.8} cy={60} r={150} fill={`url(#${id}-sun)`} /><Sparkle x={40} y={H * 0.36} r={6} color={LIME} /><Sparkle x={330} y={H * 0.5} r={5} color={BUTTER} />
      </Scene>,
      <>
        <Brand /><Text style={s.eyebrowLight}>MY WEEK · {card.rangeLabel.toUpperCase()}</Text>
        <View style={s.center}>
          <Text adjustsFontSizeToFit numberOfLines={1} style={s.weekNum}>{n(total)}</Text><Text style={s.subLight}>steps this week</Text>
          <View style={{ height: bh + 22, flexDirection: 'row', alignItems: 'flex-end', gap: 8, marginTop: 18, width: '100%' }}>
            {card.days.map((d, i) => { const h = Math.max(8, (d.steps / max) * bh); const on = d.steps >= card.goal; return <View key={i} style={{ flex: 1, alignItems: 'center' }}>
              {d === topDay && d.steps > 0 ? <Text style={s.crown}>★</Text> : null}
              <View style={{ width: '100%', height: h, borderRadius: 10, backgroundColor: on ? LIME : 'rgba(255,255,255,0.28)', borderTopLeftRadius: 12, borderTopRightRadius: 12 }} /><Text style={s.dayLabel}>{d.label}</Text></View>; })}
          </View>
          <Text style={[s.subLight, { marginTop: 14 }]}>Goal reached {hits} of {card.days.length} days · average {n(avg)} a day</Text>
        </View>
        <Text style={s.footLight}>Made with Walk</Text>
      </>);
  }

  if (card.kind === 'done') {
    const cy = story ? 210 : 165; const md = story ? 128 : 108;
    return frame(DEEP,
      <Scene H={H} id={id} top="#0E3A2D" bottom="#2C7A62">
        <Rays cx={CARD_W / 2} cy={cy} R={CARD_W} count={16} color={LIME} o={0.1} />
        <Defs><RadialGradient id={`${id}-glow`} cx="0.5" cy="0.5" r="0.5"><Stop offset="0" stopColor={LIME} stopOpacity="0.5" /><Stop offset="1" stopColor={LIME} stopOpacity="0" /></RadialGradient></Defs>
        <Circle cx={CARD_W / 2} cy={cy} r={md * 1.5} fill={`url(#${id}-glow)`} />
        <Confetti H={H} seed={11} count={34} palette={[LIME, SUN, CORAL, '#FFFFFF', TEAL]} />
        <Hills H={H} c1="#2F8A6C" c2="#1F6B53" c3="#14503E" />
      </Scene>,
      <>
        <Brand right={card.reward ? 'TEST NETWORK' : undefined} />
        <View style={s.center}>
          <View style={{ width: md * 1.5, height: md * 1.7, alignItems: 'center', justifyContent: 'flex-start' }}>
            <Svg width={md * 1.5} height={md * 1.7} viewBox="0 0 150 170">
              <Polygon points="40,98 62,98 52,160 38,146 22,152" fill={CORAL} /><Polygon points="110,98 88,98 98,160 112,146 128,152" fill="#E8604A" />
              <Circle cx={75} cy={64} r={58} fill={SUN} /><Circle cx={75} cy={64} r={48} fill={LIME} /><Circle cx={75} cy={64} r={48} fill="none" stroke="#FFFFFF" strokeOpacity={0.5} strokeWidth={3} />
              <Path d="M50 66 L68 84 L102 46" stroke={FOREST} strokeWidth={11} strokeLinecap="round" strokeLinejoin="round" fill="none" />
            </Svg>
          </View>
          <Text style={s.eyebrowLight}>{card.eyebrow.toUpperCase()}</Text>
          <Text adjustsFontSizeToFit numberOfLines={2} style={s.doneTitle}>{card.title}</Text>
          <Text adjustsFontSizeToFit numberOfLines={1} style={s.bigLime}>{card.big}</Text><Text style={s.subLight}>{card.unit}</Text>
          {card.line ? <Text style={[s.subLight, { marginTop: 6 }]}>{card.line}</Text> : null}
          {card.reward ? <View style={s.rewardPill}><Text style={s.rewardText}>{card.reward}</Text></View> : null}
        </View>
        <Text style={s.footLight}>{card.reward ? 'Test rewards on a test network. No real-world value.' : 'Made with Walk'}</Text>
      </>);
  }

  // campaign invitation
  return frame(CREAM,
    <Svg pointerEvents="none" width={CARD_W} height={story ? 250 : 170} viewBox={`0 0 ${CARD_W} ${story ? 250 : 170}`} style={{ position: 'absolute', left: 0, top: 0 }}>
      <Defs><LinearGradient id={`${id}-band`} x1="0" y1="0" x2="1" y2="1"><Stop offset="0" stopColor="#0E3A2D" /><Stop offset="1" stopColor="#2C7A62" /></LinearGradient></Defs>
      <Rect width={CARD_W} height={story ? 250 : 170} fill={`url(#${id}-band)`} />
      <Circle cx={318} cy={20} r={70} fill={LIME} opacity={0.12} /><Sparkle x={300} y={44} r={7} color={LIME} /><Sparkle x={250} y={18} r={4} color={BUTTER} />
      <Path d={`M0 ${story ? 250 : 170} Q90 ${(story ? 250 : 170) - 22} 180 ${(story ? 250 : 170) - 8} T360 ${(story ? 250 : 170) - 14} L360 ${story ? 250 : 170} Z`} fill={CREAM} />
    </Svg>,
    <>
      <Brand right="TEST NETWORK" />
      <View style={s.heroRow}><CoverArt cover={card.cover} size={50} /><View style={{ flex: 1 }}><Text numberOfLines={1} style={s.eyebrowLight}>YOU&apos;RE INVITED{card.organizer ? ` · ${card.organizer.toUpperCase()}` : ''}</Text><Text numberOfLines={story ? 3 : 2} style={s.campTitle}>{card.title}</Text></View></View>
      <View style={{ flex: 1, paddingTop: story ? 52 : 14 }}>
        <Text style={s.eyebrowDark}>REWARD POOL</Text><Text adjustsFontSizeToFit numberOfLines={1} style={[s.poolBig, story ? null : { fontSize: 42, marginTop: 4 }]}>{card.pool}</Text>
        <View style={s.facts}><View style={s.fact}><Text style={s.factV}>{card.perPerson}</Text><Text style={s.factL}>up to each</Text></View>{card.places ? <View style={s.fact}><Text style={s.factV}>{card.places}</Text><Text style={s.factL}>places</Text></View> : null}</View>
        <Text numberOfLines={story ? 2 : 1} style={s.campLine}>{card.goal}</Text><Text style={s.campLine}>{card.dates}</Text>
        <View style={s.qrRow}><View style={s.qr}><QRCode value={card.link} size={story ? 120 : 62} backgroundColor="#FFFFFF" color={FOREST} /></View><View style={{ flex: 1 }}><Text style={s.join}>Scan to view and join</Text><Text style={s.fine}>Test rewards on a test network. No real-world value.</Text></View></View>
      </View>
    </>);
}

export function cardAlt(card: ShareCard) { return card.kind === 'campaign' ? `Invitation to ${card.title}` : `Walk ${card.kind} card`; }

const s = StyleSheet.create({
  card: { overflow: 'hidden', padding: 22, width: CARD_W },
  sample: { backgroundColor: '#FFFFFF', borderRadius: 6, bottom: 6, color: '#8A1F11', fontSize: 8, fontWeight: '900', left: 6, letterSpacing: 0.6, overflow: 'hidden', paddingHorizontal: 6, paddingVertical: 2, position: 'absolute' },
  top: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }, brand: { fontSize: 26, fontWeight: '900', letterSpacing: -0.8 },
  badge: { backgroundColor: LIME, borderRadius: 8, color: FOREST, fontSize: 9, fontWeight: '900', letterSpacing: 1, overflow: 'hidden', paddingHorizontal: 8, paddingVertical: 4 },
  center: { alignItems: 'center', flex: 1, justifyContent: 'center' },
  eyebrowLight: { color: '#CFE3D8', fontSize: 11, fontWeight: '800', letterSpacing: 1.4, marginTop: 12 }, eyebrowDark: { color: '#4C5B53', fontSize: 11, fontWeight: '900', letterSpacing: 1.6 },
  ringNum: { color: '#FFFFFF', fontSize: 54, fontWeight: '900', letterSpacing: -2, textAlign: 'center' }, ringUnit: { color: LIME, fontSize: 13, fontWeight: '900', letterSpacing: 2.5 },
  headline: { color: '#FFFFFF', fontSize: 26, fontWeight: '900', letterSpacing: -0.6, marginTop: 20, textAlign: 'center' }, subLight: { color: '#CFE3D8', fontSize: 14, fontWeight: '600', textAlign: 'center', marginTop: 4 },
  footLight: { color: '#A9C7B8', fontSize: 11, fontWeight: '700', textAlign: 'center' }, footWhite: { color: '#FFFFFF', fontSize: 11, fontWeight: '800', textAlign: 'center' },
  pill: { backgroundColor: FOREST, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 7 }, pillText: { color: LIME, fontSize: 11, fontWeight: '900', letterSpacing: 1.6 },
  bestNum: { color: FOREST, fontSize: 88, fontWeight: '900', letterSpacing: -4, marginTop: 10, textAlign: 'center', width: '100%' }, bestUnit: { color: FOREST, fontSize: 21, fontWeight: '900' }, dateDark: { color: '#5A4A2A', fontSize: 13, marginTop: 6, fontWeight: '700' },
  flameNum: { color: FOREST, fontSize: 84, fontWeight: '900', letterSpacing: -3, textAlign: 'center' }, streakUnit: { color: '#FFFFFF', fontSize: 26, fontWeight: '900', letterSpacing: -0.5, marginTop: 6 }, streakSub: { color: '#FFF1E6', fontSize: 13, fontWeight: '700' },
  dots: { flexDirection: 'row', gap: 8, marginVertical: 14 }, dot: { borderRadius: 8, height: 15, width: 15 }, dotOn: { backgroundColor: '#FFFFFF' }, dotOff: { backgroundColor: 'rgba(255,255,255,0.35)' },
  weekNum: { color: LIME, fontSize: 60, fontWeight: '900', letterSpacing: -2, width: '100%', textAlign: 'center' }, dayLabel: { color: '#CFE3D8', fontSize: 11, fontWeight: '800', marginTop: 6 }, crown: { color: SUN, fontSize: 15, height: 18 },
  bigLime: { color: LIME, fontSize: 56, fontWeight: '900', letterSpacing: -1.5, marginTop: 4, width: '100%', textAlign: 'center' },
  doneTitle: { color: '#FFFFFF', fontSize: 22, fontWeight: '900', letterSpacing: -0.5, marginTop: 6, textAlign: 'center' },
  rewardPill: { backgroundColor: LIME, borderRadius: 999, marginTop: 12, paddingHorizontal: 16, paddingVertical: 8 }, rewardText: { color: FOREST, fontSize: 13, fontWeight: '900' },
  heroRow: { alignItems: 'center', flexDirection: 'row', gap: 12, marginTop: 14 },
  campTitle: { color: '#FFFFFF', fontSize: 21, fontWeight: '900', letterSpacing: -0.4, lineHeight: 25, marginTop: 3 },
  poolBig: { color: FOREST, fontSize: 52, fontWeight: '900', letterSpacing: -2, marginTop: 10 },
  facts: { flexDirection: 'row', gap: 10, marginTop: 8 }, fact: { backgroundColor: '#FFFFFF', borderColor: colors.border, borderRadius: 14, borderWidth: 1, flex: 1, padding: 10 }, factV: { color: FOREST, fontSize: 16, fontWeight: '900' }, factL: { color: '#4C5B53', fontSize: 10, marginTop: 2 },
  campLine: { color: colors.ink, fontSize: 13, fontWeight: '600', marginTop: 6 },
  qrRow: { alignItems: 'center', flexDirection: 'row', gap: 12, marginTop: 'auto', marginBottom: 6 }, qr: { backgroundColor: '#FFFFFF', borderColor: colors.border, borderRadius: 10, borderWidth: 1, padding: 6 }, join: { color: FOREST, fontSize: 14, fontWeight: '900' }, fine: { color: '#4C5B53', fontSize: 10, lineHeight: 14, marginTop: 4 },
});
