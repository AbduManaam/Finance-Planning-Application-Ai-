import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useStrings } from '../../../i18n';
import { AppText, Button, Screen, spacing } from '../../../ui';
import { useSmsSetup } from '../hooks/useSmsSetup';

/**
 * PayPlan's own disclosure before Android's SMS prompt (Play policy, FR-27).
 * Everything here is also in docs/play/sms-permission-declaration.md §3.
 */
export function SmsSetupScreen({
  onDone,
  onBack,
  onOpenPhoneSettings,
}: {
  /** After Allow (tracking on) or Not now. */
  onDone: (on: boolean) => void;
  onBack: () => void;
  onOpenPhoneSettings: () => void;
}): React.JSX.Element {
  const s = useStrings();
  const setup = useSmsSetup();

  return (
    <Screen
      testID="sms-setup"
      title={s.sms.setupTitle}
      onBack={onBack}
      footer={
        <View style={styles.footer}>
          <Button
            testID="sms-allow"
            label={s.sms.allow}
            busy={setup.busy}
            disabled={!setup.loaded}
            onPress={async () => {
              if (await setup.allow()) {
                onDone(true);
              }
            }}
          />
          <Button
            testID="sms-not-now"
            variant="text"
            label={s.sms.notNow}
            disabled={setup.busy}
            onPress={async () => {
              await setup.notNow();
              onDone(false);
            }}
          />
        </View>
      }
    >
      <AppText variant="bodyLarge">{s.sms.setupBody}</AppText>
      {s.sms.points.map(point => (
        <View key={point} style={styles.point}>
          <AppText variant="bodyLarge" importantForAccessibility="no">
            •
          </AppText>
          <AppText variant="bodyMedium" style={styles.pointText}>
            {point}
          </AppText>
        </View>
      ))}
      {setup.denied ? (
        <View style={styles.denied} accessibilityLiveRegion="polite">
          <AppText testID="sms-denied" variant="bodyMedium" color="error">
            {s.sms.denied}
          </AppText>
          <Button
            testID="sms-phone-settings"
            variant="secondary"
            label={s.sms.openPhoneSettings}
            onPress={onOpenPhoneSettings}
          />
        </View>
      ) : null}
      {setup.failed ? (
        <AppText variant="bodyMedium" color="error">
          {s.common.somethingWrong}
        </AppText>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  footer: { gap: spacing.sm },
  point: { flexDirection: 'row', gap: spacing.sm },
  pointText: { flex: 1 },
  denied: { gap: spacing.sm },
});
