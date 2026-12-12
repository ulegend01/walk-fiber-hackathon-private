import { Link, router } from 'expo-router';
import { Flame, Trophy, UsersRound } from 'lucide-react-native';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ActionButton } from '../src/components/ui';
import { accountHref } from '../src/data/authPrompt';
import { colors } from '../src/theme';

const POINTS = [
  { Icon: Flame, title: 'Track your steps', body: 'Daily goals and streaks from Health Connect.' },
  { Icon: Trophy, title: 'Join challenges', body: 'Free ones, or sponsored for test rewards.' },
  { Icon: UsersRound, title: 'Walk together', body: 'Add friends and join groups. You choose what you share.' },
];

export default function WelcomeRoute() {
  return <SafeAreaView edges={['top', 'bottom']} style={styles.screen}><ScrollView contentContainerStyle={styles.content}>
    <Text style={styles.logo}>walk.</Text>
    <Text style={styles.title}>Move more. Together.</Text>
    <Text style={styles.intro}>Your steps, goals and friends in one place.</Text>
    <View style={styles.points}>{POINTS.map(({ Icon, title, body }) => <View key={title} style={styles.point}>
      <View style={styles.icon}><Icon color={colors.forest} size={20} /></View>
      <View style={{ flex: 1 }}><Text style={styles.pointTitle}>{title}</Text><Text style={styles.pointBody}>{body}</Text></View>
    </View>)}</View>
    <View style={styles.actions}>
      <ActionButton label="Create account" onPress={() => router.push(accountHref('general', '/(tabs)'))} />
      <ActionButton label="Sign in" tone="light" onPress={() => router.push(accountHref('general', '/(tabs)', 'login'))} />
      <Link href="/onboarding" style={styles.explore}>Look around first</Link>
    </View>
  </ScrollView></SafeAreaView>;
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.background, flex: 1 }, content: { padding: 24, paddingTop: 16, paddingBottom: 30 },
  logo: { color: colors.forest, fontSize: 32, fontWeight: '900', letterSpacing: -2, marginBottom: 28 },
  title: { color: colors.ink, fontSize: 34, fontWeight: '900', letterSpacing: -1 },
  intro: { color: colors.muted, fontSize: 16, lineHeight: 23, marginTop: 10 },
  points: { gap: 16, marginTop: 28 }, point: { alignItems: 'flex-start', flexDirection: 'row', gap: 14 },
  icon: { alignItems: 'center', backgroundColor: colors.lime, borderRadius: 22, height: 44, justifyContent: 'center', width: 44 },
  pointTitle: { color: colors.ink, fontSize: 16, fontWeight: '900' }, pointBody: { color: colors.muted, fontSize: 14, lineHeight: 20, marginTop: 2 },
  actions: { gap: 12, marginTop: 34 }, explore: { color: colors.forest, fontSize: 15, fontWeight: '800', minHeight: 48, paddingVertical: 12, textAlign: 'center', textDecorationLine: 'underline' },
});
