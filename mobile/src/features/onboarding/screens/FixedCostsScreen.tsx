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
import { TOTAL_STEPS } from '../hooks/steps';
import { useOnboarding, type FixedCostPreset } from '../hooks/useOnboarding';
import type { StepProps } from './AgeScreen';

const QUICK: FixedCostPreset[] = ['rent', 'emi', 'bills'];

/** Step 4: costs paid every month no matter what. */
export function FixedCostsScreen({
  onNext,
  onBack,
}: StepProps): React.JSX.Element {
  const s = useStrings();
  const o = useOnboarding();
  const [sheet, setSheet] = useState<FixedCostPreset | 'own' | null>(null);
  const none = o.profile?.noFixedCosts ?? false;
  const used = new Set(o.fixedCosts.map(c => c.preset));

  const next = async () => {
    await o.setStep('goals');
    onNext();
  };

  return (
    <Screen
      testID="fixed"
      title={s.fixed.title}
      subtitle={s.fixed.subtitle}
      step={{ current: 4, total: TOTAL_STEPS }}
      onBack={onBack}
      footer={
        <Button
          testID="next"
          label={s.common.next}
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
            onPress={() => setSheet(p)}
          />
        ))}
        <Chip
          testID="preset-own"
          label={s.fixed.addOwn}
          selected={false}
          onPress={() => setSheet('own')}
        />
      </View>
      {o.fixedCosts.map(c => (
        <ItemCard
          key={c.id}
          title={c.name}
          detail={
            c.repeatMonths === 1
              ? s.fixed.dueOn(c.dueDay)
              : `${s.fixed.repeatEvery[c.repeatMonths]} · ${s.fixed.dueOn(
                  c.dueDay,
                )}`
          }
          amount={formatRupees(c.amountPaise)}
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
