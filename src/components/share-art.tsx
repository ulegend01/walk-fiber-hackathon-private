import { StyleSheet, Text, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import Svg, { Circle, Defs, G, LinearGradient, Path, Polygon, Rect, Stop } from 'react-native-svg';

import { CoverArt } from './cover';
import { colors } from '../theme';

/**
 * Walk share artwork. One achievement, four ways to say it: BOLD (athletic editorial), MINIMAL (quiet and premium), PLAYFUL (bright stickers)
 * and OVERLAY (transparent stats to lay over your own photo). The hero figure is always the largest thing on a card and nothing is placed on top of text.
 * Cards carry no balance, e-mail or health history beyond the one figure the person chose to share. Only the campaign invitation carries a QR code.
 */
export type ShareFormat = 'post' | 'story';
export type ShareStyle = 'bold' | 'minimal' | 'playful' | 'overlay';
export const SHARE_STYLES: { key: ShareStyle; label: string }[] = [{ key: 'bold', label: 'Bold' }, { key: 'minimal', label: 'Minimal' }, { key: 'playful', label: 'Playful' }, { key: 'overlay', label: 'On my photo' }];
export type ShareCard =
  | { kind: 'daily'; steps: number; goal: number; dateLabel: string }
  | { kind: 'best'; steps: number; dateLabel: string }
  | { kind: 'streak'; days: number; goal: number; recent: boolean[] }
  | { kind: 'week'; days: { label: string; steps: number }[]; goal: number; rangeLabel: string }
  | { kind: 'done'; variant?: 'challenge' | 'milestone' | 'reward'; eyebrow: string; title: string; big: string; unit: string; line?: string; reward?: string }
  | { kind: 'achievement'; title: string; body: string; dateLabel?: string }
  | { kind: 'invite'; link: string }
  | { kind: 'campaign'; cover?: string | null; title: string; organizer?: string | null; pool: string; perPerson: string; places?: string | null; goal: string; dates: string; status: string; link: string };

export const CARD_W = 360;
export const cardHeight = (format: ShareFormat) => (format === 'story' ? 640 : 450);
const n = (v: number) => v.toLocaleString('en-US');
const FOREST = colors.forest; const LIME = colors.lime; const CREAM = '#F6F3EA';

type Tone = { a: string; b: string; c: string };
const TONES = {
  daily: { a: '#143D2F', b: '#DDF58A', c: '#8EE6C0' }, best: { a: '#4A1F0B', b: '#FFB86B', c: '#FF9A66' }, streak: { a: '#5A1A12', b: '#FF8A5B', c: '#FFC94D' },
  week: { a: '#0F3B47', b: '#7FE0E8', c: '#7BC8F5' }, challenge: { a: '#2B1E5A', b: '#C9B6FF', c: '#B79CFF' }, milestone: { a: '#12385A', b: '#8CCBFF', c: '#6FB6FF' }, reward: { a: '#4F3305', b: '#FFD25E', c: '#FFE08A' }, achievement: { a: '#3A1650', b: '#FF9ED2', c: '#FFB8DE' },
} satisfies Record<string, Tone>;
type Glyph = 'star' | 'ring' | 'peak' | 'flame' | 'bars' | 'flag' | 'ladder' | 'coin';
type Bar = { label: string; steps: number; on: boolean };
type Hero = { tone: Tone; glyph: Glyph; eyebrow: string; big: string; unit: string; caption?: string; foot?: string; pct?: number; bars?: Bar[]; goalFrac?: number; dots?: boolean[]; dotsLabel?: string; testnet?: boolean };

function toHero(card: Exclude<ShareCard, { kind: 'campaign' | 'invite' }>): Hero {
  if (card.kind === 'achievement') return { tone: TONES.achievement, glyph: 'star', eyebrow: 'Achievement unlocked', big: card.title, unit: card.body, caption: card.dateLabel, foot: 'One of Walk’s achievements' };
  if (card.kind === 'daily') { const pct = card.steps / Math.max(1, card.goal); const hit = pct >= 1; return { tone: TONES.daily, glyph: 'ring', pct, eyebrow: hit ? 'Goal reached' : 'Today', big: n(card.steps), unit: 'steps', caption: hit ? (pct >= 3 ? `${pct.toFixed(1)}× my daily goal` : 'Daily goal smashed') : `${Math.round(pct * 100)}% of my daily goal`, foot: `${card.dateLabel} · goal ${n(card.goal)}` }; }
  if (card.kind === 'best') return { tone: TONES.best, glyph: 'peak', eyebrow: 'New personal best', big: n(card.steps), unit: 'steps in one day', caption: 'My biggest day yet', foot: card.dateLabel };
  if (card.kind === 'streak') return { tone: TONES.streak, glyph: 'flame', eyebrow: 'Goal streak', big: String(card.days), unit: card.days === 1 ? 'day in a row' : 'days in a row', caption: `Goal: ${n(card.goal)} steps a day`, dots: card.recent, dotsLabel: 'Last 7 days · filled = goal reached' };
  if (card.kind === 'week') {
    const total = card.days.reduce((a, d) => a + d.steps, 0); const hits = card.days.filter(d => d.steps >= card.goal).length; const top = Math.max(...card.days.map(d => d.steps), 1, card.goal);
    return { tone: TONES.week, glyph: 'bars', eyebrow: 'My week', big: n(total), unit: 'steps this week', caption: `Goal reached ${hits} of ${card.days.length} days`, foot: card.rangeLabel, bars: card.days.map(d => ({ label: d.label, steps: d.steps / top, on: d.steps >= card.goal })), goalFrac: card.goal / top };
  }
  const v = card.variant ?? 'challenge';
  return { tone: TONES[v], glyph: v === 'challenge' ? 'flag' : v === 'milestone' ? 'ladder' : 'coin', eyebrow: card.eyebrow, big: card.big, unit: card.unit, caption: card.title, foot: card.line, testnet: Boolean(card.reward) || v === 'reward' };
}

function Star({ x, y, r, color, o = 1 }: { x: number; y: number; r: number; color: string; o?: number }) {
  return <Path opacity={o} fill={color} d={`M${x} ${y - r} Q${x} ${y} ${x + r} ${y} Q${x} ${y} ${x} ${y + r} Q${x} ${y} ${x - r} ${y} Q${x} ${y} ${x} ${y - r}Z`} />;
}

/** The one drawing that tells the story of the card. `line` draws it as fine strokes, otherwise as solid shapes. */
function GlyphArt({ g, size, main, accent, line, pct = 1, bars }: { g: Glyph; size: number; main: string; accent: string; line?: boolean; pct?: number; bars?: Bar[] }) {
  const sw = line ? 2 : 0; const fill = (c: string) => (line ? 'none' : c); const stroke = line ? main : undefined;
  const common = { fill: fill(main), stroke, strokeWidth: sw, strokeLinejoin: 'round' as const, strokeLinecap: 'round' as const };
  return <Svg width={size} height={size} viewBox="0 0 100 100">
    {g === 'star' ? <><Polygon {...common} points="50,4 61,35 94,35 67,55 77,88 50,68 23,88 33,55 6,35 39,35" />{line ? null : <Circle cx={50} cy={50} r={11} fill={accent} />}</> : null}
    {g === 'ring' ? <><Circle cx={50} cy={50} r={38} fill="none" stroke={main} strokeOpacity={0.25} strokeWidth={line ? 2 : 12} /><Circle cx={50} cy={50} r={38} fill="none" stroke={accent} strokeWidth={line ? 3 : 12} strokeLinecap="round" strokeDasharray={`${238.7 * Math.min(1, Math.max(0.04, pct))} 239`} transform="rotate(-90 50 50)" /></> : null}
    {g === 'peak' ? <><Path {...common} d="M4 88 L36 38 L52 62 L68 24 L96 88Z" /><Path d="M68 24 L68 6" stroke={accent} strokeWidth={3} strokeLinecap="round" /><Path fill={accent} d="M68 6 L88 12 L68 19Z" /></> : null}
    {g === 'flame' ? <><Path {...common} d="M50 4 C58 24 82 38 82 66 C82 86 68 96 50 96 C32 96 18 86 18 66 C18 50 30 44 35 30 C41 38 45 43 48 43 C51 30 45 18 50 4Z" />{line ? null : <Path fill={accent} d="M50 40 C56 54 68 60 68 72 C68 82 60 88 50 88 C40 88 32 82 32 72 C32 64 38 60 41 54 C45 59 48 62 50 62 C52 54 48 48 50 40Z" />}</> : null}
    {g === 'bars' ? <G>{(bars ?? []).map((b, i) => <Rect key={i} x={6 + i * 13} y={92 - Math.max(6, b.steps * 80)} width={9} height={Math.max(6, b.steps * 80)} rx={3} fill={b.on ? accent : main} fillOpacity={b.on ? 1 : 0.45} />)}</G> : null}
    {g === 'flag' ? <><Path d="M22 94 L22 8" stroke={main} strokeWidth={line ? 2 : 5} strokeLinecap="round" />{[0, 1, 2, 3].map(r => [0, 1, 2, 3].map(c => (r + c) % 2 === 0 ? <Rect key={`${r}${c}`} x={22 + c * 17} y={10 + r * 14} width={17} height={14} fill={line ? 'none' : main} stroke={line ? main : undefined} strokeWidth={1.5} /> : <Rect key={`${r}${c}`} x={22 + c * 17} y={10 + r * 14} width={17} height={14} fill={line ? 'none' : accent} stroke={line ? main : undefined} strokeWidth={1.5} />))}</> : null}
    {g === 'ladder' ? <><Path {...common} d="M6 94 L6 74 L28 74 L28 56 L50 56 L50 38 L72 38 L72 20 L94 20 L94 94Z" /><Circle cx={61} cy={26} r={8} fill={accent} /><Path d="M61 14 L61 8" stroke={accent} strokeWidth={3} strokeLinecap="round" /></> : null}
    {g === 'coin' ? <><Circle cx={50} cy={58} r={34} {...common} /><Circle cx={50} cy={58} r={24} fill="none" stroke={accent} strokeWidth={line ? 2 : 4} /><Path d="M50 44 L50 72 M42 51 L58 51 M42 65 L58 65" stroke={accent} strokeWidth={line ? 2 : 3.5} strokeLinecap="round" /><Star x={82} y={20} r={12} color={accent} /><Star x={16} y={30} r={7} color={accent} /></> : null}
  </Svg>;
}

function Dots({ on, onColor, offColor, round }: { on: boolean[]; onColor: string; offColor: string; round?: boolean }) {
  return <View style={{ flexDirection: 'row', gap: 7 }}>{on.map((v, i) => <View key={i} style={{ width: 16, height: 16, borderRadius: round ? 8 : 4, backgroundColor: v ? onColor : offColor }} />)}</View>;
}
function BarsRow({ bars, h, on, off, label, goalFrac, goalColor }: { bars: Bar[]; h: number; on: string; off: string; label: string; goalFrac?: number; goalColor?: string }) {
  return <View style={{ height: h + 20, flexDirection: 'row', alignItems: 'flex-end', gap: 7, width: '100%' }}>
    {bars.map((b, i) => <View key={i} style={{ flex: 1, alignItems: 'center' }}><View style={{ width: '100%', height: Math.max(7, b.steps * h), borderRadius: 7, backgroundColor: b.on ? on : off }} /><Text style={{ color: label, fontSize: 10, fontWeight: '800', marginTop: 5 }}>{b.label}</Text></View>)}
    {goalFrac ? <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: 20 + goalFrac * h, borderTopWidth: 1, borderStyle: 'dashed', borderColor: goalColor ?? label }} /> : null}
  </View>;
}

