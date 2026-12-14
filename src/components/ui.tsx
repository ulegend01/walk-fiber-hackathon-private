import * as Haptics from 'expo-haptics';
import { useState, type ReactNode } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors } from '../theme';

export function PageFrame({ children, scroll = true, contentStyle, refreshControl }: {
  children: ReactNode; scroll?: boolean; contentStyle?: object; refreshControl?: ReactNode;
}) {
  return <SafeAreaView edges={['top']} style={styles.frame}>
    {scroll
      ? <ScrollView contentContainerStyle={[styles.pageContent, contentStyle]} keyboardShouldPersistTaps="handled" refreshControl={refreshControl as never}>{children}</ScrollView>
      : children}
  </SafeAreaView>;
}

export function PageHeader({ eyebrow, title, intro, action }: { eyebrow?: string; title: string; intro?: string; action?: ReactNode }) {
  return <View style={styles.header}><View style={styles.headerCopy}>{eyebrow ? <Text style={styles.eyebrow}>{eyebrow}</Text> : null}<Text style={styles.title}>{title}</Text>{intro ? <Text style={styles.intro}>{intro}</Text> : null}</View>{action}</View>;
}

export function ActionButton({ label, onPress, busy = false, disabled = false, tone = 'dark' }: { label: string; onPress: () => void | Promise<void>; busy?: boolean; disabled?: boolean; tone?: 'dark' | 'light' | 'lime' }) {
  const inactive = busy || disabled;
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled: inactive, busy }} disabled={inactive} onPress={() => { void Haptics.selectionAsync(); void onPress(); }} style={({ pressed }) => [styles.button, styles[`${tone}Button`], inactive && styles.disabled, pressed && !inactive && styles.pressed]}>
    {busy ? <ActivityIndicator color={inactive ? colors.forest : tone === 'dark' ? '#FFFFFF' : colors.forest} /> : <Text style={[styles.buttonText, tone !== 'dark' && styles.lightButtonText, inactive && styles.disabledText]}>{label}</Text>}
  </Pressable>;
}

export function TextAction({ label, onPress, disabled = false }: { label: string; onPress: () => void; disabled?: boolean }) {
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} style={({ pressed }) => [styles.textAction, disabled && styles.textActionDisabled, pressed && !disabled && styles.pressed]}><Text style={styles.textActionLabel}>{label}</Text></Pressable>;
}

export function StatusPill({ label, tone = 'neutral' }: { label: string; tone?: 'success' | 'warning' | 'neutral' | 'danger' }) {
  return <View style={[styles.pill, styles[`${tone}Pill`]]}><Text style={[styles.pillText, styles[`${tone}PillText`]]}>{label}</Text></View>;
}

export function StatePanel({ title, body, action }: { title: string; body: string; action?: ReactNode }) {
  return <View style={styles.state}><Text style={styles.stateTitle}>{title}</Text>{body ? <Text style={styles.stateBody}>{body}</Text> : null}{action ? <View style={styles.stateAction}>{action}</View> : null}</View>;
}

