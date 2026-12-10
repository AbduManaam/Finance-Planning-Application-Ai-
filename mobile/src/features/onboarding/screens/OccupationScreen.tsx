import React from 'react';
import { useStrings } from '../../../i18n';
import { AppText, ChoiceRow, Screen } from '../../../ui';
import { StepFooter } from '../components/StepFooter';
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

/** Step 2: occupation (drives the recommended rule). Optional (FR-79). */
export function OccupationScreen({
  onNext,
  onBack,
  finishing = false,
}: StepProps & {
  /** Opened from Home's "Finish setup": onboarding is already done. */
  finishing?: boolean;
}): React.JSX.Element {
  const s = useStrings();
  const o = useOnboarding();
  const selected = o.profile?.occupation ?? null;

  const next = async () => {
    if (!finishing) {
      await o.setStep('income');
    }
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
        <StepFooter canNext={selected !== null} onNext={next} onSkip={next} />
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
