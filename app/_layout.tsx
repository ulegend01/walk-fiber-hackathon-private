import { Stack, router, usePathname } from 'expo-router';
import { useEffect, useRef } from 'react';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { Pressable, Text, View } from 'react-native';
import { startAnalytics, track } from '../src/data/analytics';
import { useAccountGeneration } from '../src/data/refresh';
import { colors } from '../src/theme';

/** A screen that fails to render shows this instead of closing the whole app. */
export function ErrorBoundary({ retry }: { error: Error; retry: () => void }) {
  useEffect(() => { track('api_error', { code: 'render' }); }, []);
  return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28, backgroundColor: colors.background }}>
    <Text accessibilityRole="header" style={{ fontSize: 22, fontWeight: '700', color: colors.forest, textAlign: 'center' }}>This screen could not open</Text>
    <Text style={{ marginTop: 10, fontSize: 16, color: colors.forest, textAlign: 'center' }}>Nothing was lost. Try again, or go back to Home. If it keeps happening, tell us in Settings, Send feedback.</Text>
    <Pressable accessibilityRole="button" onPress={retry} style={{ marginTop: 22, backgroundColor: colors.forest, borderRadius: 14, paddingVertical: 14, paddingHorizontal: 28 }}><Text style={{ color: '#fff', fontWeight: '700', fontSize: 16 }}>Try again</Text></Pressable>
    <Pressable accessibilityRole="button" onPress={() => router.replace('/')} style={{ marginTop: 12, padding: 12 }}><Text style={{ color: colors.forest, fontWeight: '600', fontSize: 16 }}>Back to Home</Text></Pressable>
  </View>;
}

// A build pointed at a loopback server is the isolated FIXTURE environment: say so on every screen, so it can never be mistaken for the live service.
const FIXTURE_BUILD = /^http:\/\/(127\.0\.0\.1|localhost)/.test(process.env.EXPO_PUBLIC_WALK_API_URL ?? '');

export default function RootLayout() {
  // Whenever the signed-in account changes (sign-out, sign-in, expired session) every screen opened above the tabs - wallet, campaign, review, sponsor builder, friend or community pages - is closed, so nothing the previous account loaded can stay on screen. The tabs themselves are rebuilt empty.
  const generation = useAccountGeneration();
  const seen = useRef(generation);
  const pathname = usePathname();
  useEffect(() => { void startAnalytics(); }, []);
  useEffect(() => {
    // Sanitized crash reporting: a short code and the screen only, never the message or stack.
    const utils = (globalThis as { ErrorUtils?: { getGlobalHandler: () => (error: unknown, fatal?: boolean) => void; setGlobalHandler: (handler: (error: unknown, fatal?: boolean) => void) => void } }).ErrorUtils;
    const previous = utils?.getGlobalHandler?.();
    utils?.setGlobalHandler?.((error, fatal) => { track('app_error', { code: fatal ? 'js_fatal' : 'js_error', screen: pathname.replace(/[^A-Za-z0-9/_-]/g, '').slice(0, 38) || 'home' }); previous?.(error, fatal); });
    return () => { if (previous) utils?.setGlobalHandler?.(previous); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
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
        <Stack.Screen name="setup-goal" />
        <Stack.Screen name="setup-tracking" />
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
