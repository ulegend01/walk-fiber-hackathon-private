import { Tabs } from 'expo-router';
import { Text } from 'react-native';

import { colors } from '../../src/theme';

const icons: Record<string, string> = {
  index: '●',
  challenges: '◆',
  community: '◎',
  profile: '◐',
};

export default function TabLayout() {
  return (
    <Tabs
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarActiveTintColor: colors.forest,
        tabBarInactiveTintColor: colors.muted,
        tabBarStyle: { backgroundColor: colors.card, borderTopColor: colors.border, height: 66, paddingTop: 7 },
        tabBarLabelStyle: { fontSize: 11, fontWeight: '700', paddingBottom: 8 },
        tabBarIcon: ({ color }) => <Text style={{ color, fontSize: 17 }}>{icons[route.name] ?? '•'}</Text>,
      })}
    >
      <Tabs.Screen name="index" options={{ title: 'Today' }} />
      <Tabs.Screen name="challenges" options={{ title: 'Challenges' }} />
      <Tabs.Screen name="community" options={{ title: 'Community' }} />
      <Tabs.Screen name="profile" options={{ title: 'You' }} />
    </Tabs>
  );
}
