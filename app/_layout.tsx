import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { colors } from '../src/theme';

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }}>
        <Stack.Screen name="index" />
        <Stack.Screen name="onboarding" />
        <Stack.Screen name="auth" />
        <Stack.Screen name="friends" />
        <Stack.Screen name="feedback" />
        <Stack.Screen name="wallet" />
        <Stack.Screen name="wallet-info" />
        <Stack.Screen name="wallet-deposit" />
        <Stack.Screen name="wallet-withdraw" />
        <Stack.Screen name="wallet-transaction" />
        <Stack.Screen name="campaign-funding" />
        <Stack.Screen name="sponsor" />
        <Stack.Screen name="sponsor-dashboard" />
        <Stack.Screen name="claims" />
        <Stack.Screen name="challenges/[id]" />
        <Stack.Screen name="community/[id]" />
        <Stack.Screen name="community-challenges/new" />
        <Stack.Screen name="community-challenges/[id]" />
        <Stack.Screen name="community/create" />
        <Stack.Screen name="community/join" />
        <Stack.Screen name="settings" />
        <Stack.Screen name="(tabs)" />
      </Stack>
    </SafeAreaProvider>
  );
}