function BoldCard({ h, H, story }: { h: Hero; H: number; story: boolean }) {
  const t = h.tone; const gs = story ? 170 : 150;
  return <View style={[s.fill, { backgroundColor: t.a }]}>
    <Svg pointerEvents="none" width={CARD_W} height={H} style={StyleSheet.absoluteFill}>
      <Polygon points={`${CARD_W * 0.55},0 ${CARD_W},0 ${CARD_W},${H * 0.62} ${CARD_W * 0.2},${H}  ${CARD_W * 0.02},${H}`} fill={t.b} opacity={0.1} />
      <Polygon points={`0,${H * 0.9} ${CARD_W},${H * 0.7} ${CARD_W},${H} 0,${H}`} fill={t.b} opacity={0.14} />
    </Svg>
    <View style={s.row}><Text style={[s.wordmark, { color: t.b }]}>walk.</Text>{h.testnet ? <Text style={[s.chip, { backgroundColor: t.b, color: t.a }]}>TEST NETWORK</Text> : null}</View>
    <View style={{ flex: 1, justifyContent: 'center' }}>
      <Text style={[s.tag, { backgroundColor: t.b, color: t.a }]}>{h.eyebrow.toUpperCase()}</Text>
      <Text adjustsFontSizeToFit numberOfLines={1} style={[s.boldNum, { color: t.b, fontSize: (story ? 120 : 104) * (h.big.length <= 2 ? 1.5 : h.big.length === 3 ? 1.25 : h.big.length <= 8 ? 1 : 0.6) }]}>{h.big}</Text>
      <Text adjustsFontSizeToFit numberOfLines={2} style={[s.boldUnit, { width: h.bars ? '100%' : '60%' }]}>{h.unit.toUpperCase()}</Text>
      <View style={[s.rule, { backgroundColor: t.b }]} />
      {h.caption ? <Text adjustsFontSizeToFit numberOfLines={2} style={[s.boldCaption, { width: h.bars ? '100%' : '64%' }]}>{h.caption}</Text> : null}
      {h.dots ? <View style={{ marginTop: 12 }}><Dots on={h.dots} onColor={t.b} offColor="rgba(255,255,255,0.25)" /><Text style={s.dotsLabel}>{h.dotsLabel}</Text></View> : null}
      {h.bars ? <View style={{ marginTop: 14 }}><BarsRow bars={h.bars} h={story ? 150 : 84} on={t.b} off="rgba(255,255,255,0.35)" label="#BCD3DA" goalFrac={h.goalFrac} goalColor="#FFFFFF" /></View> : null}
    </View>
    {!h.bars ? <View style={{ position: 'absolute', right: 14, bottom: 34, opacity: 0.95 }}><GlyphArt g={h.glyph} size={gs} main={t.b} accent="#FFFFFF" pct={h.pct} /></View> : null}
    {h.foot ? <Text style={s.boldFoot}>{h.foot.toUpperCase()}</Text> : null}
  </View>;
}

