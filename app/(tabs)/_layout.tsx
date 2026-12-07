import { Tabs } from 'expo-router';
import { Award, Footprints, UserRound, UsersRound } from 'lucide-react-native';

import { colors } from '../../src/theme';

const icons = { index: Footprints, challenges: Award, community: UsersRound, profile: UserRound } as const;

export default function TabLayout() {
  return (
    <Tabs
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarActiveTintColor: colors.forest,
        tabBarInactiveTintColor: colors.muted,
        tabBarStyle: { backgroundColor: '#FFFEFA', borderTopColor: colors.border, height: 72, paddingTop: 8 },
        tabBarLabelStyle: { fontSize: 10, fontWeight: '800', paddingBottom: 9 },
        tabBarIcon: ({ color, focused }) => { const Icon = icons[route.name as keyof typeof icons] ?? Footprints; return <Icon color={color} fill={focused ? colors.lime : 'transparent'} size={20} strokeWidth={focused ? 2.6 : 2} />; },
      })}
    >
      <Tabs.Screen name="index" options={{ title: 'Today' }} />
      <Tabs.Screen name="challenges" options={{ title: 'Challenges' }} />
      <Tabs.Screen name="community" options={{ title: 'Community' }} />
      <Tabs.Screen name="profile" options={{ title: 'You' }} />
    </Tabs>
  );
}
