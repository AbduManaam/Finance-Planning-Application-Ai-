import React, { useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useStrings } from '../../../i18n';
import {
  Button,
  Card,
  MintHeader,
  MintHero,
  MintRow,
  Screen,
  formatRupees,
  spacing,
} from '../../../ui';
import type { ChosenPlan } from '../components/ChooseRule';
import { bucketName, ruleName } from '../components/text';
import { percentOf, usePlan } from '../hooks/usePlan';

export interface RuleSetupScreenProps {
  onChosen: (chosen: ChosenPlan) => void;
  onCompareAll: () => void;
  onBack?: () => void;
}

/** #09 Getting started · Choose your rule hero recommendation (01 · Mint, Step 5 of 7). */
export function RuleSetupScreen({
  onChosen,
  onCompareAll,
  onBack,
}: RuleSetupScreenProps): React.JSX.Element {
  const s = useStrings();
  const t = s.mint.ruleSetup;
  const plan = usePlan();
  const [busy, setBusy] = useState(false);

  const recommended =
    plan.options.find(o => o.recommended) ?? plan.options[0] ?? null;

  const choose = async () => {
    if (!recommended || busy) {
      return;
    }
    setBusy(true);
    try {
      const saved = await plan.choose(
        recommended.rule,
        plan.current ? 'next_month' : 'onboarding',
      );
      if (saved && 'saved' in saved) {
        onChosen({
          name: ruleName(s, recommended.rule),
          spend: recommended.summary.spend,
          goals: recommended.summary.goals,
        });
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen
      testID="mint-rule-setup"
      header={onBack ? <MintHeader onBack={onBack} /> : undefined}
      step={{ current: 5, total: 7 }}
      title={t.title}
      subtitle={t.subtitle}
    >
      {plan.loading ? <ActivityIndicator /> : null}
      {recommended ? (
        <>
          <MintHero
            pill={t.recommended}
            amount={ruleName(s, recommended.rule)}
            subtitle={t.perDaySafe(formatRupees(recommended.summary.spend.day))}
          />
          <Card style={styles.card}>
            {recommended.summary.buckets.map((b, i) => {
              const bp =
                recommended.rule.buckets?.find(spec => spec.name === b.name)
                  ?.bp ?? 0;
              return (
                <MintRow
                  key={b.name}
                  label={bucketName(s, b.name)}
                  detail={`${percentOf(bp)}%`}
                  amount={formatRupees(b.amount)}
                  divider={i < recommended.summary.buckets.length - 1}
                />
              );
            })}
          </Card>
          <View style={styles.actions}>
            <Button
              testID="rule-setup-use"
              label={t.useRule}
              busy={busy}
              onPress={choose}
            />
            <Button
              testID="rule-setup-compare"
              variant="secondary"
              label={t.compareAll}
              onPress={onCompareAll}
            />
          </View>
        </>
      ) : (
        <Button
          testID="rule-setup-compare"
          label={t.compareAll}
          onPress={onCompareAll}
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { paddingVertical: spacing.xs },
  actions: { gap: spacing.sm },
});
