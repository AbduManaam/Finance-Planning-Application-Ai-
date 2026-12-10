import React from 'react';
import { useStrings } from '../../../i18n';
import { AppText, Button, ChoiceRow, Screen } from '../../../ui';
import { TOTAL_STEPS } from '../hooks/steps';
import { useOnboarding, type Occupation } from '../hooks/useOnboarding';
import type { StepProps } from './AgeScreen';

const OCCUPATIONS: Occupation[] = [
  'student',
  'first_job',
  'salaried',
  'family',
  'freelancer',
  'retired',
  'other',
];

/** Step 2: occupation (drives the recommended rule). */
export function OccupationScreen({
  onNext,
  onBack,
}: StepProps): React.JSX.Element {
  const s = useStrings();
  const o = useOnboarding();
  const selected = o.profile?.occupation ?? null;

  const next = async () => {
    await o.setStep('income');
    onNext();
  };

  return (
    <Screen
      testID="occupation"
      title={s.occupation.title}
      subtitle={s.occupation.subtitle}
      step={{ current: 2, total: TOTAL_STEPS }}
      onBack={onBack}
      footer={
        <Button
          testID="next"
          label={s.common.next}
          disabled={selected === null}
          onPress={next}
        />
      }
    >
      {OCCUPATIONS.map(occ => (
        <ChoiceRow
          key={occ}
          testID={`occ-${occ}`}
          label={s.occupation.options[occ]}
          selected={selected === occ}
          onPress={() => o.setAboutYou(o.profile?.ageBand ?? null, occ)}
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
