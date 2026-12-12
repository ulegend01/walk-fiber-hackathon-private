import { Redirect } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { getApiToken, getSharedUser } from '../src/api/client';
import { getProfile, saveProfile } from '../src/data/database';
import { getOnboarding, setOnboarding, stepRoute } from '../src/data/onboarding';
import { getOrCreateLocalSubjectId } from '../src/data/session';
import { colors } from '../src/theme';

/**
 * Decides where a launch goes. A saved session counts as much as a local profile: a signed-in person is never sent back to the welcome
 * screen, and an interrupted setup resumes at the step it stopped on. People who installed earlier have no setup state and go straight to Home.
 */
export default function EntryRoute() {
  const [destination, setDestination] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    void (async () => {
      const subjectId = await getOrCreateLocalSubjectId();
      let profile = await getProfile(subjectId);
      if (!profile && await getApiToken()) {
        // Signed in, but this phone has no profile yet (setup was cut short): rebuild it from the account instead of asking to sign in again.
        const user = await getSharedUser().catch(() => null);
        if (user) {
          await saveProfile(subjectId, { displayName: user.displayName.slice(0, 40), handle: user.handle.slice(0, 20), bio: '', dailyStepGoal: user.dailyStepGoal ?? 8000, avatarUri: null });
          await setOnboarding({ step: user.dailyStepGoal ? 'tracking' : 'goal' });
          profile = await getProfile(subjectId);
        }
      }
      const state = await getOnboarding();
      if (mounted) setDestination(profile ? stepRoute(state.step) : '/welcome');
    })();
    return () => { mounted = false; };
  }, []);

  if (destination) return <Redirect href={destination as never} />;
  return (
    <View style={styles.loading}>
      <ActivityIndicator color={colors.forest} size="large" />
    </View>
  );
}

const styles = StyleSheet.create({
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background },
});
