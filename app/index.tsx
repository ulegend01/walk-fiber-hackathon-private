import { Redirect } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { getProfile } from '../src/data/database';
import { getOrCreateLocalSubjectId } from '../src/data/session';
import { colors } from '../src/theme';

export default function EntryRoute() {
  const [destination, setDestination] = useState<'onboarding' | 'app' | null>(null);

  useEffect(() => {
    let mounted = true;
    void (async () => {
      const subjectId = await getOrCreateLocalSubjectId();
      const profile = await getProfile(subjectId);
      if (mounted) setDestination(profile ? 'app' : 'onboarding');
    })();
    return () => { mounted = false; };
  }, []);

  if (destination === 'onboarding') return <Redirect href="/onboarding" />;
  if (destination === 'app') return <Redirect href="/(tabs)" />;
  return (
    <View style={styles.loading}>
      <ActivityIndicator color={colors.forest} size="large" />
    </View>
  );
}

const styles = StyleSheet.create({
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background },
});