function MinimalCard({ h, story }: { h: Hero; story: boolean }) {
  const t = h.tone;
  return <View style={[s.fill, { backgroundColor: CREAM }]}>
    <View style={s.row}><Text style={[s.miniLabel, { color: t.a }]}>{h.eyebrow.toUpperCase()}</Text><Text style={s.miniMark}>walk.</Text></View>
    <View style={{ height: 1, backgroundColor: t.a, opacity: 0.25, marginTop: 14 }} />
    <View style={{ flex: 1, justifyContent: 'center' }}>
      <Text adjustsFontSizeToFit numberOfLines={1} style={[s.miniNum, { color: t.a, fontSize: story ? 112 : 96 }]}>{h.big}</Text>
      <Text style={s.miniUnit}>{h.unit.toUpperCase()}</Text>
      {h.caption ? <Text adjustsFontSizeToFit numberOfLines={2} style={[s.miniCaption, { width: h.bars ? '100%' : '66%' }]}>{h.caption}</Text> : null}
      {h.dots ? <View style={{ marginTop: 16 }}><Dots on={h.dots} onColor={t.a} offColor={`${t.a}33`} round /><Text style={s.miniDots}>{h.dotsLabel}</Text></View> : null}
      {h.bars ? <View style={{ marginTop: 18 }}><BarsRow bars={h.bars} h={story ? 150 : 84} on={t.a} off={`${t.a}40`} label="#6B6F66" goalFrac={h.goalFrac} goalColor="#8A8F85" /></View> : null}
    </View>
    {!h.bars ? <View style={{ position: 'absolute', right: 22, bottom: 40 }}><GlyphArt g={h.glyph} size={story ? 130 : 100} main={t.a} accent={t.a} line pct={h.pct} /></View> : null}
    <View style={s.row}><Text style={s.miniFoot}>{h.foot ?? ''}</Text></View>
  </View>;
}

