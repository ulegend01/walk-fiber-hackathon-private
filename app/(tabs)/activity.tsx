import { ActivityAccessNotice } from '../../src/components/healthAccess';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BarChart, HourlyChart, MonthCalendar, YearChart, formatSteps, type Bar } from '../../src/components/charts';
import { ActionButton, SectionTitle, StatePanel } from '../../src/components/ui';
import { useActivity } from '../../src/data/useActivity';
import {
  addDays, changeVersus, daysInRange, estimateDistanceKm, estimateKcal, monthGrid, periodRange, shiftMonth, shiftPeriod,
  summarize, yearMonths, type PeriodKind,
} from '../../src/domain';
import { ShareSheet, personalStats, type ShareCardData } from '../../src/components/share-card';
import { loadEarlierHistory, readHourlySteps, type HourlySteps } from '../../src/health/activity';
import { colors } from '../../src/theme';

const KINDS: { kind: PeriodKind; label: string }[] = [{ kind: 'day', label: 'Day' }, { kind: 'week', label: 'Week' }, { kind: 'month', label: 'Month' }, { kind: 'year', label: 'Year' }];
const parse = (key: string) => new Date(`${key}T12:00:00`);
const fmt = (key: string, options: Intl.DateTimeFormatOptions) => parse(key).toLocaleDateString(undefined, options);

