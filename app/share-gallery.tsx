import { Directory, File } from 'expo-file-system';
import { useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { captureRef } from 'react-native-view-shot';

import { CARD_W, SHARE_STYLES, ShareArt, cardHeight, type ShareCard, type ShareFormat, type ShareStyle } from '../src/components/share-art';
import { ActionButton } from '../src/components/ui';
import { colors } from '../src/theme';

/**
 * Design review gallery (opened only by the link walklab://share-gallery, not linked from any menu).
 * Every card uses ILLUSTRATIVE sample figures and says so on the picture. "Export all" writes the real PNG files the Share button would send,
 * into the app's own folder (readable over USB), so designs can be reviewed as files rather than as screenshots.
 */
const LINK = 'https://pc.taildc88c4.ts.net/c/chl_00000000-0000-0000-0000-000000000000';
const SAMPLES: { key: string; card: ShareCard }[] = [
  { key: 'daily-steps', card: { kind: 'daily', steps: 6240, goal: 10000, dateLabel: 'Sample day' } },
  { key: 'daily-goal-completed', card: { kind: 'daily', steps: 12480, goal: 10000, dateLabel: 'Sample day' } },
  { key: 'daily-large-number', card: { kind: 'daily', steps: 123456, goal: 10000, dateLabel: 'Sample day' } },
  { key: 'personal-best', card: { kind: 'best', steps: 25432, dateLabel: 'Sample day' } },
  { key: 'streak', card: { kind: 'streak', days: 9, goal: 10000, recent: [true, true, false, true, true, true, true] } },
  { key: 'streak-large-number', card: { kind: 'streak', days: 365, goal: 10000, recent: [true, true, true, true, true, true, true] } },
  { key: 'weekly-recap', card: { kind: 'week', goal: 10000, rangeLabel: 'Sample week', days: [['Mo', 12100], ['Tu', 9800], ['We', 14250], ['Th', 10300], ['Fr', 7600], ['Sa', 15800], ['Su', 11000]].map(([label, steps]) => ({ label: label as string, steps: steps as number })) } },
  { key: 'challenge-completed', card: { kind: 'done', variant: 'challenge', eyebrow: 'Challenge completed', title: 'Spring step-up', big: '5,000', unit: 'steps' } },
  { key: 'milestone-achieved', card: { kind: 'done', variant: 'milestone', eyebrow: 'Milestone reached', title: 'Gentle walk station', big: '2,500', unit: 'steps', line: '3 of 4 milestones' } },
  { key: 'reward-earned', card: { kind: 'done', variant: 'reward', eyebrow: 'Reward earned', title: 'Gentle walk station', big: '0.3 CKB', unit: 'for reaching 2,500 steps', reward: 'Test network reward' } },
  { key: 'campaign-invitation', card: { kind: 'campaign', cover: 'walking', title: 'Gentle walk station', organizer: 'Sample organiser', pool: '4.8 CKB', perPerson: '1.6 CKB', places: '3', goal: '4 milestones · 500–5,000 steps · every milestone pays', dates: '12 Dec 2026 – 18 Dec 2026', status: 'Open', link: LINK } },
  { key: 'campaign-long-name-large-pool', card: { kind: 'campaign', cover: 'sponsored', title: 'The Riverside Community Wellness Walking Festival and Charity Step Challenge 2027', organizer: 'Riverside Neighbourhood Association of Greater Springfield', pool: '12,345,000 CKB', perPerson: '1,234.5 CKB', places: '10,000', goal: '4 milestones · 500–50,000 steps · every milestone pays', dates: '1 Jan 2027 – 31 Dec 2027', status: 'Open', link: LINK } },
];

const LIME = colors.lime;
const JOBS = SAMPLES.flatMap(({ key, card }) => (card.kind === 'campaign' ? ['bold'] as ShareStyle[] : SHARE_STYLES.map(x => x.key)).flatMap(style => (['post', 'story'] as ShareFormat[]).map(format => ({ name: `walk-sample-${key}-${style}-${format}`, card, style, format }))));

export default function ShareGallery() {
  const ref = useRef<View>(null); const [busy, setBusy] = useState(false); const [msg, setMsg] = useState(''); const [job, setJob] = useState(JOBS[0]);
  async function exportAll() {
    setBusy(true); setMsg('');
    try {
      const dir = new Directory('file:///storage/emulated/0/Android/data/com.walklab.healthconnect/files/share-samples'); dir.create({ idempotent: true, intermediates: true }); let n = 0;
      for (const j of JOBS) {
        setJob(j); await new Promise(r => setTimeout(r, 350));
        if (!ref.current) continue;
        const uri = await captureRef(ref, { format: 'png', quality: 1, result: 'tmpfile', width: CARD_W * 3, height: cardHeight(j.format) * 3 });
        const file = dir.createFile(`${j.name}.png`, 'image/png'); file.write(await new File(uri).bytes()); n += 1; setMsg(`Exported ${n} of ${JOBS.length}`);
      }
      setMsg(`Exported ${n} pictures.`);
    } catch (e) { setMsg(e instanceof Error ? e.message : 'Export stopped.'); } finally { setBusy(false); }
  }
  return <SafeAreaView edges={['top']} style={{ backgroundColor: '#3B4A44', flex: 1 }}><ScrollView contentContainerStyle={{ padding: 16, gap: 14, alignItems: 'center' }}>
    <Text accessibilityRole="header" style={s.h}>Share design gallery (illustrative samples)</Text>
    <ActionButton busy={busy} label="Export all as PNG files" onPress={() => void exportAll()} />{msg ? <Text accessibilityRole="alert" style={s.msg}>{msg}</Text> : null}
    <Text style={s.cap}>{job.name}</Text><View ref={ref} collapsable={false} style={{ width: CARD_W }}><ShareArt card={job.card} format={job.format} style={job.style} sample /></View>
  </ScrollView></SafeAreaView>;
}
const s = StyleSheet.create({ h: { color: '#FFFFFF', fontSize: 16, fontWeight: '900' }, cap: { color: '#D8E6DE', fontSize: 11 }, msg: { color: LIME, fontWeight: '800' } });
