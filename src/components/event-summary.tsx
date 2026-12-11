import { CalendarDays, Footprints, Users } from 'lucide-react-native';
import { StyleSheet, Text, View } from 'react-native';

import { ckbText, goalLine, niceDay, type Lifecycle, type RewardPool, type RewardSummary } from './campaign';
import { colors } from '../theme';

type Detail = { reward_pool?: RewardPool; reward_summary?: RewardSummary; lifecycle?: Lifecycle; target_steps: number; starts_on?: string; ends_on?: string; participant_count?: number; sponsor_name?: string; claim_deadline?: string | null; reward_per_user?: string };

/** The top of a sponsored campaign: what can be won in total, what one person can earn, whether a place is still obtainable, what is required and when. */
export function EventSummary({ detail, joined, organizer = false }: { detail: Detail; joined: boolean; organizer?: boolean }) {
  const p = detail.reward_pool; const life = detail.lifecycle; const sum = detail.reward_summary;
  const pool = p?.known && p.poolShannons ? ckbText(p.poolShannons) : null;
  const left = p?.known && p.places ? `${p.placesLeft ?? 0} of ${p.places} places left` : null;
  const joinLine = organizer ? 'You organise this campaign, so you cannot earn its rewards. Participation, funding and reviews are summarised below.' : joined ? 'You are in. Your progress and next milestone are below.' : life?.canJoin ? (left ? `Joining is open · ${left}` : 'Joining is open') : (life?.joinNote ?? '');
  return <View style={s.wrap}>
    <View style={s.poolRow}>
      <View style={{ flexGrow: 1, flexShrink: 1 }}><Text style={s.label}>TOTAL REWARDS TO WIN</Text><Text adjustsFontSizeToFit numberOfLines={1} style={s.pool}>{pool ?? ckbText(detail.reward_per_user ?? '0')}</Text></View>
      <View style={s.earn}><Text style={s.label}>{organizer ? 'EACH PERSON CAN EARN' : 'YOU CAN EARN'}</Text><Text style={s.earnValue}>{sum ? `up to ${ckbText(sum.maxPerPerson)}` : ckbText(detail.reward_per_user ?? '0')}</Text></View>
    </View>
    {joinLine ? <Text style={[s.join, !joined && life && !life.canJoin ? s.joinClosed : null]}>{joinLine}</Text> : null}
    <View style={s.grid}>
      <View style={s.cell}><Footprints color={colors.forest} size={15} /><Text style={s.cellText}>{goalLine(sum, detail.target_steps)}{sum?.kind === 'milestones' ? (sum.cumulative ? ' · each pays' : ' · highest pays') : ''}</Text></View>
      <View style={s.cell}><CalendarDays color={colors.forest} size={15} /><Text style={s.cellText}>{detail.starts_on && detail.ends_on ? `${niceDay(detail.starts_on)} – ${niceDay(detail.ends_on)}` : 'Dates to be confirmed'}</Text></View>
      <View style={s.cell}><Users color={colors.forest} size={15} /><Text style={s.cellText}>{detail.participant_count ?? 0} joined{left ? ` · ${left}` : ''}</Text></View>
    </View>
    <Text style={s.fine}>Test network rewards, with no real-world value.{detail.claim_deadline ? ` Claim by ${niceDay(detail.claim_deadline)}.` : ''}</Text>
  </View>;
}

const s = StyleSheet.create({
  wrap: { backgroundColor: '#FFFEFA', borderColor: colors.border, borderRadius: 18, borderWidth: 1, marginTop: 14, padding: 16 },
  poolRow: { alignItems: 'flex-end', flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  label: { color: colors.muted, fontSize: 10, fontWeight: '900', letterSpacing: 1 },
  pool: { color: colors.forest, fontSize: 32, fontWeight: '900', letterSpacing: -1, marginTop: 2 },
  earn: { alignItems: 'flex-start', flexShrink: 1 }, earnValue: { color: colors.moss, fontSize: 15, fontWeight: '900', marginTop: 4 },
  join: { backgroundColor: '#EAF0D7', borderRadius: 10, color: colors.forest, fontSize: 12, fontWeight: '800', marginTop: 12, overflow: 'hidden', padding: 10 },
  joinClosed: { backgroundColor: colors.sand, color: colors.ink },
  grid: { gap: 9, marginTop: 14 }, cell: { alignItems: 'flex-start', flexDirection: 'row', gap: 9 }, cellText: { color: colors.ink, flex: 1, fontSize: 13, lineHeight: 18 },
  fine: { color: colors.muted, fontSize: 11, lineHeight: 16, marginTop: 12 },
});