function PlayfulCard({ h, H, story }: { h: Hero; H: number; story: boolean }) {
  const t = h.tone;
  return <View style={[s.fill, { backgroundColor: t.c }]}>
    <Svg pointerEvents="none" width={CARD_W} height={H} style={StyleSheet.absoluteFill}>
      <Circle cx={CARD_W - 20} cy={30} r={96} fill={t.b} /><Circle cx={30} cy={H - 40} r={80} fill="#FFFFFF" opacity={0.35} />
      <Star x={40} y={H * 0.22} r={11} color="#FFFFFF" /><Star x={CARD_W - 44} y={H * 0.52} r={9} color={t.a} /><Star x={CARD_W * 0.5} y={H - 24} r={7} color="#FFFFFF" />
    </Svg>
    <View style={s.row}><Text style={[s.wordmark, { color: t.a }]}>walk.</Text>{h.testnet ? <Text style={[s.chip, { backgroundColor: t.a, color: '#FFFFFF' }]}>TEST NETWORK</Text> : null}</View>
    <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
      <Text style={[s.pillTag, { backgroundColor: t.a, color: '#FFFFFF', transform: [{ rotate: '-3deg' }] }]}>{h.eyebrow}!</Text>
      <View style={{ marginTop: 14, width: '92%' }}>
        <View style={[s.stickerShadow, { backgroundColor: t.a }]} />
        <View style={[s.sticker, { transform: [{ rotate: '-2deg' }] }]}>
          <Text adjustsFontSizeToFit numberOfLines={1} style={[s.playNum, { color: t.a, fontSize: story ? 84 : 72 }]}>{h.big}</Text>
          <Text style={[s.playUnit, { color: t.a }]}>{h.unit}</Text>
        </View>
      </View>
      {h.caption ? <Text adjustsFontSizeToFit numberOfLines={2} style={[s.playCaption, { color: t.a }]}>{h.caption}</Text> : null}
      {h.dots ? <View style={{ marginTop: 12, alignItems: 'center' }}><Dots on={h.dots} onColor={t.a} offColor="rgba(255,255,255,0.7)" round /><Text style={[s.dotsLabel, { color: t.a }]}>{h.dotsLabel}</Text></View> : null}
      {h.bars ? <View style={{ marginTop: 12, width: '100%' }}><BarsRow bars={h.bars} h={story ? 120 : 64} on={t.a} off="rgba(255,255,255,0.8)" label={t.a} /></View> : null}
      {!h.bars ? <View style={{ marginTop: 6 }}><GlyphArt g={h.glyph} size={story ? 130 : 84} main={t.a} accent="#FFFFFF" pct={h.pct} /></View> : null}
    </View>
    {h.foot ? <Text style={[s.playFoot, { color: t.a }]}>{h.foot}</Text> : null}
  </View>;
}

