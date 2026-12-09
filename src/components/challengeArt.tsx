import { Building2, Moon, Mountain, Sunrise, TreePine, Waves } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';

export const ART = {
  sunrise: { label: 'Sunrise', bg: '#F3B38C', fg: '#7A3B14', Icon: Sunrise },
  forest: { label: 'Forest', bg: '#2C5A49', fg: '#DDF58A', Icon: TreePine },
  city: { label: 'City', bg: '#D9DED5', fg: '#153D30', Icon: Building2 },
  summit: { label: 'Summit', bg: '#153D30', fg: '#DDF58A', Icon: Mountain },
  ocean: { label: 'Ocean', bg: '#B7D7D9', fg: '#0F4C55', Icon: Waves },
  night: { label: 'Night', bg: '#1B2B3A', fg: '#DDF58A', Icon: Moon },
} as const;
export type ArtKey = keyof typeof ART;
export const ART_KEYS = Object.keys(ART) as ArtKey[];

/** Curated challenge artwork: a colour field and a single line icon, so every challenge has a recognisable identity without uploads. */
export function ChallengeArt({ template, size = 56 }: { template: string; size?: number }) {
  const art = ART[(template as ArtKey)] ?? ART.summit;
  const Icon = art.Icon;
  return <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[styles.box, { backgroundColor: art.bg, borderRadius: size * 0.3, height: size, width: size }]}><Icon color={art.fg} size={size * 0.5} /></View>;
}
const styles = StyleSheet.create({ box: { alignItems: 'center', justifyContent: 'center' } });
