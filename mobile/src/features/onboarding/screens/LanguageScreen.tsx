import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useStrings, type Language } from '../../../i18n';
import {
  AppMark,
  AppText,
  Button,
  ChoiceRow,
  Screen,
  radius,
  spacing,
  useColors,
} from '../../../ui';
import { useOnboarding } from '../hooks/useOnboarding';

export interface LanguageScreenProps {
  /** Updates the app's strings right away. */
  onLanguage: (language: Language) => void;
  onDone: () => void;
}

/** Welcome and language choice, right after sign-in. */
export function LanguageScreen({
  onLanguage,
  onDone,
}: LanguageScreenProps): React.JSX.Element {
  const s = useStrings();
  const colors = useColors();
  const onboarding = useOnboarding();
  const [language, setLanguage] = useState<Language>(
    onboarding.profile?.language ?? 'en',
  );
  const [busy, setBusy] = useState(false);

  const choose = (l: Language) => {
    setLanguage(l);
    onLanguage(l);
  };

  const start = async () => {
    setBusy(true);
    await onboarding.setLanguage(language);
    await onboarding.setStep('about_you');
    setBusy(false);
    onDone();
  };

  return (
    <Screen
      testID="language"
      footer={
        <Button
          testID="start"
          label={s.welcome.start}
          busy={busy}
          onPress={start}
        />
      }
    >
      <AppMark size={48} />
      <View>
        <AppText variant="headlineMedium" accessibilityRole="header">
          {s.welcome.title}
        </AppText>
        <AppText variant="headlineMedium" color="primary">
          {s.welcome.titleAccent}
        </AppText>
      </View>
      <AppText variant="bodyLarge" color="onSurfaceVariant">
        {s.welcome.body}
      </AppText>
      <View
        style={[styles.trust, { backgroundColor: colors.primaryContainer }]}
      >
        <AppText variant="titleMedium" color="onPrimaryContainer">
          ✓ {s.welcome.trustTitle}
        </AppText>
        <AppText variant="bodyMedium" color="onPrimaryContainer">
          {s.welcome.trustBody}
        </AppText>
      </View>
      <AppText
        variant="labelLarge"
        color="onSurfaceVariant"
        style={styles.label}
      >
        {s.welcome.chooseLanguage}
      </AppText>
      <ChoiceRow
        testID="lang-en"
        label={s.language.enNative}
        detail={s.language.en}
        selected={language === 'en'}
        onPress={() => choose('en')}
      />
      <ChoiceRow
        testID="lang-ml"
        label={s.language.mlNative}
        detail={s.language.ml}
        selected={language === 'ml'}
        onPress={() => choose('ml')}
      />
      <ChoiceRow
        testID="lang-hi"
        label={s.language.hiNative}
        detail={s.language.hi}
        selected={language === 'hi'}
        onPress={() => choose('hi')}
      />
      {onboarding.failed ? (
        <AppText variant="bodyMedium" color="error">
          {s.common.somethingWrong}
        </AppText>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  trust: { borderRadius: radius.md, padding: spacing.lg, gap: spacing.xs },
  label: { marginTop: spacing.lg },
});