function OverlayCard({ h, story }: { h: Hero; story: boolean }) {
  return <View style={[s.fill, { backgroundColor: 'transparent', justifyContent: 'flex-end' }]}>
    <View style={{ position: 'absolute', right: 22, top: 22 }}><GlyphArt g={h.glyph} size={story ? 84 : 64} main="#FFFFFF" accent="#FFFFFF" line pct={h.pct} bars={h.bars} /></View>
    <Text style={[s.ovEyebrow, s.shadow]}>{h.eyebrow.toUpperCase()}</Text>
    <Text adjustsFontSizeToFit numberOfLines={1} style={[s.ovNum, s.shadow, { fontSize: story ? 104 : 92 }]}>{h.big}</Text>
    <Text style={[s.ovUnit, s.shadow]}>{h.unit.toUpperCase()}</Text>
    {h.caption ? <Text numberOfLines={2} style={[s.ovCaption, s.shadow]}>{h.caption}</Text> : null}
    {h.dots ? <View style={{ marginTop: 10 }}><Dots on={h.dots} onColor="#FFFFFF" offColor="rgba(255,255,255,0.3)" round /></View> : null}
    <View style={[s.row, { marginTop: 14 }]}><Text style={[s.ovMark, s.shadow]}>walk.</Text>{h.testnet ? <Text style={[s.ovFine, s.shadow]}>Test network reward</Text> : h.foot ? <Text style={[s.ovFine, s.shadow]}>{h.foot}</Text> : null}</View>
  </View>;
}

