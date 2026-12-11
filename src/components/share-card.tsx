import { Asset, requestPermissionsAsync } from 'expo-media-library';
import * as Sharing from 'expo-sharing';
import { useEffect, useRef, useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { captureRef } from 'react-native-view-shot';

import { CARD_W, SHARE_STYLES, ShareArt, cardHeight, type ShareCard, type ShareFormat, type ShareStyle } from './share-art';
import { ActionButton } from './ui';
import { track } from '../data/analytics';
import { getShareStyle, setShareStyle } from '../data/shareStyle';
import { colors } from '../theme';

export type ShareCardData = ShareCard;
export { personalStats } from './share-stats';


/**
 * Preview, then Share or Save. Walk draws the picture on the phone and nothing leaves it until the person taps Share (to an app they pick) or Save (to their photos).
 * Save needs no folder picking: Android 10+ lets an app add a picture to the gallery without any permission, and Android 9 asks the ordinary storage question once.
 * Android does not tell us whether a share was delivered, so Walk records only that the preview was opened and a share or save was started.
 */
export function ShareSheet({ data, visible, onClose }: { data: ShareCard | null; visible: boolean; onClose: () => void }) {
  const ref = useRef<View>(null); const [busy, setBusy] = useState(''); const [error, setError] = useState(''); const [note, setNote] = useState('');
  const [format, setFormat] = useState<ShareFormat>('post'); const [style, setStyle] = useState<ShareStyle>(getShareStyle());
  const isCampaign = data?.kind === 'campaign' || data?.kind === 'invite';
  useEffect(() => { if (visible && data) track('share_preview_opened', { kind: data.kind }); }, [visible, data]);
  const pick = (v: ShareStyle) => { setShareStyle(v); setStyle(v); };
  async function render() {
    if (!ref.current) throw new Error('The picture is not ready yet.');
    return captureRef(ref, { format: 'png', quality: 1, result: 'tmpfile', fileName: `walk-${data?.kind ?? 'card'}-${style}-${format}`, width: CARD_W * 3, height: cardHeight(format) * 3 });
  }
  async function send() {
    setBusy('share'); setError(''); setNote('');
    try { const uri = await render(); if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing is not available on this device.'); track('share_initiated', { kind: data?.kind ?? 'unknown', source: 'share' }); await Sharing.shareAsync(uri, { mimeType: 'image/png', dialogTitle: 'Share from Walk' }); }
    catch (e) { setError(e instanceof Error ? e.message : 'The image could not be created.'); } finally { setBusy(''); }
  }
  async function save() {
    setBusy('save'); setError(''); setNote('');
    try {
      const uri = await render();
      if (Platform.OS === 'android' && Number(Platform.Version) < 33) { const perm = await requestPermissionsAsync(true); if (!perm.granted) throw new Error('Walk needs permission to save pictures. You can still use Share.'); }
      await Asset.create(uri); track('share_initiated', { kind: data?.kind ?? 'unknown', source: 'save' }); setNote('Saved to your gallery.');
    } catch (e) { setError(e instanceof Error && e.message.startsWith('Walk needs') ? e.message : 'The picture could not be saved. You can still use Share.'); } finally { setBusy(''); }
  }
  async function sendLink() {
    if (data?.kind !== 'campaign' && data?.kind !== 'invite') return;
    try { track('share_initiated', { kind: data.kind, source: 'link' }); await Share.share({ message: data.kind === 'campaign' ? `Join me in "${data.title}" on Walk: ${data.link}` : `Walk with me. Free Android app, test-network rewards: ${data.link}` }); } catch { /* cancelled */ }
  }
  const overlay = style === 'overlay' && !isCampaign;
  return <Modal animationType="slide" transparent visible={visible && Boolean(data)} onRequestClose={onClose}>
    <View style={m.backdrop}><View style={m.sheet}>
      <Text accessibilityRole="header" style={m.title}>Share a picture</Text>
      {!isCampaign ? <View style={m.toggle}>{SHARE_STYLES.map(o => <Pressable key={o.key} accessibilityRole="tab" accessibilityState={{ selected: style === o.key }} onPress={() => pick(o.key)} style={[m.tab, style === o.key && m.tabOn]}><Text style={[m.tabText, style === o.key && m.tabTextOn]}>{o.label}</Text></Pressable>)}</View> : null}
      <View style={m.toggle}>{(['post', 'story'] as const).map(f => <Pressable key={f} accessibilityRole="tab" accessibilityState={{ selected: format === f }} onPress={() => setFormat(f)} style={[m.tab, format === f && m.tabOn]}><Text style={[m.tabText, format === f && m.tabTextOn]}>{f === 'post' ? 'Post 4:5' : 'Story 9:16'}</Text></Pressable>)}</View>
      <ScrollView contentContainerStyle={{ alignItems: 'center', paddingVertical: 8 }}>
        <View style={{ borderRadius: 18, overflow: 'hidden', backgroundColor: overlay ? '#3B4A44' : 'transparent' }}>
          <View ref={ref} collapsable={false}>{data ? <ShareArt card={data} format={format} style={style} /> : null}</View>
        </View>
        {overlay ? <Text style={m.note}>On my photo: a transparent picture. Save it, then lay it over a photo in your photo or story editor.</Text> : null}
      </ScrollView>
      <Text style={m.note}>Made on your phone. Nothing is posted until you choose where it goes. No balances, e-mail or health history.</Text>
      {error ? <Text accessibilityRole="alert" style={m.error}>{error}</Text> : null}{note ? <Text style={m.ok}>{note}</Text> : null}
      <View style={m.row}><View style={{ flex: 1 }}><ActionButton busy={busy === 'share'} label="Share" onPress={() => void send()} /></View><View style={{ flex: 1 }}><ActionButton busy={busy === 'save'} label="Save" tone="light" onPress={() => void save()} /></View></View>
      {isCampaign ? <ActionButton label="Send link as a message" tone="light" onPress={() => void sendLink()} /> : null}
      <Pressable accessibilityRole="button" onPress={() => { setError(''); setNote(''); onClose(); }} style={m.close}><Text style={m.closeText}>Close</Text></Pressable>
    </View></View>
  </Modal>;
}

const m = StyleSheet.create({
  backdrop: { backgroundColor: 'rgba(0,0,0,0.5)', flex: 1, justifyContent: 'flex-end' },
  sheet: { backgroundColor: colors.background, borderTopLeftRadius: 24, borderTopRightRadius: 24, gap: 8, maxHeight: '96%', padding: 18 },
  title: { color: colors.forest, fontSize: 18, fontWeight: '900' }, note: { color: colors.muted, fontSize: 11, lineHeight: 15, marginTop: 6 },
  toggle: { backgroundColor: '#E6E9E1', borderRadius: 12, flexDirection: 'row', padding: 3 }, tab: { alignItems: 'center', borderRadius: 10, flex: 1, minHeight: 38, justifyContent: 'center', paddingHorizontal: 2 }, tabOn: { backgroundColor: colors.forest }, tabText: { color: colors.forest, fontSize: 12, fontWeight: '800' }, tabTextOn: { color: '#FFFFFF' },
  error: { color: colors.danger, fontSize: 12 }, ok: { color: colors.forest, fontSize: 12, fontWeight: '800' }, row: { flexDirection: 'row', gap: 10 }, close: { alignItems: 'center', minHeight: 44, justifyContent: 'center' }, closeText: { color: colors.forest, fontSize: 14, fontWeight: '800' },
});
