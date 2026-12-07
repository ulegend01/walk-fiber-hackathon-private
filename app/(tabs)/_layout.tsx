import { Tabs } from 'expo-router';
import { Award, Footprints, UserRound, UsersRound } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors } from '../../src/theme';

const icons = { index: Footprints, challenges: Award, community: UsersRound, profile: UserRound } as const;

export default function TabLayout() {
  const insets = useSafeAreaInsets();
  return (
    <Tabs
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarActiveTintColor: colors.forest,
        tabBarInactiveTintColor: colors.muted,
        tabBarStyle: { backgroundColor: '#FFFEFA', borderTopColor: colors.border, height: 60 + insets.bottom, paddingTop: 6, paddingBottom: Math.max(insets.bottom, 6) },
        tabBarLabelStyle: { fontSize: 10, fontWeight: '800', marginBottom: 3 },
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
