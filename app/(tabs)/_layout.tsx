import { Tabs } from 'expo-router';
import { Award, BarChart3, House, UserRound, UsersRound } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAccountGeneration } from '../../src/data/refresh';
import { colors } from '../../src/theme';

const icons = { index: House, activity: BarChart3, challenges: Award, community: UsersRound, profile: UserRound } as const;

export default function TabLayout() {
  const insets = useSafeAreaInsets();
  const generation = useAccountGeneration(); // a new account gets brand-new tab screens: nothing the previous account loaded can still be on screen
  return (
    <Tabs
      key={generation}
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarActiveTintColor: colors.forest,
        tabBarInactiveTintColor: colors.muted,
        tabBarStyle: { backgroundColor: '#FFFEFA', borderTopColor: colors.border, height: 60 + insets.bottom, paddingTop: 6, paddingBottom: Math.max(insets.bottom, 6) },
        tabBarLabelStyle: { fontSize: 10, fontWeight: '800', marginBottom: 3 }, tabBarAllowFontScaling: false,
        tabBarIcon: ({ color, focused }) => { const Icon = icons[route.name as keyof typeof icons] ?? House; return <Icon color={color} fill={focused ? colors.lime : 'transparent'} size={20} strokeWidth={focused ? 2.6 : 2} />; },
      })}
    >
      <Tabs.Screen name="index" options={{ title: 'Home' }} />
      <Tabs.Screen name="activity" options={{ title: 'Activity' }} />
      <Tabs.Screen name="challenges" options={{ title: 'Challenges' }} />
      <Tabs.Screen name="community" options={{ title: 'Social' }} />
      <Tabs.Screen name="profile" options={{ title: 'You' }} />
    </Tabs>
  );
}
