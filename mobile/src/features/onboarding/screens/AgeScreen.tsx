import React from 'react';
import { useStrings } from '../../../i18n';
import { AppText, Button, ChoiceRow, Screen } from '../../../ui';
import { TOTAL_STEPS } from '../hooks/steps';
import { useOnboarding, type AgeBand } from '../hooks/useOnboarding';

const BANDS: AgeBand[] = ['18_24', '25_34', '35_44', '45_59', '60_plus'];

export interface StepProps {
  onNext: () => void;
  onBack: () => void;
}

/** Step 1: age band. */
export function AgeScreen({ onNext, onBack }: StepProps): React.JSX.Element {
  const s = useStrings();
  const o = useOnboarding();
  const selected = o.profile?.ageBand ?? null;

  return (
    <Screen
      testID="age"
      title={s.age.title}
      subtitle={s.age.subtitle}
      step={{ current: 1, total: TOTAL_STEPS }}
      onBack={onBack}
      footer={
        <Button
          testID="next"
          label={s.common.next}
          disabled={selected === null}
          onPress={onNext}
        />
      }
    >
      {BANDS.map(band => (
        <ChoiceRow
          key={band}
          testID={`age-${band}`}
          label={s.age.bands[band]}
          selected={selected === band}
          onPress={() => o.setAboutYou(band, o.profile?.occupation ?? null)}
        />
      ))}
      {o.failed ? (
        <AppText variant="bodyMedium" color="error">
          {s.common.somethingWrong}
        </AppText>
      ) : null}
    </Screen>
  );
}