function periodLabel(kind: PeriodKind, anchor: string) {
  const { from, to } = periodRange(kind, anchor);
  if (kind === 'day') return fmt(anchor, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  if (kind === 'week') return `${fmt(from, { day: 'numeric', month: 'short' })} – ${fmt(to, { day: 'numeric', month: 'short', year: 'numeric' })}`;
  if (kind === 'month') return fmt(anchor, { month: 'long', year: 'numeric' });
  return anchor.slice(0, 4);
}

export default function ActivityRoute() {
  const { profile, totals, today, goal, access, syncing, error, refresh } = useActivity();
  const [kind, setKind] = useState<PeriodKind>('week');
  const [card, setCard] = useState<ShareCardData | null>(null);
  const [anchorRaw, setAnchor] = useState(today);
  const anchor = anchorRaw > today ? today : anchorRaw;
  const [selected, setSelected] = useState<string | null>(null);
  const [hourlyState, setHourly] = useState<{ key: string; data: HourlySteps | null } | null>(null);
  const [hourPick, setHour] = useState<{ key: string; hour: number } | null>(null);
  const hourly = hourlyState && hourlyState.key === anchor ? hourlyState.data : null;
  const hour = hourPick && hourPick.key === anchor ? hourPick.hour : null;
  const [picker, setPicker] = useState(false);
  const [pickerMonth, setPickerMonth] = useState(today);
  const [historyNote, setHistoryNote] = useState('');
  const [loadingHistory, setLoadingHistory] = useState(false);

  const range = periodRange(kind, anchor);
  const isCurrent = range.from <= today && today <= range.to;
  const days = useMemo(() => daysInRange(totals, range.from, range.to, today), [totals, range.from, range.to, today]);
  const previousRange = periodRange(kind, shiftPeriod(kind, anchor, -1));
  const previousDays = useMemo(() => daysInRange(totals, previousRange.from, previousRange.to, today), [totals, previousRange.from, previousRange.to, today]);
  const summary = summarize(days.filter(day => !day.future), goal);
  // A period still in progress is compared with the same number of days of the previous period, not the whole of it.
  const elapsedDays = days.filter(day => !day.future).length;
  const comparable = isCurrent ? previousDays.slice(0, elapsedDays) : previousDays;
  const previousSummary = summarize(comparable.filter(day => !day.future), goal);
  const selectedKey = kind === 'day' ? anchor : selected && selected >= range.from && selected <= range.to ? selected : null;
  const selectedDay = selectedKey ? days.find(day => day.localDate === selectedKey) ?? null : null;
  const earliest = totals.length ? totals.reduce((min, row) => (row.localDate < min ? row.localDate : min), totals[0].localDate) : null;

  useEffect(() => {
    if (kind !== 'day') return;
    let live = true;
    void readHourlySteps(anchor).then(result => { if (live) setHourly({ key: anchor, data: result }); });
    return () => { live = false; };
  }, [kind, anchor, totals.length]);

  function go(delta: number) { setAnchor(shiftPeriod(kind, anchor, delta)); setSelected(null); }
  function backToToday() { setAnchor(today); setSelected(null); }
  const atEnd = shiftPeriod(kind, anchor, 1) > periodRange(kind, today).to;

  async function earlier() {
    if (!profile) return;
    setLoadingHistory(true); setHistoryNote('');
    const result = await loadEarlierHistory(profile.id, goal);
    setLoadingHistory(false);
    setHistoryNote(result.status === 'loaded'
      ? (result.daysStored ? `Added ${result.daysStored} earlier day${result.daysStored === 1 ? '' : 's'} with recorded steps.` : 'No earlier steps were found in Health Connect.')
      : result.message ?? 'Earlier history is not available.');
    await refresh();
  }

  const weekBars: Bar[] = days.map(day => ({ key: day.localDate, label: fmt(day.localDate, { weekday: 'long', day: 'numeric', month: 'short' }), sublabel: fmt(day.localDate, { weekday: 'narrow' }), value: day.steps, recorded: day.recorded, future: day.future, goalMet: day.recorded && day.steps >= (day.goal ?? goal) }));
  const months = yearMonths(totals, Number(anchor.slice(0, 4)));
  const previousTotal = previousSummary.knownDays ? previousSummary.total : null;
  const change = changeVersus(summary.total, previousTotal);
  const dayPrev = totals.find(row => row.localDate === addDays(anchor, -1));
  const dayToday = days[0];

  const noAccess = access === 'denied' || access === 'unavailable';
  const percent = (steps: number, target: number) => (target > 0 ? Math.round((steps / target) * 100) : 0);

  return <SafeAreaView edges={['top']} style={styles.screen}>
    <ScrollView contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={syncing} onRefresh={() => void refresh()} tintColor={colors.forest} colors={[colors.forest]} />}>
      <Text style={styles.title}>Activity</Text>

      <View accessibilityRole="tablist" style={styles.segment}>
        {KINDS.map(item => <Pressable key={item.kind} accessibilityRole="tab" accessibilityState={{ selected: kind === item.kind }} onPress={() => { setKind(item.kind); setSelected(null); }} style={[styles.segmentItem, kind === item.kind && styles.segmentActive]}><Text style={[styles.segmentText, kind === item.kind && styles.segmentTextActive]}>{item.label}</Text></Pressable>)}
      </View>

      <View style={styles.navRow}>
        <Pressable accessibilityRole="button" accessibilityLabel={`Previous ${kind}`} onPress={() => go(-1)} style={styles.navButton}><ChevronLeft color={colors.forest} size={20} /></Pressable>
        <View style={styles.navCenter}><Text accessibilityRole="header" style={styles.periodLabel}>{periodLabel(kind, anchor)}</Text>{!isCurrent ? <Pressable accessibilityRole="button" onPress={backToToday}><Text style={styles.todayLink}>Back to today</Text></Pressable> : <Text style={styles.currentTag}>{kind === 'day' ? 'Today' : `This ${kind}`}</Text>}</View>
        <Pressable accessibilityRole="button" accessibilityLabel="Choose a date" onPress={() => { setPickerMonth(anchor); setPicker(true); }} style={styles.navButton}><CalendarDays color={colors.forest} size={19} /></Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={`Next ${kind}`} accessibilityState={{ disabled: atEnd }} disabled={atEnd} onPress={() => go(1)} style={[styles.navButton, atEnd && styles.navDisabled]}><ChevronRight color={colors.forest} size={20} /></Pressable>
      </View>

      <ActivityAccessNotice />
      {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}

      {kind === 'day' ? <View>
        <View style={styles.hero}>
          <Text style={styles.heroNumber}>{dayToday?.recorded ? formatSteps(dayToday.steps) : '—'}</Text>
          <Text style={styles.heroUnit}>{dayToday?.recorded ? `steps · ${percent(dayToday.steps, dayToday.goal ?? goal)}% of ${formatSteps(dayToday.goal ?? goal)}` : 'No data stored for this day'}</Text>
          {dayToday?.recorded ? <View style={styles.track}><View style={[styles.fill, { width: `${Math.min(percent(dayToday.steps, dayToday.goal ?? goal), 100)}%` }]} /></View> : null}
          {dayToday?.recorded ? <Text style={styles.heroNote}>{dayToday.steps >= (dayToday.goal ?? goal) ? `Goal reached${dayToday.steps > (dayToday.goal ?? goal) ? ` · ${formatSteps(dayToday.steps - (dayToday.goal ?? goal))} over` : ''}` : `${formatSteps((dayToday.goal ?? goal) - dayToday.steps)} to go`}{dayPrev ? ` · ${dayToday.steps >= dayPrev.steps ? '+' : '−'}${formatSteps(Math.abs(dayToday.steps - dayPrev.steps))} vs the day before` : ''}</Text> : null}
        </View>
        {dayToday?.recorded ? <Text style={styles.estimate}>≈ {estimateDistanceKm(dayToday.steps).toLocaleString(undefined, { maximumFractionDigits: 1 })} km · ≈ {estimateKcal(dayToday.steps)} kcal (estimates from steps)</Text> : null}
        {(() => {
          const stats = personalStats(totals, today, goal); const d = dayToday?.recorded ? dayToday : null; const day = (k: string) => fmt(k, { day: 'numeric', month: 'short', year: 'numeric' });
          if (!d && !stats) return null;
          return <View style={styles.shareRow}>
            {d && d.steps > 0 ? <Pressable accessibilityRole="button" onPress={() => setCard({ kind: 'achievement', eyebrow: d.steps >= (d.goal ?? goal) ? 'Daily goal reached' : 'Daily steps', big: formatSteps(d.steps), unit: 'steps', line1: day(d.localDate), line2: d.steps >= (d.goal ?? goal) ? (d.steps >= 3 * (d.goal ?? goal) ? `${(d.steps / (d.goal ?? goal)).toFixed(1)}× my ${formatSteps(d.goal ?? goal)}-step goal` : `${percent(d.steps, d.goal ?? goal)}% of a ${formatSteps(d.goal ?? goal)}-step goal`) : undefined })} style={styles.shareChip}><Text style={styles.shareChipText}>Share this day</Text></Pressable> : null}
            {stats ? <Pressable accessibilityRole="button" onPress={() => setCard({ kind: 'achievement', eyebrow: 'Personal best', big: formatSteps(stats.best.steps), unit: 'steps in one day', line1: day(stats.best.localDate) })} style={styles.shareChip}><Text style={styles.shareChipText}>Share my best day</Text></Pressable> : null}
            {stats && stats.streak >= 2 ? <Pressable accessibilityRole="button" onPress={() => setCard({ kind: 'achievement', eyebrow: 'Goal streak', big: String(stats.streak), unit: 'days in a row at goal', line1: `Daily goal: ${formatSteps(goal)} steps` })} style={styles.shareChip}><Text style={styles.shareChipText}>Share my streak ({stats.streak} days)</Text></Pressable> : null}
          </View>;
        })()}
        <ShareSheet visible={Boolean(card)} data={card} onClose={() => setCard(null)} />
        <SectionTitle>Through the day</SectionTitle>
        {hourly ? <>
          <HourlyChart hours={hourly} selected={hour} onSelect={value => setHour({ key: anchor, hour: value })} />
          <Text style={styles.detailLine}>{hour === null ? 'Tap a bar for that hour’s exact steps.' : `${String(hour).padStart(2, '0')}:00 – ${String((hour + 1) % 24).padStart(2, '0')}:00 · ${formatSteps(hourly[hour].steps)} steps`}</Text>
        </> : <StatePanel title="No hourly detail" body="Health Connect did not return an hourly breakdown for this day." />}
      </View> : null}

      {kind === 'week' ? <View>
        <View style={styles.chartCard}><BarChart bars={weekBars} goal={goal} selected={selectedKey} onSelect={setSelected} /></View>
      </View> : null}

      {kind === 'month' ? <View style={styles.chartCard}>
        {(() => { const grid = monthGrid(totals, anchor, today); return <MonthCalendar leading={grid.leading} cells={grid.cells} goal={goal} selected={selectedKey} onSelect={setSelected} />; })()}
        <Text style={styles.legendNote}>Darker means closer to or past your goal. Dashed days have no data.</Text>
      </View> : null}

      {kind === 'year' ? <View style={styles.chartCard}>
        <YearChart months={months} goalPerDay={goal} selected={null} onSelect={month => { setKind('month'); setAnchor(`${anchor.slice(0, 4)}-${String(month).padStart(2, '0')}-01`); setSelected(null); }} />
        <Text style={styles.legendNote}>Bars show the average steps per recorded day each month. Tap a month to open it.</Text>
      </View> : null}

      {(kind === 'week' || kind === 'month') && selectedDay ? <View style={styles.selected}>
        <Text style={styles.selectedDate}>{fmt(selectedDay.localDate, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</Text>
        {selectedDay.recorded
          ? <><Text style={styles.selectedSteps}>{formatSteps(selectedDay.steps)} <Text style={styles.selectedUnit}>steps</Text></Text><Text style={styles.selectedNote}>{selectedDay.steps >= (selectedDay.goal ?? goal) ? 'Goal reached' : `${formatSteps((selectedDay.goal ?? goal) - selectedDay.steps)} short of the ${formatSteps(selectedDay.goal ?? goal)} goal`} · ≈ {estimateDistanceKm(selectedDay.steps).toLocaleString(undefined, { maximumFractionDigits: 1 })} km (est.)</Text><Pressable accessibilityRole="button" onPress={() => { setKind('day'); setAnchor(selectedDay.localDate); }}><Text style={styles.link}>See this day hour by hour</Text></Pressable></>
          : <Text style={styles.selectedNote}>No data is stored for this day. Walk never fills gaps with made-up steps.</Text>}
      </View> : null}

      {kind !== 'day' ? <>
        <SectionTitle>{kind === 'year' ? 'This year' : kind === 'week' ? 'This week' : 'This month'}</SectionTitle>
        {summary.knownDays === 0 ? <StatePanel title="No steps stored for this period" body={isCurrent ? 'Pull down to refresh from Health Connect.' : 'Nothing was saved for these dates. Walk only shows steps it has actually read.'} /> : <View style={styles.stats}>
          <Stat label="Total" value={formatSteps(summary.total)} />
          <Stat label="Daily average" value={formatSteps(summary.average)} />
          <Stat label={kind === 'month' ? 'Most active' : 'Best day'} value={summary.best ? formatSteps(summary.best.steps) : '—'} sub={summary.best ? fmt(summary.best.localDate, { day: 'numeric', month: 'short' }) : undefined} />
          <Stat label="Goals reached" value={`${summary.goalDays}/${summary.knownDays}`} sub={summary.knownDays ? `${Math.round((summary.goalDays / summary.knownDays) * 100)}% consistency` : undefined} />
          {kind !== 'year' ? <Stat label={`vs previous ${kind}`} value={change === null ? '—' : `${change > 0 ? '+' : ''}${change}%`} sub={change === null ? 'nothing to compare' : isCurrent ? `first ${elapsedDays} day${elapsedDays === 1 ? '' : 's'} of each` : undefined} /> : null}
        </View>}
        {summary.knownDays > 0 && summary.knownDays < days.filter(day => !day.future).length ? <Text style={styles.coverage}>Based on {summary.knownDays} day{summary.knownDays === 1 ? '' : 's'} with stored data; the others are not counted as zero.</Text> : null}

        <SectionTitle>{kind === 'year' ? 'Months' : 'Day by day'}</SectionTitle>
        {kind === 'year'
          ? months.map(item => <Pressable key={item.month} accessibilityRole="button" onPress={() => { setKind('month'); setAnchor(`${anchor.slice(0, 4)}-${String(item.month).padStart(2, '0')}-01`); }} style={styles.row}><Text style={styles.rowDate}>{new Date(2000, item.month - 1, 1).toLocaleDateString(undefined, { month: 'long' })}</Text><Text style={styles.rowValue}>{item.total === null ? 'No data' : `${formatSteps(item.total)} steps`}</Text><Text style={styles.rowSub}>{item.total === null ? '' : `${item.coveredDays}/${item.days} days`}</Text></Pressable>)
          : [...days].reverse().filter(day => !day.future).map(day => <Pressable key={day.localDate} accessibilityRole="button" accessibilityState={{ selected: selectedKey === day.localDate }} onPress={() => setSelected(day.localDate)} style={[styles.row, selectedKey === day.localDate && styles.rowSelected]}>
              <Text style={styles.rowDate}>{fmt(day.localDate, { weekday: 'short', day: 'numeric', month: 'short' })}</Text>
              <Text style={[styles.rowValue, !day.recorded && styles.rowMissing]}>{day.recorded ? `${formatSteps(day.steps)} steps` : 'No data'}</Text>
              <Text style={styles.rowSub}>{day.recorded ? (day.steps >= (day.goal ?? goal) ? '✓ goal' : `${percent(day.steps, day.goal ?? goal)}%`) : ''}</Text>
            </Pressable>)}
      </> : null}

      <View style={styles.footer}>
        <Text style={styles.footerTitle}>{earliest ? `Walk has your steps from ${fmt(earliest, { day: 'numeric', month: 'short', year: 'numeric' })}.` : 'Walk has no saved steps yet.'}</Text>
        <Text style={styles.footerBody}>Health Connect shares the last 30 days by default, and Walk keeps what it reads so your history grows. Zero-step days before then stay “no data”.</Text>
        {historyNote ? <Text style={styles.footerNote}>{historyNote}</Text> : null}
        <ActionButton busy={loadingHistory} disabled={!profile || noAccess} label="Load earlier history" onPress={earlier} tone="light" />
      </View>
    </ScrollView>

    <Modal animationType="fade" transparent visible={picker} onRequestClose={() => setPicker(false)}>
      <View style={styles.modalWrap}><View style={styles.modal}>
        <View style={styles.modalHead}>
          <Pressable accessibilityRole="button" accessibilityLabel="Previous month" onPress={() => setPickerMonth(shiftMonth(pickerMonth, -1))} style={styles.navButton}><ChevronLeft color={colors.forest} size={20} /></Pressable>
          <Text style={styles.periodLabel}>{fmt(pickerMonth, { month: 'long', year: 'numeric' })}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Next month" disabled={shiftMonth(pickerMonth, 1) > monthFirst(today)} onPress={() => setPickerMonth(shiftMonth(pickerMonth, 1))} style={[styles.navButton, shiftMonth(pickerMonth, 1) > monthFirst(today) && styles.navDisabled]}><ChevronRight color={colors.forest} size={20} /></Pressable>
        </View>
        {(() => { const grid = monthGrid(totals, pickerMonth, today); return <MonthCalendar leading={grid.leading} cells={grid.cells} goal={goal} selected={anchor} onSelect={key => { setAnchor(key); setSelected(key); setPicker(false); }} />; })()}
        <Pressable accessibilityRole="button" onPress={() => setPicker(false)} style={styles.modalClose}><Text style={styles.link}>Close</Text></Pressable>
      </View></View>
    </Modal>
  </SafeAreaView>;
}

function monthFirst(key: string) { return `${key.slice(0, 7)}-01`; }
function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return <View style={styles.stat}><Text style={styles.statValue}>{value}</Text><Text style={styles.statLabel}>{label}</Text>{sub ? <Text style={styles.statSub}>{sub}</Text> : null}</View>;
}

const styles = StyleSheet.create({
  shareRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 }, shareChip: { backgroundColor: '#EAF0D7', borderRadius: 999, justifyContent: 'center', minHeight: 44, paddingHorizontal: 14 }, shareChipText: { color: colors.forest, fontSize: 12, fontWeight: '800' },
  screen: { backgroundColor: colors.background, flex: 1 }, content: { paddingBottom: 36, paddingHorizontal: 20, paddingTop: 12 },
  title: { color: colors.ink, fontSize: 28, fontWeight: '900', letterSpacing: -1 },
  segment: { backgroundColor: '#E8EBE3', borderRadius: 12, flexDirection: 'row', marginTop: 14, padding: 3 },
  segmentItem: { alignItems: 'center', borderRadius: 9, flex: 1, justifyContent: 'center', minHeight: 40 }, segmentActive: { backgroundColor: '#FFFEFA' },
  segmentText: { color: colors.muted, fontSize: 13, fontWeight: '800' }, segmentTextActive: { color: colors.forest },
  navRow: { alignItems: 'center', flexDirection: 'row', gap: 4, marginTop: 14 }, navButton: { alignItems: 'center', height: 44, justifyContent: 'center', width: 44 }, navDisabled: { opacity: 0.3 },
  navCenter: { alignItems: 'center', flex: 1 }, periodLabel: { color: colors.ink, fontSize: 15, fontWeight: '900', textAlign: 'center' },
  todayLink: { color: colors.forest, fontSize: 12, fontWeight: '800', marginTop: 2, paddingVertical: 4, textDecorationLine: 'underline' }, currentTag: { color: colors.moss, fontSize: 11, fontWeight: '800', marginTop: 2 },
  error: { color: colors.danger, fontSize: 12, marginTop: 8 },
  hero: { backgroundColor: colors.forest, borderRadius: 20, marginTop: 14, padding: 20 }, heroNumber: { color: '#FFFFFF', fontSize: 50, fontWeight: '900', letterSpacing: -2 },
  heroUnit: { color: colors.lime, fontSize: 14, fontWeight: '800', marginTop: 2 }, heroNote: { color: '#D8E4DB', fontSize: 12, marginTop: 10 },
  track: { backgroundColor: '#3C6252', borderRadius: 4, height: 7, marginTop: 14, overflow: 'hidden' }, fill: { backgroundColor: colors.lime, height: '100%' },
  estimate: { color: colors.muted, fontSize: 11, marginTop: 10 }, detailLine: { color: colors.ink, fontSize: 13, fontWeight: '800', marginTop: 12 },
  chartCard: { backgroundColor: '#FFFEFA', borderColor: colors.border, borderRadius: 16, borderWidth: 1, marginTop: 14, padding: 14 }, legendNote: { color: colors.muted, fontSize: 10, marginTop: 10 },
  selected: { backgroundColor: colors.lime, borderRadius: 16, marginTop: 12, padding: 16 }, selectedDate: { color: colors.forest, fontSize: 12, fontWeight: '800' },
  selectedSteps: { color: colors.ink, fontSize: 32, fontWeight: '900', letterSpacing: -1, marginTop: 4 }, selectedUnit: { fontSize: 14, fontWeight: '800' }, selectedNote: { color: colors.forest, fontSize: 12, marginTop: 4 },
  link: { color: colors.forest, fontSize: 13, fontWeight: '900', marginTop: 10, paddingVertical: 6, textDecorationLine: 'underline' },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 }, stat: { backgroundColor: '#FFFEFA', borderColor: colors.border, borderRadius: 14, borderWidth: 1, flexGrow: 1, flexBasis: '30%', padding: 12 },
  statValue: { color: colors.ink, fontSize: 19, fontWeight: '900' }, statLabel: { color: colors.muted, fontSize: 10, fontWeight: '800', marginTop: 3 }, statSub: { color: colors.moss, fontSize: 10, fontWeight: '700', marginTop: 2 },
  coverage: { color: colors.muted, fontSize: 11, marginTop: 8 },
  row: { alignItems: 'center', borderBottomColor: colors.border, borderBottomWidth: 1, flexDirection: 'row', gap: 8, minHeight: 48, paddingHorizontal: 4 }, rowSelected: { backgroundColor: '#EEF3DD' },
  rowDate: { color: colors.ink, flex: 1.2, fontSize: 13, fontWeight: '700' }, rowValue: { color: colors.ink, flex: 1.3, fontSize: 13, fontWeight: '900', textAlign: 'right' }, rowMissing: { color: colors.muted, fontWeight: '600' },
  rowSub: { color: colors.moss, flex: 0.8, fontSize: 11, fontWeight: '800', textAlign: 'right' },
  footer: { borderTopColor: colors.border, borderTopWidth: 1, gap: 8, marginTop: 28, paddingTop: 18 }, footerTitle: { color: colors.ink, fontSize: 13, fontWeight: '800' }, footerBody: { color: colors.muted, fontSize: 11, lineHeight: 16 }, footerNote: { color: colors.forest, fontSize: 12, fontWeight: '700' },
  modalWrap: { alignItems: 'center', backgroundColor: 'rgba(17,42,34,0.45)', flex: 1, justifyContent: 'center', padding: 20 }, modal: { backgroundColor: colors.background, borderRadius: 20, padding: 14, width: '100%' },
  modalHead: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 }, modalClose: { alignItems: 'center', marginTop: 6 },
});
