import { Stack, router, usePathname } from 'expo-router';
import { useEffect, useRef } from 'react';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { Text, View } from 'react-native';
import { track } from '../src/data/analytics';
import { useAccountGeneration } from '../src/data/refresh';
import { colors } from '../src/theme';

// A build pointed at a loopback server is the isolated FIXTURE environment: say so on every screen, so it can never be mistaken for the live service.
const FIXTURE_BUILD = /^http:\/\/(127\.0\.0\.1|localhost)/.test(process.env.EXPO_PUBLIC_WALK_API_URL ?? '');

export default function RootLayout() {
  // Whenever the signed-in account changes (sign-out, sign-in, expired session) every screen opened above the tabs - wallet, campaign, review, sponsor builder, friend or community pages - is closed, so nothing the previous account loaded can stay on screen. The tabs themselves are rebuilt empty.
  const generation = useAccountGeneration();
  const seen = useRef(generation);
  const pathname = usePathname();
  useEffect(() => { track('app_open'); }, []);
  useEffect(() => { track('screen_view', { screen: pathname.replace(/[^A-Za-z0-9/_-]/g, '').slice(0, 38) || 'home' }); }, [pathname]);
  useEffect(() => {
    if (generation === seen.current) return;
    seen.current = generation;
    try { if (router.canDismiss()) router.dismissAll(); } catch { /* navigator not ready: nothing is open above the tabs */ }
  }, [generation]);
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      {FIXTURE_BUILD ? <View accessibilityRole="alert" style={{ backgroundColor: '#8A2A1B', paddingTop: 30, paddingBottom: 6 }}><Text style={{ color: '#FFFFFF', fontSize: 12, fontWeight: '900', textAlign: 'center' }}>FIXTURE ENVIRONMENT · synthetic data · mock payments · not the live Walk</Text></View> : null}
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }}>
        <Stack.Screen name="index" />
        <Stack.Screen name="welcome" />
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
