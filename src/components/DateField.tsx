import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react-native';
import { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { colors } from '../theme';

const DAY_MS = 86400000;
const pad = (n: number) => String(n).padStart(2, '0');
export const isoOf = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
export const addDaysTo = (iso: string, days: number) => { const [y, m, d] = iso.split('-').map(Number); const next = new Date(Date.UTC(y, m - 1, d) + days * DAY_MS); return `${next.getUTCFullYear()}-${pad(next.getUTCMonth() + 1)}-${pad(next.getUTCDate())}`; };
export const humanDate = (iso: string) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }); };

/** A tappable date with a calendar sheet and optional preset chips. Values stay plain YYYY-MM-DD local dates. */
export function DateField({ label, value, onChange, min, presets }: { label: string; value: string; onChange: (iso: string) => void; min?: string; presets?: { label: string; value: string }[] }) {
  const [open, setOpen] = useState(false);
  const seed = /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : isoOf(new Date());
  const [view, setView] = useState({ y: Number(seed.slice(0, 4)), m: Number(seed.slice(5, 7)) - 1 });
  const first = new Date(view.y, view.m, 1);
  const lead = (first.getDay() + 6) % 7; // Monday first
  const count = new Date(view.y, view.m + 1, 0).getDate();
  const cells: (string | null)[] = [...Array(lead).fill(null), ...Array.from({ length: count }, (_, i) => `${view.y}-${pad(view.m + 1)}-${pad(i + 1)}`)];
  const shift = (delta: number) => setView(v => { const next = new Date(v.y, v.m + delta, 1); return { y: next.getFullYear(), m: next.getMonth() }; });
  const disabled = (iso: string) => Boolean(min && iso < min);
  return <View>
    <Text style={styles.label}>{label}</Text>
    <Pressable accessibilityRole="button" accessibilityLabel={`${label}: ${value ? humanDate(value) : 'not set'}. Tap to change`} onPress={() => { setView({ y: Number(seed.slice(0, 4)), m: Number(seed.slice(5, 7)) - 1 }); setOpen(true); }} style={styles.field}>
      <CalendarDays color={colors.forest} size={18} /><Text style={styles.fieldText}>{value ? humanDate(value) : 'Choose a date'}</Text>
    </Pressable>
    {presets?.length ? <View style={styles.presets}>{presets.map(p => <Pressable key={p.label} accessibilityRole="button" accessibilityState={{ selected: value === p.value, disabled: disabled(p.value) }} disabled={disabled(p.value)} onPress={() => onChange(p.value)} style={[styles.preset, value === p.value && styles.presetOn, disabled(p.value) && styles.presetOff]}><Text style={[styles.presetText, value === p.value && styles.presetTextOn]}>{p.label}</Text></Pressable>)}</View> : null}
    <Modal animationType="fade" transparent visible={open} onRequestClose={() => setOpen(false)}>
      <Pressable style={styles.backdrop} onPress={() => setOpen(false)}><Pressable style={styles.sheet} onPress={() => undefined}>
        <View style={styles.head}>
          <Pressable accessibilityRole="button" accessibilityLabel="Previous month" onPress={() => shift(-1)} style={styles.nav}><ChevronLeft color={colors.forest} size={22} /></Pressable>
          <Text style={styles.month}>{first.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Next month" onPress={() => shift(1)} style={styles.nav}><ChevronRight color={colors.forest} size={22} /></Pressable>
        </View>
        <View style={styles.grid}>
          {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => <Text key={i} style={styles.dow}>{d}</Text>)}
          {cells.map((iso, i) => iso === null ? <View key={`b${i}`} style={styles.cell} /> : <Pressable key={iso} accessibilityRole="button" accessibilityLabel={humanDate(iso)} accessibilityState={{ selected: iso === value, disabled: disabled(iso) }} disabled={disabled(iso)} onPress={() => { onChange(iso); setOpen(false); }} style={[styles.cell, iso === value && styles.cellOn]}><Text style={[styles.cellText, iso === value && styles.cellTextOn, disabled(iso) && styles.cellOff]}>{Number(iso.slice(8))}</Text></Pressable>)}
        </View>
        <Pressable accessibilityRole="button" onPress={() => setOpen(false)} style={styles.close}><Text style={styles.closeText}>Cancel</Text></Pressable>
      </Pressable></Pressable>
    </Modal>
  </View>;
}

const styles = StyleSheet.create({
  label: { color: colors.forest, fontSize: 13, fontWeight: '800', marginBottom: 6, marginTop: 14 },
  field: { alignItems: 'center', backgroundColor: '#FFFEFA', borderColor: colors.border, borderRadius: 12, borderWidth: 1, flexDirection: 'row', gap: 10, minHeight: 48, paddingHorizontal: 13 },
  fieldText: { color: colors.ink, flex: 1, fontSize: 15 },
  presets: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 },
  preset: { borderColor: colors.border, borderRadius: 16, borderWidth: 1, justifyContent: 'center', minHeight: 40, paddingHorizontal: 12 }, presetOn: { backgroundColor: colors.lime, borderColor: colors.lime }, presetOff: { opacity: 0.4 },
  presetText: { color: colors.ink, fontSize: 13, fontWeight: '700' }, presetTextOn: { color: colors.forest, fontWeight: '900' },
  backdrop: { alignItems: 'center', backgroundColor: 'rgba(0,0,0,0.45)', flex: 1, justifyContent: 'center', padding: 20 },
  sheet: { backgroundColor: '#FFFFFF', borderRadius: 20, padding: 16, width: '100%' },
  head: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 }, nav: { alignItems: 'center', height: 44, justifyContent: 'center', width: 44 },
  month: { color: colors.ink, fontSize: 16, fontWeight: '900' },
  grid: { flexDirection: 'row', flexWrap: 'wrap' }, dow: { color: colors.muted, flexBasis: '14.2857%', fontSize: 12, fontWeight: '800', paddingVertical: 6, textAlign: 'center' },
  cell: { alignItems: 'center', aspectRatio: 1, borderRadius: 22, flexBasis: '14.2857%', justifyContent: 'center' }, cellOn: { backgroundColor: colors.forest }, cellText: { color: colors.ink, fontSize: 15, fontWeight: '700' }, cellTextOn: { color: '#FFFFFF' }, cellOff: { color: '#A9B3AD' },
  close: { alignItems: 'center', justifyContent: 'center', minHeight: 46 }, closeText: { color: colors.forest, fontSize: 15, fontWeight: '800' },
});
