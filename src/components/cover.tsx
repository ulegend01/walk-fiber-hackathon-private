import { Briefcase, Footprints, Gift, HeartPulse, Trophy, Users } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors } from '../theme';

/** Built-in campaign cover artwork. Presentation only: a cover never changes rewards, places or funding. Keys match the server. */
export const COVERS = {
  walking: { label: 'Walking and outdoors', bg: '#2C5A49', fg: '#DDF58A', Icon: Footprints },
  community: { label: 'Community event', bg: '#1F4E79', fg: '#CFE6FF', Icon: Users },
  milestones: { label: 'Milestone challenge', bg: '#F0D9A3', fg: '#5C3D08', Icon: Trophy },
  workplace: { label: 'Workplace wellness', bg: '#B7D7D9', fg: '#0F4C55', Icon: Briefcase },
  personal: { label: 'Personal fitness', bg: '#D9CCF0', fg: '#3E2A6B', Icon: HeartPulse },
  sponsored: { label: 'Sponsored rewards', bg: '#F3B38C', fg: '#7A3B14', Icon: Gift },
} as const;
export type CoverKey = keyof typeof COVERS;
export const COVER_KEYS = Object.keys(COVERS) as CoverKey[];
export const coverOf = (key?: string | null) => COVERS[(key as CoverKey)] ?? COVERS.sponsored;

export function CoverArt({ cover, size = 56 }: { cover?: string | null; size?: number }) {
  const art = coverOf(cover); const Icon = art.Icon;
  return <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[styles.box, { backgroundColor: art.bg, borderRadius: size * 0.3, height: size, width: size }]}><Icon color={art.fg} size={size * 0.5} /></View>;
}

export function CoverPicker({ value, onChange }: { value: string; onChange: (key: CoverKey) => void }) {
  return <View style={styles.row}>{COVER_KEYS.map(key => {
    const art = COVERS[key]; const on = key === value;
    return <Pressable key={key} accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={art.label} onPress={() => onChange(key)} style={[styles.pick, on && styles.pickOn]}><CoverArt cover={key} size={44} /><Text numberOfLines={2} style={styles.pickText}>{art.label}</Text></Pressable>;
  })}</View>;
}

const styles = StyleSheet.create({
  box: { alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  pick: { alignItems: 'center', borderColor: colors.border, borderRadius: 14, borderWidth: 1.5, gap: 6, minHeight: 48, padding: 8, width: '30%' },
  pickOn: { backgroundColor: '#EAF0D7', borderColor: colors.forest },
  pickText: { color: colors.ink, fontSize: 11, fontWeight: '700', textAlign: 'center' },
});