function InviteCard({ card, story, sample }: { card: Extract<ShareCard, { kind: 'invite' }>; story: boolean; sample?: boolean }) {
  return <View style={[s.fill, { backgroundColor: CREAM, padding: 0 }]}>
    <View style={{ backgroundColor: '#0E3A2D', padding: 22, paddingBottom: 22 }}>
      <View style={s.row}><Text style={[s.wordmark, { color: LIME }]}>walk.</Text><Text style={[s.chip, { backgroundColor: LIME, color: FOREST }]}>TEST NETWORK</Text></View>
      <Text style={[s.campTitle, { fontSize: story ? 34 : 28, lineHeight: story ? 38 : 32, marginTop: 18 }]}>Walk with me.</Text>
      <Text style={s.by}>Count your steps. Join challenges. Earn test-network rewards.</Text>
    </View>
    <View style={{ flex: 1, paddingHorizontal: 22, paddingTop: 16, paddingBottom: 16 + (sample ? 18 : 0) }}>
      <Text style={s.poolLabel}>FREE ANDROID APP</Text>
      <Text style={[s.campLine, { fontSize: 15, marginTop: 6 }]}>Uses your phone’s step count from Health Connect. Nothing is shared unless you choose.</Text>
      <View style={[s.qrRow, { marginTop: 'auto' }]}><View style={s.qr}><QRCode value={card.link} size={story ? 130 : 78} backgroundColor="#FFFFFF" color={FOREST} /></View><View style={{ flex: 1 }}><Text style={s.join}>Scan to get Walk</Text><Text style={s.fine}>Test network rewards. No real-world value.</Text></View></View>
    </View>
  </View>;
}

function CampaignCard({ card, story, sample }: { card: Extract<ShareCard, { kind: 'campaign' }>; story: boolean; sample?: boolean }) {
  return <View style={[s.fill, { backgroundColor: CREAM, padding: 0 }]}>
    <View style={{ backgroundColor: '#0E3A2D', padding: story ? 22 : 18, paddingBottom: story ? 18 : 14 }}>
      <View style={s.row}><Text style={[s.wordmark, { color: LIME }]}>walk.</Text><Text style={[s.chip, { backgroundColor: LIME, color: FOREST }]}>TEST NETWORK</Text></View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: story ? 14 : 8 }}>
        <CoverArt cover={card.cover} size={50} />
        <View style={{ flex: 1 }}>
          <Text style={s.invite}>YOU&apos;RE INVITED</Text>{card.organizer ? <Text numberOfLines={story ? 2 : 1} style={s.by}>by {card.organizer}</Text> : null}
          <Text adjustsFontSizeToFit minimumFontScale={0.6} numberOfLines={story ? 4 : 2} style={[s.campTitle, { fontSize: story ? 24 : 20 }]}>{card.title}</Text>
        </View>
      </View>
    </View>
    <View style={{ flex: 1, paddingHorizontal: 22, paddingTop: story ? 14 : 10, paddingBottom: (story ? 16 : 14) + (sample ? 18 : 0) }}>
      <Text style={s.poolLabel}>REWARD POOL</Text>
      <Text adjustsFontSizeToFit numberOfLines={1} style={[s.poolBig, { fontSize: story ? 52 : 38 }]}>{card.pool}</Text>
      <View style={[s.facts, !story && { marginTop: 4 }]}><View style={[s.fact, !story && { padding: 7 }]}><Text adjustsFontSizeToFit numberOfLines={1} style={s.factV}>{card.perPerson}</Text><Text style={s.factL}>up to each</Text></View>{card.places ? <View style={[s.fact, !story && { padding: 7 }]}><Text adjustsFontSizeToFit numberOfLines={1} style={s.factV}>{card.places}</Text><Text style={s.factL}>places</Text></View> : null}</View>
      <Text adjustsFontSizeToFit minimumFontScale={0.8} numberOfLines={story ? 2 : 1} style={[s.campLine, !story && { fontSize: 12, marginTop: 4 }]}>{card.goal}</Text><Text style={[s.campLine, !story && { marginTop: 2 }]}>{card.dates}</Text>
      <View style={s.qrRow}><View style={s.qr}><QRCode value={card.link} size={story ? 118 : 64} backgroundColor="#FFFFFF" color={FOREST} /></View><View style={{ flex: 1 }}><Text style={s.join}>Scan to view and join</Text><Text style={s.fine}>Test network rewards. No real-world value.</Text></View></View>
    </View>
  </View>;
}

