import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useStrings } from '../../../i18n';
import {
  Button,
  Chip,
  ChoiceRow,
  Screen,
  formatRupees,
  spacing,
} from '../../../ui';
import { FixedCostSheet } from '../components/FixedCostSheet';
import { ItemCard } from '../components/ItemCard';
import { TOTAL_STEPS, splitYearMonth } from '../hooks/steps';
import {
  useOnboarding,
  type FixedCost,
  type FixedCostPreset,
} from '../hooks/useOnboarding';
import type { StepProps } from './AgeScreen';

const QUICK: FixedCostPreset[] = ['rent', 'emi', 'bills'];

/** Step 4: costs paid every month no matter what. */
export function FixedCostsScreen({
  onNext,
  onBack,
  finishing = false,
}: StepProps & {
  /** Opened after onboarding from Settings or plan edit: keeps onboarding step as done. */
  finishing?: boolean;
}): React.JSX.Element {
  const s = useStrings();
  const o = useOnboarding();
  const [sheet, setSheet] = useState<FixedCostPreset | 'own' | null>(null);
  const [editing, setEditing] = useState<FixedCost | null>(null);
  const open = (preset: FixedCostPreset | 'own', cost: FixedCost | null) => {
    setEditing(cost);
    setSheet(preset);
  };
  const none = o.profile?.noFixedCosts ?? false;
  const used = new Set(o.fixedCosts.map(c => c.preset));

  const next = async () => {
    if (!finishing) {
      await o.setStep('goals');
    }
    onNext();
  };

  return (
    <Screen
      testID="fixed"
      title={s.fixed.title}
      subtitle={s.fixed.subtitle}
      step={finishing ? undefined : { current: 4, total: TOTAL_STEPS }}
      onBack={onBack}
      footer={
        <Button
          testID="next"
          label={finishing ? s.common.done : s.common.next}
          disabled={o.fixedCosts.length === 0 && !none}
          onPress={next}
        />
      }
    >
      <View style={styles.chips}>
        {QUICK.filter(p => !used.has(p)).map(p => (
          <Chip
            key={p}
            testID={`preset-${p}`}
            label={`+ ${s.fixed.presets[p]}`}
            selected={false}
            onPress={() => open(p, null)}
          />
        ))}
        <Chip
          testID="preset-own"
          label={s.fixed.addOwn}
          selected={false}
          onPress={() => open('own', null)}
        />
      </View>
      {o.fixedCosts.map(c => (
        <ItemCard
          key={c.id}
          testID={`cost-${c.id}`}
          title={c.name}
          detail={
            c.repeatMonths === 1
              ? s.fixed.dueOn(c.dueDay)
              : `${s.fixed.repeatEvery[c.repeatMonths]} · ${
                  c.nextDueYearMonth != null
                    ? (() => {
                        const { year, month } = splitYearMonth(
                          c.nextDueYearMonth,
                        );
                        return s.fixed.dueOnMonth(
                          c.dueDay,
                          `${s.goal.months[month - 1]} ${year}`,
                        );
                      })()
                    : s.fixed.dueOn(c.dueDay)
                }`
          }
          amount={formatRupees(c.amountPaise)}
          onEdit={() => open(c.preset ?? 'own', c)}
          onRemove={() => o.deleteFixedCost(c.id)}
        />
      ))}
      {o.fixedCosts.length === 0 ? (
        <ChoiceRow
          testID="no-fixed"
          label={s.fixed.none}
          selected={none}
          onPress={() => o.setNoFixedCosts(!none)}
        />
      ) : null}
      <FixedCostSheet
        preset={sheet}
        cost={editing}
        onClose={() => setSheet(null)}
        monthlyOf={o.monthlySetAside}
        onSave={async cost => {
          const problems = await o.saveFixedCost(cost);
          if (problems.length === 0 && none) {
            await o.setNoFixedCosts(false);
          }
          return problems;
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
