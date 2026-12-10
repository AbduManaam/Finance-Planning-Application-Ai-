import React, { useState } from 'react';
import { useStrings } from '../../../i18n';
import { AppText, ChoiceRow, Screen } from '../../../ui';
import { StepFooter } from '../components/StepFooter';
import { TOTAL_STEPS } from '../hooks/steps';
import { useOnboarding, type AgeBand } from '../hooks/useOnboarding';

const BANDS: AgeBand[] = ['18_24', '25_34', '35_44', '45_59', '60_plus'];

export interface StepProps {
  onNext: () => void;
  onBack: () => void;
}

/**
 * Step 1: age band. Optional (FR-79), but PayPlan is 18+ only in v1 (Q-I,
 * DPDP Act): "Under 18" is explained and stops here, and saves nothing.
 */
export function AgeScreen({ onNext, onBack }: StepProps): React.JSX.Element {
  const s = useStrings();
  const o = useOnboarding();
  const selected = o.profile?.ageBand ?? null;
  const [under18, setUnder18] = useState(false);

  return (
    <Screen
      testID="age"
      title={s.age.title}
      subtitle={s.age.subtitle}
      step={{ current: 1, total: TOTAL_STEPS }}
      onBack={onBack}
      footer={
        <StepFooter
          canNext={selected !== null && !under18}
          onNext={onNext}
          onSkip={onNext}
          canSkip={!under18}
        />
      }
    >
      <ChoiceRow
        testID="age-under-18"
        label={s.age.under18}
        selected={under18}
        onPress={() => setUnder18(true)}
      />
      {BANDS.map(band => (
        <ChoiceRow
          key={band}
          testID={`age-${band}`}
          label={s.age.bands[band]}
          selected={!under18 && selected === band}
          onPress={() => {
            setUnder18(false);
            o.setAboutYou(band, o.profile?.occupation ?? null);
          }}
        />
      ))}
      {under18 ? (
        <AppText testID="under-18-note" variant="bodyLarge" color="error">
          {s.age.under18Note}
        </AppText>
      ) : null}
      {o.failed ? (
        <AppText variant="bodyMedium" color="error">
          {s.common.somethingWrong}
        </AppText>
      ) : null}
    </Screen>
  );
}
