import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors } from '../theme';

export type Bar = { key: string; label: string; value: number; recorded: boolean; future?: boolean; goalMet?: boolean; sublabel?: string };

function niceMax(value: number) {
  if (value <= 0) return 1000;
  const magnitude = 10 ** Math.floor(Math.log10(value));
  const step = magnitude / 2;
  return Math.ceil(value / step) * step;
}

export function formatSteps(value: number) { return value.toLocaleString(); }
function compact(value: number) { return value >= 1000 ? `${(value / 1000).toLocaleString(undefined, { maximumFractionDigits: 1 })}k` : String(value); }

/**
 * Proportional bar chart. The scale is the real maximum of the data (and the goal), never capped at the goal,
 * so 25,000 steps is visibly taller than 10,000. Days with no data are drawn as a dashed stub, not as zero.
 */
export function BarChart({ bars, goal, selected, onSelect, height = 150, showLabels = true }: {
  bars: Bar[]; goal?: number | null; selected?: string | null; onSelect?: (key: string) => void; height?: number; showLabels?: boolean;
}) {
  const max = niceMax(Math.max(goal ?? 0, ...bars.map(bar => bar.value)));
  const goalBottom = goal ? Math.min((goal / max) * height, height) : null;
  const dense = bars.length > 14;
  return <View accessible accessibilityLabel={`Bar chart, ${bars.length} bars, scale up to ${formatSteps(max)} steps`}>
    <View style={[styles.plot, { height }]}>
      <View style={styles.axis}><Text style={styles.axisText}>{compact(max)}</Text><Text style={styles.axisText}>{compact(max / 2)}</Text><Text style={styles.axisText}>0</Text></View>
      <View style={styles.bars}>
        <View pointerEvents="none" style={[styles.gridLine, { bottom: height / 2 }]} />
        {goalBottom !== null ? <View pointerEvents="none" style={[styles.goalLine, { bottom: goalBottom }]} /> : null}
        {bars.map(bar => {
          const h = bar.recorded && !bar.future ? Math.max(bar.value > 0 ? 3 : 1, (bar.value / max) * height) : 0;
          const isSelected = selected === bar.key;
          return <Pressable key={bar.key} accessibilityRole="button" accessibilityState={{ selected: isSelected }}
            accessibilityLabel={`${bar.label}: ${bar.future ? 'in the future' : bar.recorded ? `${formatSteps(bar.value)} steps${bar.goalMet ? ', goal reached' : ''}` : 'no data'}`}
            disabled={!onSelect || bar.future} onPress={() => onSelect?.(bar.key)} style={[styles.slot, dense && styles.slotDense]}>
            <View style={styles.barWrap}>
              {bar.recorded && !bar.future
                ? <View style={[styles.bar, { height: h }, bar.goalMet ? styles.barMet : styles.barNormal, isSelected && styles.barSelected]} />
                : <View style={[styles.stub, bar.future && styles.stubFuture]} />}
            </View>
          </Pressable>;
        })}
      </View>
    </View>
    {showLabels ? <View style={styles.labels}><View style={styles.axisSpacer} /><View style={styles.labelRow}>{bars.map((bar, index) => <Text key={bar.key} style={[styles.label, selected === bar.key && styles.labelSelected]}>{dense && index % 5 !== 0 && selected !== bar.key ? '' : bar.sublabel ?? bar.label}</Text>)}</View></View> : null}
    <View style={styles.legend}><View style={styles.legendDash} /><Text style={styles.legendText}>{goal ? `Goal ${formatSteps(goal)}` : 'No goal'}</Text><Text style={styles.legendText}>·  dashed stub = no data</Text></View>
  </View>;
}

/** Hourly steps for one day, 24 bars, selectable. */
export function HourlyChart({ hours, selected, onSelect }: { hours: { hour: number; steps: number }[]; selected: number | null; onSelect: (hour: number) => void }) {
  const bars: Bar[] = hours.map(item => ({ key: String(item.hour), label: `${item.hour}:00`, sublabel: item.hour % 6 === 0 ? String(item.hour) : '', value: item.steps, recorded: true }));
  return <BarChart bars={bars} selected={selected === null ? null : String(selected)} onSelect={key => onSelect(Number(key))} height={110} />;
}

