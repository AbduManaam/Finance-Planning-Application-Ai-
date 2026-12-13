import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useStrings } from '../../../i18n';
import {
  AppText,
  Button,
  Sheet,
  radius,
  spacing,
  useColors,
} from '../../../ui';

/**
 * Live voice capture sheet shared by Add by voice (Home) and Ask:
 * shows partial recognition text as the user speaks, with Done (stop & submit)
 * and Cancel controls so the user is never left guessing whether the mic heard them.
 */
export function VoiceListeningSheet({
  visible,
  hint,
  partial,
  onStop,
  onCancel,
}: {
  visible: boolean;
  hint: string;
  partial: string;
  onStop: () => void;
  onCancel: () => void;
}): React.JSX.Element {
  const s = useStrings();
  const colors = useColors();
  const hasPartial = partial.trim() !== '';

  return (
    <Sheet
      visible={visible}
      title={s.home.voiceSheetTitle}
      subtitle={hint}
      onClose={onCancel}
      footer={
        <View style={styles.actions}>
          <Button
            testID="voice-stop"
            label={s.home.voiceDone}
            onPress={onStop}
          />
          <Button
            testID="voice-cancel"
            variant="text"
            label={s.common.cancel}
            onPress={onCancel}
          />
        </View>
      }
    >
      <View
        style={[styles.transcript, { backgroundColor: colors.surfaceVariant }]}
      >
        <AppText
          testID="voice-partial"
          variant="bodyLarge"
          color={hasPartial ? 'onSurface' : 'onSurfaceVariant'}
          accessibilityLiveRegion="polite"
        >
          {hasPartial ? partial : s.home.voiceSpeakNow}
        </AppText>
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  transcript: {
    borderRadius: radius.md,
    padding: spacing.lg,
    minHeight: 72,
    justifyContent: 'center',
  },
  actions: { gap: spacing.xs },
});