export function ShareArt({ card, format = 'post', style = 'bold', sample = false }: { card: ShareCard; format?: ShareFormat; style?: ShareStyle; sample?: boolean }) {
  const H = cardHeight(format); const story = format === 'story';
  const plain = card.kind === 'campaign' || card.kind === 'invite'; const overlay = !plain && style === 'overlay'; const hero = card.kind === 'campaign' || card.kind === 'invite' ? null : toHero(card);
  return <View collapsable={false} style={{ width: CARD_W, height: H, backgroundColor: overlay ? 'transparent' : CREAM }}>
    {card.kind === 'invite' ? <InviteCard card={card} story={story} sample={sample} /> : card.kind === 'campaign' ? <CampaignCard card={card} story={story} sample={sample} />
      : style === 'minimal' ? <MinimalCard h={hero!} story={story} /> : style === 'playful' ? <PlayfulCard h={hero!} H={H} story={story} /> : style === 'overlay' ? <OverlayCard h={hero!} story={story} /> : <BoldCard h={hero!} H={H} story={story} />}
    {sample ? <Text style={s.sample}>ILLUSTRATIVE SAMPLE · NOT REAL DATA</Text> : null}
  </View>;
}

export function cardAlt(card: ShareCard) { return card.kind === 'invite' ? 'Invitation to Walk' : card.kind === 'campaign' ? `Invitation to ${card.title}` : `Walk ${card.kind} card`; }
void Defs; void LinearGradient; void Stop;

