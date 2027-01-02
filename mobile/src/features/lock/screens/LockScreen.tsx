import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { useStrings } from '../../../i18n';
import { AppMark, AppText, Button, Screen, spacing } from '../../../ui';

/**
 * Covers every other screen while the app lock is on and an unlock is due
 * (FR-3). It asks for the phone's unlock as soon as it shows ("reopening the
 * app asks for unlock"); the button asks again after the user cancelled.
 */
export function LockScreen({
  onUnlock,
  autoPrompt = true,
}: {
  onUnlock: () => void;
  autoPrompt?: boolean;
}): React.JSX.Element {
  const s = useStrings();
  useEffect(() => {
    if (autoPrompt) {
      onUnlock();
    }
    // Ask once when active and gated; later asks come from the button.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoPrompt]);
  return (
    <Screen
      testID="lock-screen"
      footer={
        <Button testID="unlock" label={s.lock.unlock} onPress={onUnlock} />
      }
    >
      <View style={styles.top}>
        <AppMark />
        <AppText variant="headlineMedium" color="primary">
          {s.appName}
        </AppText>
        <AppText variant="titleLarge" accessibilityRole="header">
          {s.lock.title}
        </AppText>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  top: { gap: spacing.md, paddingTop: spacing.xl },
});
