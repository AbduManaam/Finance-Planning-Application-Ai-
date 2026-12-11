import React from 'react';
import { StyleSheet } from 'react-native';
import { useStrings } from '../../../i18n';
import {
  AppText,
  Button,
  Card,
  FontChoices,
  Screen,
  asFont,
  spacing,
  type FontChoice,
} from '../../../ui';
import { useOnboarding } from '../hooks/useOnboarding';

export interface FontScreenProps {
  /** Redraws the app in the font right away. */
  onFont: (font: FontChoice) => void;
  onNext: () => void;
  onBack: () => void;
}

/** Right after the language: the text font, with a preview. Saved on every tap. */
export function FontScreen({
  onFont,
  onNext,
  onBack,
}: FontScreenProps): React.JSX.Element {
  const s = useStrings();
  const o = useOnboarding();
  const font = asFont(o.profile?.font);

  const choose = (f: FontChoice) => {
    onFont(f);
    o.setFont(f);
  };

  return (
    <Screen
      testID="font"
      title={s.font.title}
      subtitle={s.font.subtitle}
      onBack={onBack}
      footer={
        <Button testID="font-next" label={s.font.next} onPress={onNext} />
      }
    >
      <Card style={styles.preview}>
        <AppText testID="font-sample" variant="headlineMedium" font={font}>
          {s.font.sample}
        </AppText>
      </Card>
      <FontChoices
        testID="font"
        value={font}
        names={s.font.names}
        details={s.font.details}
        onChoose={choose}
      />
      {o.failed ? (
        <AppText variant="bodyMedium" color="error">
          {s.common.somethingWrong}
        </AppText>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  preview: { padding: spacing.lg },
});