const s = StyleSheet.create({
  fill: { flex: 1, padding: 22 }, row: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  sample: { backgroundColor: '#FFFFFF', borderRadius: 6, bottom: 5, color: '#8A1F11', fontSize: 8, fontWeight: '900', left: 6, letterSpacing: 0.6, overflow: 'hidden', paddingHorizontal: 6, paddingVertical: 2, position: 'absolute' },
  wordmark: { fontSize: 26, fontWeight: '900', letterSpacing: -0.8 }, chip: { borderRadius: 8, fontSize: 9, fontWeight: '900', letterSpacing: 1, overflow: 'hidden', paddingHorizontal: 8, paddingVertical: 4 },
  tag: { alignSelf: 'flex-start', fontSize: 12, fontWeight: '900', letterSpacing: 1.5, overflow: 'hidden', paddingHorizontal: 10, paddingVertical: 5, transform: [{ skewX: '-8deg' }] },
  boldNum: { fontWeight: '900', letterSpacing: -5, marginTop: 6, paddingLeft: 10, width: '100%', transform: [{ skewX: '-9deg' }] }, boldUnit: { color: '#FFFFFF', fontSize: 17, fontStyle: 'italic', fontWeight: '900', letterSpacing: 3 },
  rule: { height: 5, marginVertical: 12, width: 64 }, boldCaption: { color: '#FFFFFF', fontSize: 20, fontWeight: '800', lineHeight: 24 }, boldFoot: { color: '#BCD3DA', fontSize: 10, fontWeight: '800', letterSpacing: 1.4, maxWidth: '60%' },
  dotsLabel: { color: '#D8E6DE', fontSize: 10, fontWeight: '700', marginTop: 6 },
  miniLabel: { fontSize: 11, fontWeight: '800', letterSpacing: 2.5 }, miniMark: { color: FOREST, fontSize: 20, fontWeight: '900', letterSpacing: -0.6 },
  miniNum: { fontWeight: '300', letterSpacing: -4, width: '100%' }, miniUnit: { color: '#6B6F66', fontSize: 12, fontWeight: '700', letterSpacing: 3.5, marginTop: 2 }, miniCaption: { color: '#2B332E', fontSize: 17, fontWeight: '400', lineHeight: 23, marginTop: 18 }, miniDots: { color: '#6B6F66', fontSize: 10, marginTop: 8 }, miniFoot: { color: '#6B6F66', fontSize: 11, letterSpacing: 0.4 },
  pillTag: { borderRadius: 999, fontSize: 15, fontWeight: '900', overflow: 'hidden', paddingHorizontal: 16, paddingVertical: 7 },
  stickerShadow: { borderRadius: 22, bottom: -6, left: 6, position: 'absolute', right: -6, top: 6 }, sticker: { alignItems: 'center', backgroundColor: '#FFFFFF', borderColor: '#101010', borderRadius: 22, borderWidth: 3, paddingHorizontal: 12, paddingVertical: 10 },
  playNum: { fontWeight: '900', letterSpacing: -2, width: '100%', textAlign: 'center' }, playUnit: { fontSize: 15, fontWeight: '900' }, playCaption: { fontSize: 20, fontWeight: '900', marginTop: 14, textAlign: 'center' }, playFoot: { fontSize: 11, fontWeight: '800', textAlign: 'center' },
  shadow: { textShadowColor: 'rgba(0,0,0,0.55)', textShadowOffset: { width: 0, height: 2 }, textShadowRadius: 8 },
  ovEyebrow: { color: '#FFFFFF', fontSize: 12, fontWeight: '800', letterSpacing: 2.5 }, ovNum: { color: '#FFFFFF', fontWeight: '900', letterSpacing: -4, width: '100%' }, ovUnit: { color: '#FFFFFF', fontSize: 14, fontWeight: '800', letterSpacing: 3 }, ovCaption: { color: '#FFFFFF', fontSize: 16, fontWeight: '600', marginTop: 6 }, ovMark: { color: LIME, fontSize: 22, fontWeight: '900' }, ovFine: { color: '#FFFFFF', fontSize: 10, fontWeight: '700' },
  by: { color: '#CFE3D8', fontSize: 11, fontWeight: '600', marginTop: 1 }, invite: { color: '#CFE3D8', fontSize: 11, fontWeight: '800', letterSpacing: 1.2 }, campTitle: { color: '#FFFFFF', fontWeight: '900', letterSpacing: -0.4, lineHeight: 26, marginTop: 3 },
  poolLabel: { color: '#33423A', fontSize: 11, fontWeight: '900', letterSpacing: 1.8 }, poolBig: { color: FOREST, fontWeight: '900', letterSpacing: -1.5, marginTop: 2 },
  facts: { flexDirection: 'row', gap: 10, marginTop: 8 }, fact: { backgroundColor: '#FFFFFF', borderColor: colors.border, borderRadius: 14, borderWidth: 1, flex: 1, padding: 10 }, factV: { color: FOREST, fontSize: 16, fontWeight: '900' }, factL: { color: '#4C5B53', fontSize: 10, marginTop: 2 },
  campLine: { color: colors.ink, fontSize: 13, fontWeight: '600', marginTop: 6 },
  qrRow: { alignItems: 'center', flexDirection: 'row', gap: 12, marginTop: 'auto' }, qr: { backgroundColor: '#FFFFFF', borderColor: colors.border, borderRadius: 10, borderWidth: 1, padding: 6 }, join: { color: FOREST, fontSize: 14, fontWeight: '900' }, fine: { color: '#4C5B53', fontSize: 10, lineHeight: 14, marginTop: 4 },
});