export function SectionTitle({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return <View style={styles.sectionRow}><Text style={styles.sectionTitle}>{children}</Text>{aside}</View>;
}

/** Secondary explanation, collapsed by default: one tap on the heading opens it. Required disclosures belong in plain view, not here. */
export function Disclosure({ title, children, defaultOpen = false }: { title: string; children: ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  return <View style={styles.disclosure}><Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpen(value => !value)} style={styles.disclosureHead}><Text style={styles.disclosureTitle}>{title}</Text><Text style={styles.disclosureMark}>{open ? '−' : '+'}</Text></Pressable>{open ? <View style={styles.disclosureBody}>{children}</View> : null}</View>;
}

export function Avatar({ name, size = 54, uri }: { name: string; size?: number; uri?: string | null }) {
  const initials = name.trim().split(/\s+/).slice(0, 2).map(part => part[0]?.toUpperCase() ?? '').join('') || 'W';
  return <View accessible accessibilityRole="image" accessibilityLabel={`${name || 'Walk'} profile`} style={[styles.avatar, { width: size, height: size, borderRadius: size / 2 }]}>{uri ? <Image source={{ uri }} style={{ width: size, height: size, borderRadius: size / 2 }} /> : <Text style={[styles.avatarText, { fontSize: size * 0.34 }]}>{initials}</Text>}</View>;
}

const styles = StyleSheet.create({
  frame: { flex: 1, backgroundColor: colors.background }, pageContent: { paddingHorizontal: 22, paddingTop: 14, paddingBottom: 32 },
  header: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, marginBottom: 22 }, headerCopy: { flex: 1 }, eyebrow: { color: colors.moss, fontSize: 10, fontWeight: '900', letterSpacing: 2 },
  title: { color: colors.ink, fontSize: 31, fontWeight: '900', letterSpacing: -1.1, lineHeight: 36, marginTop: 6 }, intro: { color: colors.muted, fontSize: 14, lineHeight: 21, marginTop: 8, maxWidth: 520 },
  button: { alignItems: 'center', borderRadius: 15, justifyContent: 'center', minHeight: 50, paddingHorizontal: 18 }, darkButton: { backgroundColor: colors.forest }, lightButton: { backgroundColor: colors.card, borderColor: colors.border, borderWidth: 1 }, limeButton: { backgroundColor: colors.lime }, disabled: { backgroundColor: '#D9DFD7', borderColor: '#BBC5BB', borderWidth: 1, opacity: 1 }, disabledText: { color: '#3F554A' }, pressed: { opacity: 0.82, transform: [{ scale: 0.99 }] }, buttonText: { color: '#FFFFFF', fontSize: 14, fontWeight: '900' }, lightButtonText: { color: colors.forest },
  textAction: { alignItems: 'center', justifyContent: 'center', minHeight: 44, paddingHorizontal: 10 }, textActionDisabled: { opacity: 0.45 }, textActionLabel: { color: colors.forest, fontSize: 13, fontWeight: '800' },
  pill: { alignSelf: 'flex-start', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6 }, pillText: { fontSize: 9, fontWeight: '900', letterSpacing: 0.8 }, successPill: { backgroundColor: '#DCECC3' }, successPillText: { color: colors.forest }, warningPill: { backgroundColor: '#F5E7BD' }, warningPillText: { color: '#745B13' }, neutralPill: { backgroundColor: '#E8ECE7' }, neutralPillText: { color: '#4B5E54' }, dangerPill: { backgroundColor: '#F7D9D2' }, dangerPillText: { color: colors.danger },
  state: { backgroundColor: colors.card, borderColor: colors.border, borderRadius: 18, borderWidth: 1, padding: 18 }, stateTitle: { color: colors.ink, fontSize: 17, fontWeight: '900' }, stateBody: { color: colors.muted, fontSize: 14, lineHeight: 21, marginTop: 6 }, stateAction: { marginTop: 13 },
  sectionRow: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: 4, justifyContent: 'space-between', marginBottom: 12, marginTop: 26 }, sectionTitle: { color: colors.ink, fontSize: 19, fontWeight: '900', letterSpacing: -0.3 },
  disclosure: { backgroundColor: colors.card, borderColor: colors.border, borderRadius: 14, borderWidth: 1, marginTop: 12, paddingHorizontal: 14 }, disclosureHead: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', minHeight: 48 }, disclosureTitle: { color: colors.forest, fontSize: 14, fontWeight: '800' }, disclosureMark: { color: colors.forest, fontSize: 22, fontWeight: '700', paddingHorizontal: 6 }, disclosureBody: { gap: 8, paddingBottom: 14 },
  avatar: { alignItems: 'center', backgroundColor: colors.lime, justifyContent: 'center' }, avatarText: { color: colors.forest, fontWeight: '900' },
});
