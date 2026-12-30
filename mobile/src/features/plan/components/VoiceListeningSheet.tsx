import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useStrings } from '../../../i18n';
import {
  AppText,
  Button,
  Chip,
  Sheet,
  radius,
  spacing,
  useColors,
} from '../../../ui';

export type VoiceLangOption = 'auto' | 'en' | 'ml' | 'hi';

/**
 * Live voice capture sheet shared by Add by voice (Home) and Ask:
 * lets the user switch between Auto / English / Malayalam / Hindi mid-capture,
 * shows live recognition text as the user speaks, and provides Done / Cancel.
 */
export function VoiceListeningSheet({
  visible,
  hint,
  partial,
  voiceLanguage = 'auto',
  onVoiceLanguage,
  onStop,
  onCancel,
}: {
  visible: boolean;
  hint: string;
  partial: string;
  voiceLanguage?: VoiceLangOption;
  onVoiceLanguage?: (lang: VoiceLangOption) => void;
  onStop: () => void;
  onCancel: () => void;
}): React.JSX.Element {
  const s = useStrings();
  const colors = useColors();
  const hasPartial = partial.trim() !== '';
  const options: { value: VoiceLangOption; label: string }[] = [
    { value: 'auto', label: s.home.voiceAuto },
    { value: 'en', label: s.language.enNative },
    { value: 'ml', label: s.language.mlNative },
    { value: 'hi', label: s.language.hiNative },
  ];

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
      {onVoiceLanguage ? (
        <View style={styles.langs}>
          {options.map(opt => (
            <Chip
              key={opt.value}
              testID={`voice-lang-${opt.value}`}
              label={opt.label}
              selected={voiceLanguage === opt.value}
              onPress={() => onVoiceLanguage(opt.value)}
            />
          ))}
        </View>
      ) : null}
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
  langs: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  transcript: {
    borderRadius: radius.md,
    padding: spacing.lg,
    minHeight: 72,
    justifyContent: 'center',
  },
  actions: { gap: spacing.xs },
});
