import * as Haptics from 'expo-haptics';
import type { ReactNode } from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';

import { colors } from '../theme';

export function PageHeader({ eyebrow, title, intro, action }: { eyebrow: string; title: string; intro?: string; action?: ReactNode }) {
  return <View style={styles.header}><View style={styles.headerCopy}><Text style={styles.eyebrow}>{eyebrow}</Text><Text style={styles.title}>{title}</Text>{intro ? <Text style={styles.intro}>{intro}</Text> : null}</View>{action}</View>;
}

export function ActionButton({ label, onPress, busy = false, disabled = false, tone = 'dark' }: { label: string; onPress: () => void | Promise<void>; busy?: boolean; disabled?: boolean; tone?: 'dark' | 'light' | 'lime' }) {
  const inactive = busy || disabled;
  return <TouchableOpacity accessibilityRole="button" activeOpacity={0.82} disabled={inactive} onPress={() => { void Haptics.selectionAsync(); void onPress(); }} style={[styles.button, styles[`${tone}Button`], inactive && styles.disabled]}>{busy ? <ActivityIndicator color={tone === 'dark' ? '#FFFFFF' : colors.forest} /> : <Text style={[styles.buttonText, tone !== 'dark' && styles.lightButtonText]}>{label}</Text>}</TouchableOpacity>;
}

export function StatusPill({ label, tone = 'neutral' }: { label: string; tone?: 'success' | 'warning' | 'neutral' | 'danger' }) {
  return <View style={[styles.pill, styles[`${tone}Pill`]]}><Text style={[styles.pillText, styles[`${tone}PillText`]]}>{label}</Text></View>;
}

export function StatePanel({ title, body, action }: { title: string; body: string; action?: ReactNode }) {
  return <View style={styles.state}><Text style={styles.stateTitle}>{title}</Text><Text style={styles.stateBody}>{body}</Text>{action ? <View style={styles.stateAction}>{action}</View> : null}</View>;
}

export function SectionTitle({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return <View style={styles.sectionRow}><Text style={styles.sectionTitle}>{children}</Text>{aside}</View>;
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', justifyContent: 'space-between' }, headerCopy: { flex: 1 }, eyebrow: { color: colors.moss, fontSize: 10, fontWeight: '900', letterSpacing: 2.2 },
  title: { color: colors.ink, fontSize: 39, fontWeight: '900', letterSpacing: -1.6, lineHeight: 43, marginTop: 7 }, intro: { color: colors.muted, fontSize: 15, lineHeight: 23, marginTop: 11, maxWidth: 520 },
  button: { alignItems: 'center', borderRadius: 16, justifyContent: 'center', minHeight: 54, paddingHorizontal: 20 }, darkButton: { backgroundColor: colors.forest }, lightButton: { backgroundColor: colors.card, borderColor: colors.border, borderWidth: 1 }, limeButton: { backgroundColor: colors.lime }, disabled: { opacity: 0.46 }, buttonText: { color: '#FFFFFF', fontSize: 14, fontWeight: '900' }, lightButtonText: { color: colors.forest },
  pill: { alignSelf: 'flex-start', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6 }, pillText: { fontSize: 9, fontWeight: '900', letterSpacing: 1.1 }, successPill: { backgroundColor: '#DCECC3' }, successPillText: { color: colors.forest }, warningPill: { backgroundColor: '#F5E7BD' }, warningPillText: { color: '#745B13' }, neutralPill: { backgroundColor: '#E8ECE7' }, neutralPillText: { color: colors.muted }, dangerPill: { backgroundColor: '#F7D9D2' }, dangerPillText: { color: colors.danger },
  state: { backgroundColor: colors.card, borderColor: colors.border, borderRadius: 20, borderWidth: 1, padding: 21 }, stateTitle: { color: colors.ink, fontSize: 18, fontWeight: '900' }, stateBody: { color: colors.muted, fontSize: 14, lineHeight: 21, marginTop: 7 }, stateAction: { marginTop: 16 },
  sectionRow: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginBottom: 13, marginTop: 31 }, sectionTitle: { color: colors.ink, fontSize: 20, fontWeight: '900', letterSpacing: -0.3 },
});
