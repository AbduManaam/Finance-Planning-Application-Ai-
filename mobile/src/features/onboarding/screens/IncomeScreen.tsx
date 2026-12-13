import React, { useState } from 'react';
import { useStrings } from '../../../i18n';
import { Button, Screen, formatRupees } from '../../../ui';
import { IncomeSheet } from '../components/IncomeSheet';
import { ItemCard } from '../components/ItemCard';
import { TOTAL_STEPS } from '../hooks/steps';
import { useOnboarding, type IncomeSource } from '../hooks/useOnboarding';
import type { StepProps } from './AgeScreen';

/** Step 3: every income, added one at a time in a bottom sheet. */
export function IncomeScreen({
  onNext,
  onBack,
  finishing = false,
}: StepProps & {
  /** Opened after onboarding from Settings or plan edit: keeps onboarding step as done. */
  finishing?: boolean;
}): React.JSX.Element {
  const s = useStrings();
  const o = useOnboarding();
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<IncomeSource | null>(null);
  const open = (income: IncomeSource | null) => {
    setEditing(income);
    setAdding(true);
  };
  const hasIncome = o.incomes.length > 0;

  const next = async () => {
    if (!finishing) {
      await o.setStep('fixed_costs');
    }
    onNext();
  };

  return (
    <Screen
      testID="income"
      title={s.income.title}
      subtitle={s.income.subtitle}
      step={finishing ? undefined : { current: 3, total: TOTAL_STEPS }}
      onBack={onBack}
      footer={
        <Button
          testID="next"
          label={finishing ? s.common.done : s.common.next}
          disabled={!hasIncome}
          onPress={next}
        />
      }
    >
      {o.incomes.map(i => (
        <ItemCard
          key={i.id}
          testID={`income-${i.id}`}
          title={i.name}
          detail={
            i.frequency === 'monthly' && i.payDay !== null
              ? s.income.monthlyOn(i.payDay)
              : s.income.irregularAbout
          }
          amount={formatRupees(i.amountPaise)}
          onEdit={() => open(i)}
          onRemove={() => o.deleteIncome(i.id)}
        />
      ))}
      <Button
        testID="add-income"
        variant="secondary"
        label={hasIncome ? s.income.addAnother : s.income.addFirst}
        onPress={() => open(null)}
      />
      <IncomeSheet
        visible={adding}
        another={hasIncome}
        income={editing}
        onClose={() => setAdding(false)}
        onSave={o.saveIncome}
      />
    </Screen>
  );
}
