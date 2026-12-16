import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useStrings } from '../../../i18n';
import {
  Button,
  Card,
  MintBottomNav,
  MintCallout,
  MintCompare,
  MintHeader,
  MintHero,
  MintRow,
  Screen,
  formatRupees,
  spacing,
} from '../../../ui';
import { ruleName } from '../components/text';
import {
  customSharesFromApprox,
  type DatedGoalCheck,
} from '../hooks/useGoalCheck';
import { useHome } from '../hooks/useHome';
import { usePlan, type Rule } from '../hooks/usePlan';

export interface GoalPreviewScreenProps {
  check?: DatedGoalCheck | null;
  onApplyRule?: (rule: Rule, name: string) => void;
  onEditCustom?: (shares?: [number, number, number]) => void;
  onEditGoal: () => void;
  onBack: () => void;
  onNotifications?: () => void;
  onMore?: () => void;
  onNavHome?: () => void;
  onNavPlan?: () => void;
  onNavAsk?: () => void;
  onNavGoals?: () => void;
}

/** #40 Goals & assistant · Goal adjustment preview (01 · Mint). */
export function GoalPreviewScreen({
  check,
  onApplyRule,
  onEditCustom,
  onEditGoal,
  onBack,
  onNotifications,
  onMore,
  onNavHome,
  onNavPlan,
  onNavAsk,
  onNavGoals,
}: GoalPreviewScreenProps): React.JSX.Element {
  const s = useStrings();
  const t = s.mint.goalPreviewScreen;
  const plan = usePlan();
  const home = useHome();

  const apply = () => {
    if (check?.check.rule && onApplyRule) {
      onApplyRule(check.check.rule, ruleName(s, check.check.rule));
      return;
    }
    const shares = customSharesFromApprox(check?.check.approxPercent);
    if (shares && onEditCustom) {
      onEditCustom(shares);
      return;
    }
    onEditGoal();
  };

  return (
    <Screen
      testID="mint-goal-preview"
      header={
        <MintHeader
          title={s.appName}
          onBack={onBack}
          onNotifications={onNotifications}
          onMore={onMore}
        />
      }
      title={t.title}
      subtitle={t.subtitle}
      flushFooter
      footer={
        onNavHome ? (
          <MintBottomNav
            active="goals"
            onHome={onNavHome}
            onPlan={onNavPlan}
            onAsk={onNavAsk}
            onGoals={onNavGoals}
            labels={{
              home: s.home.dashboard,
              plan: s.home.planTab,
              ask: s.ask.open,
              goals: s.home.goalsTab,
            }}
          />
        ) : undefined
      }
    >
      <MintHero
        eyebrow={check?.goal.name ?? s.goal.title}
        amount={formatRupees(check?.check.neededPerMonth ?? home.goalsPerMonth)}
        subtitle={check?.targetIso}
      />

      {check ? (
        <MintCompare
          subtitle={t.monthlyContribution}
          before={formatRupees(check.check.currentPerMonth)}
          after={formatRupees(check.check.neededPerMonth)}
        />
      ) : null}

      <Card style={styles.card}>
        <MintRow
          label={t.dailyFloor}
          amount={formatRupees(plan.dailyFloor)}
          divider={false}
        />
      </Card>

      <MintCallout>{t.callout}</MintCallout>

      <View style={styles.actions}>
        <Button testID="goal-preview-apply" label={t.apply} onPress={apply} />
        <Button
          testID="goal-preview-keep"
          variant="secondary"
          label={t.keep}
          onPress={onBack}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { padding: 0, overflow: 'hidden' },
  actions: { gap: spacing.sm },
});
