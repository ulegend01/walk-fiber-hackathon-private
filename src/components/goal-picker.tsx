import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { colors } from '../theme';

export const GOAL_OPTIONS = [3000, 5000, 8000, 10000] as const;
const hint: Record<number, string> = { 3000: 'Easy start', 5000: 'Steady', 8000: 'Active', 10000: 'Ambitious' };

/** Five choices: four presets and a custom number. `onChange` gets a valid goal, or null while a custom value is out of range. */
export function GoalPicker({ initial, onChange }: { initial: number; onChange: (goal: number | null) => void }) {
  const preset = (GOAL_OPTIONS as readonly number[]).includes(initial);
  const [custom, setCustom] = useState(!preset); const [value, setValue] = useState(String(initial));
  const pick = (goal: number) => { setCustom(false); setValue(String(goal)); onChange(goal); };
  const type = (text: string) => { const digits = text.replace(/\D/g, '').slice(0, 6); setValue(digits); const n = Number(digits); onChange(n >= 1000 && n <= 100000 ? n : null); };
  const selected = (goal: number) => !custom && Number(value) === goal;
  return <View style={s.wrap}>
    {GOAL_OPTIONS.map(goal => <Pressable key={goal} accessibilityRole="radio" accessibilityState={{ selected: selected(goal) }} accessibilityLabel={`${goal.toLocaleString()} steps, ${hint[goal]}`} onPress={() => pick(goal)} style={[s.option, selected(goal) && s.on]}>
      <Text style={[s.number, selected(goal) && s.onText]}>{goal.toLocaleString()}</Text><Text style={[s.hint, selected(goal) && s.onHint]}>{hint[goal]}</Text>
    </Pressable>)}
    <Pressable accessibilityRole="radio" accessibilityState={{ selected: custom }} accessibilityLabel="Custom goal" onPress={() => { setCustom(true); const n = Number(value); onChange(n >= 1000 && n <= 100000 ? n : null); }} style={[s.option, custom && s.on]}>
      <Text style={[s.number, custom && s.onText]}>Custom</Text>
      {custom ? <TextInput accessibilityLabel="Custom daily steps" autoFocus keyboardType="number-pad" maxLength={6} onChangeText={type} placeholder="e.g. 6,500" placeholderTextColor={colors.muted} style={s.input} value={value} /> : <Text style={s.hint}>Your own number</Text>}
    </Pressable>
    {custom && (Number(value) < 1000 || Number(value) > 100000) ? <Text style={s.error}>1,000 – 100,000</Text> : null}
  </View>;
}

const s = StyleSheet.create({
  wrap: { gap: 10 },
  option: { alignItems: 'center', flexWrap: 'wrap', gap: 4, backgroundColor: '#FFFFFF', borderColor: '#E1E5DB', borderRadius: 16, borderWidth: 2, flexDirection: 'row', justifyContent: 'space-between', minHeight: 60, paddingHorizontal: 18, paddingVertical: 12 },
  on: { backgroundColor: colors.forest, borderColor: colors.forest },
  number: { color: colors.ink, fontSize: 20, fontWeight: '900' }, onText: { color: '#FFFFFF' },
  hint: { color: colors.muted, fontSize: 14, fontWeight: '700' }, onHint: { color: colors.lime },
  input: { backgroundColor: '#F2F5EC', borderRadius: 10, color: colors.ink, fontSize: 18, fontWeight: '800', minWidth: 120, paddingHorizontal: 12, paddingVertical: 8, textAlign: 'right' },
  error: { color: '#9B2C2C', fontSize: 13 },
});
