import { Directory, File } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { useEffect, useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { captureRef } from 'react-native-view-shot';

import { CARD_W, ShareArt, cardHeight, type ShareCard, type ShareFormat } from './share-art';
import { ActionButton } from './ui';
import { track } from '../data/analytics';
import { colors } from '../theme';

export type ShareCardData = ShareCard;
export { personalStats } from './share-stats';

/**
 * Preview, then Share. Walk draws the picture on the phone and nothing leaves it until the person taps Share (to an app they pick) or Save (to their own photos).
 * Android does not tell us whether a share was delivered, so Walk records only that the person opened the preview and started a share, never that it arrived.
 */
export function ShareSheet({ data, visible, onClose }: { data: ShareCard | null; visible: boolean; onClose: () => void }) {
  const ref = useRef<View>(null); const [busy, setBusy] = useState(''); const [error, setError] = useState(''); const [note, setNote] = useState(''); const [format, setFormat] = useState<ShareFormat>('post');
  useEffect(() => { if (visible && data) track('share_preview_opened', { kind: data.kind }); }, [visible, data]);
  async function render() {
    if (!ref.current) throw new Error('The picture is not ready yet.');
    return captureRef(ref, { format: 'png', quality: 1, result: 'tmpfile', width: CARD_W * 3, height: cardHeight(format) * 3 });
  }
  async function send() {
    setBusy('share'); setError(''); setNote('');
    try { const uri = await render(); if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing is not available on this device.'); track('share_initiated', { kind: data?.kind ?? 'unknown', source: 'share' }); await Sharing.shareAsync(uri, { mimeType: 'image/png', dialogTitle: 'Share from Walk' }); }
    catch (e) { setError(e instanceof Error ? e.message : 'The image could not be created.'); } finally { setBusy(''); }
  }
  /** Save asks Android to let the person pick a folder (Pictures, Downloads...) and writes the PNG there. No storage permission is needed because the person grants that one folder. */
  async function save() {
    setBusy('save'); setError(''); setNote('');
    try {
      const uri = await render(); const dir = await Directory.pickDirectoryAsync();
      const name = `walk-${data?.kind ?? 'card'}-${format}-${Date.now()}.png`; const out = dir.createFile(name, 'image/png');
      out.write(await new File(uri).bytes()); track('share_initiated', { kind: data?.kind ?? 'unknown', source: 'save' }); setNote(`Saved as ${name}`);
    } catch (e) { const m = e instanceof Error ? e.message : ''; setError(/cancel/i.test(m) || !m ? 'Nothing was saved.' : 'The picture could not be saved. You can still use Share.'); } finally { setBusy(''); }
  }
  return <Modal animationType="slide" transparent visible={visible && Boolean(data)} onRequestClose={onClose}>
    <View style={m.backdrop}><View style={m.sheet}>
      <Text accessibilityRole="header" style={m.title}>Share a picture</Text>
      <View style={m.toggle}>{(['post', 'story'] as const).map(f => <Pressable key={f} accessibilityRole="tab" accessibilityState={{ selected: format === f }} onPress={() => setFormat(f)} style={[m.tab, format === f && m.tabOn]}><Text style={[m.tabText, format === f && m.tabTextOn]}>{f === 'post' ? 'Post 4:5' : 'Story 9:16'}</Text></Pressable>)}</View>
      <ScrollView contentContainerStyle={{ alignItems: 'center', paddingVertical: 8 }}><View ref={ref} collapsable={false} style={{ borderRadius: 18, overflow: 'hidden' }}>{data ? <ShareArt card={data} format={format} /> : null}</View></ScrollView>
      <Text style={m.note}>Made on your phone. Nothing is posted until you choose where it goes. No balances, e-mail or health history.</Text>
      {error ? <Text accessibilityRole="alert" style={m.error}>{error}</Text> : null}{note ? <Text style={m.ok}>{note}</Text> : null}
      <View style={m.row}><View style={{ flex: 1 }}><ActionButton busy={busy === 'share'} label="Share" onPress={() => void send()} /></View><View style={{ flex: 1 }}><ActionButton busy={busy === 'save'} label="Save" tone="light" onPress={() => void save()} /></View></View>
      <Pressable accessibilityRole="button" onPress={() => { setError(''); setNote(''); onClose(); }} style={m.close}><Text style={m.closeText}>Close</Text></Pressable>
    </View></View>
  </Modal>;
}

const m = StyleSheet.create({
  backdrop: { backgroundColor: 'rgba(0,0,0,0.5)', flex: 1, justifyContent: 'flex-end' },
  sheet: { backgroundColor: colors.background, borderTopLeftRadius: 24, borderTopRightRadius: 24, gap: 8, maxHeight: '94%', padding: 18 },
  title: { color: colors.forest, fontSize: 18, fontWeight: '900' }, note: { color: colors.muted, fontSize: 11, lineHeight: 15 },
  toggle: { backgroundColor: '#E6E9E1', borderRadius: 12, flexDirection: 'row', padding: 3 }, tab: { alignItems: 'center', borderRadius: 10, flex: 1, minHeight: 40, justifyContent: 'center' }, tabOn: { backgroundColor: colors.forest }, tabText: { color: colors.forest, fontSize: 13, fontWeight: '800' }, tabTextOn: { color: '#FFFFFF' },
  error: { color: colors.danger, fontSize: 12 }, ok: { color: colors.forest, fontSize: 12, fontWeight: '800' }, row: { flexDirection: 'row', gap: 10 }, close: { alignItems: 'center', minHeight: 44, justifyContent: 'center' }, closeText: { color: colors.forest, fontSize: 14, fontWeight: '800' },
});
