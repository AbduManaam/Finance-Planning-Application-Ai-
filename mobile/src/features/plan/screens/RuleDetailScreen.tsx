import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useStrings } from '../../../i18n';
import {
  AppText,
  Dialog,
  Screen,
  formatRupees,
  radius,
  spacing,
  useColors,
} from '../../../ui';
import { BucketList } from '../components/BucketList';
import { ChooseRule, type ChosenPlan } from '../components/ChooseRule';
import type { PlanChoice } from '../hooks/useChangePlan';
import { GoalCheckCard } from '../components/GoalCheckCard';
import { GoalDates } from '../components/GoalDates';
import { PeriodSummary } from '../components/PeriodSummary';
import { ruleName, ruleText } from '../components/text';
import { useGoalCheck } from '../hooks/useGoalCheck';
import {
  usePlan,
  type GoalDate,
  type Period,
  type Rule,
} from '../hooks/usePlan';

export interface RuleDetailScreenProps {
  optionKey: string;
  onBack: () => void;
  onChosen: (chosen: ChosenPlan) => void;
  /** Once a plan is saved: opens the change screen (FR-45). */
  onChange?: (choice: PlanChoice) => void;
  /** Opens Custom split, optionally prefilled from a FR-17 goal suggestion. */
  onCustom?: (shares?: [number, number, number]) => void;
  /** Opens Goal editing if FR-18 floor blocks a target date. */
  onEditGoal?: () => void;
}

/** One rule in full: how it works, the split, periods, goal dates, good for / trade-off. */
export function RuleDetailScreen({
  optionKey,
  onBack,
  onChosen,
  onChange,
  onCustom,
  onEditGoal,
}: RuleDetailScreenProps): React.JSX.Element {
  const s = useStrings();
  const colors = useColors();
  const plan = usePlan();
  const option = plan.options.find(o => o.key === optionKey);
  const goalCheck = useGoalCheck(option?.rule ?? null);
  const [suggestedConfirm, setSuggestedConfirm] = useState<{
    rule: Rule;
    name: string;
    splitJson: string;
    spend: Period;
    goals: GoalDate[];
  } | null>(null);
  const [applyBusy, setApplyBusy] = useState(false);
  const [applyError, setApplyError] = useState<string | null>(null);

  if (!option || !plan.base) {
    return <Screen onBack={onBack} />;
  }
  const { rule, summary } = option;
  const name = ruleName(s, rule);
  const text = ruleText(s, rule.id);
  const baseToPlan = plan.base.toPlan;

  const applySuggestion = async (suggested: Rule, suggestedName: string) => {
    const splitJson = JSON.stringify(suggested);
    if (plan.current !== null && onChange) {
      onChange({ rule: suggested, name: suggestedName, splitJson });
      return;
    }
    const r = await plan.math.summary(
      baseToPlan,
      suggested,
      plan.goals,
      plan.today,
    );
    if (!r.ok) {
      setApplyError(s.common.somethingWrong);
      return;
    }
    setApplyError(null);
    setSuggestedConfirm({
      rule: suggested,
      name: suggestedName,
      splitJson,
      spend: r.value.spend,
      goals: r.value.goals,
    });
  };

  const confirmSuggestion = async () => {
    if (!suggestedConfirm) {
      return;
    }
    setApplyBusy(true);
    const r = await plan.choose(
      suggestedConfirm.rule,
      suggestedConfirm.splitJson,
    );
    setApplyBusy(false);
    const chosen = suggestedConfirm;
    setSuggestedConfirm(null);
    if (r === null) {
      setApplyError(s.common.somethingWrong);
    } else if ('alreadyChangedToday' in r) {
      setApplyError(
        s.plan.alreadyChangedToday(r.alreadyChangedToday.nextAllowedOn),
      );
    } else {
      onChosen({
        name: chosen.name,
        spend: chosen.spend,
        goals: chosen.goals,
      });
    }
  };

  return (
    <Screen
      testID="rule-detail"
      title={name}
      subtitle={s.plan.appliedTo(formatRupees(plan.base.toPlan))}
      onBack={onBack}
      footer={
        <ChooseRule
          rule={rule}
          name={name}
          splitJson={JSON.stringify(rule)}
          spend={summary.spend}
          goals={summary.goals}
          onChosen={onChosen}
          onChange={onChange}
        />
      }
    >
      {option.recommended ? (
        <View
          style={[styles.badge, { backgroundColor: colors.primaryContainer }]}
        >
          <AppText variant="labelMedium" color="onPrimaryContainer">
            {s.plan.recommended}
          </AppText>
        </View>
      ) : null}
      <AppText variant="titleMedium">{s.plan.howItWorks}</AppText>
      <AppText variant="bodyMedium" color="onSurfaceVariant">
        {text.about}
      </AppText>
      <AppText variant="titleMedium">{s.plan.yourSplit}</AppText>
      <BucketList buckets={summary.buckets} rule={rule} />
      <PeriodSummary summary={summary} />
      <GoalDates
        goals={plan.goals.map(g => ({
          name: g.name,
          targetPaise: g.targetPaise,
        }))}
        dates={summary.goals}
        perMonth={summary.goalsPerMonth}
      />
      <GoalCheckCard
        checks={goalCheck.checks}
        dailyFloor={goalCheck.dailyFloor}
        keptIds={goalCheck.keptIds}
        onKeep={goalCheck.keep}
        onApplyRule={applySuggestion}
        onEditCustom={onCustom}
        onEditGoal={onEditGoal}
      />
      {applyError ? (
        <AppText variant="bodyMedium" color="error">
          {applyError}
        </AppText>
      ) : null}
      <Dialog
        visible={suggestedConfirm !== null}
        title={s.plan.confirmTitle}
        body={suggestedConfirm ? s.plan.confirmBody(suggestedConfirm.name) : ''}
        confirmLabel={s.plan.confirm}
        cancelLabel={s.plan.goBack}
        busy={applyBusy}
        onConfirm={confirmSuggestion}
        onCancel={() => setSuggestedConfirm(null)}
      />
      <View style={styles.notes}>
        <AppText variant="labelLarge" color="primary">
          {s.plan.goodFor}
        </AppText>
        <AppText variant="bodyMedium">{text.suits}</AppText>
        <AppText variant="labelLarge" color="warning">
          {s.plan.tradeOff}
        </AppText>
        <AppText variant="bodyMedium">{text.tradeoff}</AppText>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  badge: {
    alignSelf: 'flex-start',
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: 2,
  },
  notes: { gap: spacing.xs, marginTop: spacing.sm },
});
