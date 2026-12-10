import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { useStrings } from '../../../i18n';
import { AppText, Screen, spacing, useColors } from '../../../ui';
import { useOnboarding } from '../hooks/useOnboarding';

/** End of the inputs. The rule list (next batch) replaces this screen. */
export function OnboardingDoneScreen(): React.JSX.Element {
  const s = useStrings();
  const colors = useColors();
  const { setStep } = useOnboarding();

  useEffect(() => {
    setStep('done');
  }, [setStep]);

  return (
    <Screen testID="onboarding-done">
      <View style={styles.center}>
        <View
          style={[styles.tick, { backgroundColor: colors.primaryContainer }]}
        >
          <AppText variant="headlineMedium" color="primary">
            ✓
          </AppText>
        </View>
        <AppText
          variant="headlineMedium"
          accessibilityRole="header"
          style={styles.text}
        >
          {s.onboardingDone.title}
        </AppText>
        <AppText
          variant="bodyLarge"
          color="onSurfaceVariant"
          style={styles.text}
        >
          {s.onboardingDone.body}
        </AppText>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', gap: spacing.md, marginTop: spacing.xxl * 2 },
  tick: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: { textAlign: 'center' },
});