/** Month calendar heat-map. Shade is steps relative to the goal; unshaded dashed days have no data. */
export function MonthCalendar({ leading, cells, goal, selected, onSelect }: {
  leading: number; cells: { localDate: string; steps: number; goal: number | null; recorded: boolean; future: boolean }[]; goal: number; selected: string | null; onSelect: (key: string) => void;
}) {
  const blanks = Array.from({ length: leading }, (_, index) => <View key={`b${index}`} style={styles.calCell} />);
  return <View accessible={false}>
    <View style={styles.calHead}>{['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((letter, index) => <Text key={index} style={styles.calHeadText}>{letter}</Text>)}</View>
    <View style={styles.calGrid}>
      {blanks}
      {cells.map(cell => {
        const target = cell.goal ?? goal;
        const ratio = cell.recorded && target > 0 ? cell.steps / target : 0;
        const shade = !cell.recorded ? 'transparent' : ratio >= 1.5 ? colors.forest : ratio >= 1 ? colors.moss : ratio >= 0.5 ? '#A9C07A' : cell.steps > 0 ? '#DCE6C7' : '#EEF0E8';
        const dark = ratio >= 1;
        return <Pressable key={cell.localDate} accessibilityRole="button" accessibilityState={{ selected: selected === cell.localDate }}
          accessibilityLabel={`${cell.localDate}: ${cell.future ? 'in the future' : cell.recorded ? `${formatSteps(cell.steps)} steps${cell.steps >= target ? ', goal reached' : ''}` : 'no data'}`}
          disabled={cell.future} onPress={() => onSelect(cell.localDate)} style={styles.calCell}>
          <View style={[styles.calDay, { backgroundColor: shade }, !cell.recorded && !cell.future && styles.calNoData, selected === cell.localDate && styles.calSelected]}>
            <Text style={[styles.calNumber, dark && styles.calNumberDark, cell.future && styles.calFuture]}>{Number(cell.localDate.slice(8))}</Text>
          </View>
        </Pressable>;
      })}
    </View>
  </View>;
}

/** Twelve months. A month with no stored days is a dashed stub labelled as no data, never a zero bar. */
export function YearChart({ months, selected, onSelect, goalPerDay }: { months: { month: number; total: number | null; average: number | null; coveredDays: number; days: number }[]; selected: number | null; onSelect: (month: number) => void; goalPerDay: number }) {
  const names = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];
  const bars: Bar[] = months.map(item => ({ key: String(item.month), label: new Date(2000, item.month - 1, 1).toLocaleDateString(undefined, { month: 'long' }), sublabel: names[item.month - 1], value: item.average ?? 0, recorded: item.total !== null, goalMet: item.average !== null && item.average >= goalPerDay }));
  return <BarChart bars={bars} goal={goalPerDay} selected={selected === null ? null : String(selected)} onSelect={key => onSelect(Number(key))} />;
}

const styles = StyleSheet.create({
  plot: { flexDirection: 'row' },
  axis: { justifyContent: 'space-between', paddingRight: 6, width: 34 }, axisText: { color: colors.muted, fontSize: 9, fontWeight: '700', textAlign: 'right' },
  bars: { alignItems: 'flex-end', borderBottomColor: colors.border, borderBottomWidth: 1, flex: 1, flexDirection: 'row' },
  gridLine: { backgroundColor: colors.border, height: 1, left: 0, opacity: 0.7, position: 'absolute', right: 0 },
  goalLine: { borderColor: colors.moss, borderStyle: 'dashed', borderTopWidth: 1.5, left: 0, position: 'absolute', right: 0 },
  slot: { alignItems: 'center', flex: 1, height: '100%', justifyContent: 'flex-end', paddingHorizontal: 2 }, slotDense: { paddingHorizontal: 0.5 },
  barWrap: { alignItems: 'center', justifyContent: 'flex-end', width: '100%' },
  bar: { borderTopLeftRadius: 4, borderTopRightRadius: 4, minWidth: 3, width: '78%' }, barNormal: { backgroundColor: '#B7C7AE' }, barMet: { backgroundColor: colors.moss }, barSelected: { backgroundColor: colors.forest },
  stub: { borderColor: '#B9C2B8', borderStyle: 'dashed', borderTopWidth: 2, width: '70%' }, stubFuture: { borderColor: 'transparent' },
  labels: { flexDirection: 'row', marginTop: 6 }, axisSpacer: { width: 34 }, labelRow: { flex: 1, flexDirection: 'row' },
  label: { color: colors.muted, flex: 1, fontSize: 10, fontWeight: '700', textAlign: 'center' }, labelSelected: { color: colors.forest, fontWeight: '900' },
  legend: { alignItems: 'center', flexDirection: 'row', gap: 8, marginTop: 10 }, legendDash: { borderColor: colors.moss, borderStyle: 'dashed', borderTopWidth: 1.5, width: 18 }, legendText: { color: colors.muted, fontSize: 10, fontWeight: '700' },
  calHead: { flexDirection: 'row', marginBottom: 6 }, calHeadText: { color: colors.muted, flex: 1, fontSize: 10, fontWeight: '800', textAlign: 'center' },
  calGrid: { flexDirection: 'row', flexWrap: 'wrap' }, calCell: { alignItems: 'center', aspectRatio: 1, justifyContent: 'center', padding: 2, width: `${100 / 7}%` },
  calDay: { alignItems: 'center', borderRadius: 10, height: '100%', justifyContent: 'center', width: '100%' }, calNoData: { borderColor: '#C9D0C8', borderStyle: 'dashed', borderWidth: 1 }, calSelected: { borderColor: colors.ink, borderStyle: 'solid', borderWidth: 2 },
  calNumber: { color: colors.ink, fontSize: 12, fontWeight: '800' }, calNumberDark: { color: '#FFFFFF' }, calFuture: { color: '#B5BDB5' },
});
