import React from 'react';
import { useStrings } from '../../../i18n';
import { AppText, Button, ChoiceRow, Screen, formatRupees } from '../../../ui';
import { TOTAL_STEPS } from '../hooks/steps';
import { useOnboarding } from '../hooks/useOnboarding';
import type { StepProps } from './AgeScreen';

/** Step 6 (only with 2+ incomes): which income pays the fixed costs first. */
export function PayerScreen({ onNext, onBack }: StepProps): React.JSX.Element {
  const s = useStrings();
  const o = useOnboarding();
  const payer = o.incomes.find(i => i.paysFixedCosts) ?? null;
  const suggested =
    o.incomes.find(i => i.frequency === 'monthly') ?? o.incomes[0];

  return (
    <Screen
      testID="payer"
      title={s.payer.title}
      subtitle={s.payer.subtitle}
      step={{ current: 6, total: TOTAL_STEPS }}
      onBack={onBack}
      footer={
        <Button
          testID="next"
          label={s.common.next}
          disabled={payer === null}
          onPress={onNext}
        />
      }
    >
      {o.incomes.map(i => (
        <ChoiceRow
          key={i.id}
          testID={`payer-${i.id}`}
          label={i.name}
          detail={`${formatRupees(i.amountPaise)} · ${
            i.frequency === 'monthly' ? s.income.monthly : s.income.irregular
          }`}
          badge={suggested?.id === i.id ? s.payer.suggested : undefined}
          selected={payer?.id === i.id}
          onPress={() => o.setFixedCostPayer(i.id)}
        />
      ))}
      <AppText variant="bodyMedium" color="onSurfaceVariant">
        {s.payer.hint}
      </AppText>
    </Screen>
  );
}
