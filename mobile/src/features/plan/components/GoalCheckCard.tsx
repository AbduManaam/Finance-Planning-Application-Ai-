import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useStrings } from '../../../i18n';
import { AppText, Button, Card, formatRupees, spacing } from '../../../ui';
import {
  customSharesFromApprox,
  type DatedGoalCheck,
} from '../hooks/useGoalCheck';
import type { Rule } from '../hooks/usePlan';
import { monthLabel, ruleName } from './text';

export interface GoalCheckCardProps {
  checks: DatedGoalCheck[];
  dailyFloor: number;
  keptIds: number[];
  onKeep: (goalId: number) => void;
  onApplyRule?: (rule: Rule, name: string) => void;
  onEditCustom?: (shares?: [number, number, number]) => void;
  onEditGoal?: () => void;
}

/**
 * Checks goals with target dates against a plan rule and explains any shortfall
 * with safe fixes or a later-date / floor warning (FR-17, FR-18).
 */
export function GoalCheckCard({
  checks,
  dailyFloor,
  keptIds,
  onKeep,
  onApplyRule,
  onEditCustom,
  onEditGoal,
}: GoalCheckCardProps): React.JSX.Element | null {
  const s = useStrings();
  if (checks.length === 0) {
    return null;
  }

  return (
    <View style={styles.list}>
      {checks.map(({ goalIndex, goal, targetIso, check }) => {
        const targetLabel = monthLabel(s, targetIso);
        const readyNowLabel = check.readyByNow.alreadyReached
          ? s.plan.alreadyThere
          : check.readyByNow.reachable
          ? monthLabel(s, check.readyByNow.readyBy)
          : s.plan.notWithinYears;

        if (check.outcome === 'on_track') {
          return (
            <Card key={goal.id} style={styles.card}>
              <AppText variant="labelLarge" color="primary">
                {s.goalCheck.title}
              </AppText>
              <AppText testID={`goal-check-${goalIndex}`} variant="bodyMedium">
                {s.goalCheck.onTrack(goal.name, targetLabel, readyNowLabel)}
              </AppText>
            </Card>
          );
        }

        if (keptIds.includes(goal.id)) {
          return (
            <Card key={goal.id} style={styles.card}>
              <AppText
                testID={`goal-check-kept-${goalIndex}`}
                variant="bodyMedium"
                color="onSurfaceVariant"
              >
                {s.goalCheck.keptNote(goal.name, readyNowLabel)}
              </AppText>
            </Card>
          );
        }

        if (check.outcome === 'standard_rule' && check.rule) {
          const suggested = check.rule;
          const suggestedName = ruleName(s, suggested);
          return (
            <Card key={goal.id} style={styles.card}>
              <AppText variant="labelLarge" color="warning">
                {s.goalCheck.title}
              </AppText>
              <AppText testID={`goal-check-${goalIndex}`} variant="bodyMedium">
                {s.goalCheck.shortStandard(
                  goal.name,
                  targetLabel,
                  formatRupees(check.neededPerMonth),
                  formatRupees(check.currentPerMonth),
                )}
              </AppText>
              <AppText variant="bodyMedium" color="onSurfaceVariant">
                {s.goalCheck.suggestStandard(
                  suggestedName,
                  formatRupees(check.dailySpend ?? 0),
                  targetLabel,
                  readyNowLabel,
                )}
              </AppText>
              <View style={styles.actions}>
                {onApplyRule ? (
                  <Button
                    testID={`goal-check-apply-${goalIndex}`}
                    variant="secondary"
                    label={s.goalCheck.switchTo(suggestedName)}
                    onPress={() => onApplyRule(suggested, suggestedName)}
                  />
                ) : null}
                <Button
                  testID={`goal-check-keep-${goalIndex}`}
                  variant="text"
                  label={s.goalCheck.keepCurrent}
                  onPress={() => onKeep(goal.id)}
                />
              </View>
            </Card>
          );
        }

        if (check.outcome === 'custom_split' && check.rule) {
          const suggested = check.rule;
          const approx = check.approxPercent
            ? check.approxPercent.join('·')
            : '';
          const approxName = approx
            ? `${s.plan.rules.custom.name} ${approx}`
            : s.plan.rules.custom.name;
          const shares = customSharesFromApprox(check.approxPercent);
          return (
            <Card key={goal.id} style={styles.card}>
              <AppText variant="labelLarge" color="warning">
                {s.goalCheck.title}
              </AppText>
              <AppText testID={`goal-check-${goalIndex}`} variant="bodyMedium">
                {s.goalCheck.shortCustom(
                  goal.name,
                  targetLabel,
                  formatRupees(check.neededPerMonth),
                  formatRupees(check.currentPerMonth),
                )}
              </AppText>
              <AppText variant="bodyMedium" color="onSurfaceVariant">
                {s.goalCheck.suggestCustom(
                  approx || approxName,
                  formatRupees(check.dailySpend ?? 0),
                  targetLabel,
                  readyNowLabel,
                )}
              </AppText>
              <View style={styles.actions}>
                {onApplyRule ? (
                  <Button
                    testID={`goal-check-apply-${goalIndex}`}
                    variant="secondary"
                    label={s.goalCheck.applyCustom(approx || approxName)}
                    onPress={() => onApplyRule(suggested, approxName)}
                  />
                ) : null}
                {onEditCustom && shares ? (
                  <Button
                    testID={`goal-check-custom-${goalIndex}`}
                    variant="text"
                    label={s.goalCheck.editCustom}
                    onPress={() => onEditCustom(shares)}
                  />
                ) : null}
                <Button
                  testID={`goal-check-keep-${goalIndex}`}
                  variant="text"
                  label={s.goalCheck.keepCurrent}
                  onPress={() => onKeep(goal.id)}
                />
              </View>
            </Card>
          );
        }

        return (
          <Card key={goal.id} style={styles.card}>
            <AppText variant="labelLarge" color="error">
              {s.goalCheck.floorTitle(
                goal.name,
                targetLabel,
                formatRupees(dailyFloor),
              )}
            </AppText>
            <AppText testID={`goal-check-${goalIndex}`} variant="bodyMedium">
              {check.readyByNow.reachable
                ? s.goalCheck.floorBody(formatRupees(dailyFloor), readyNowLabel)
                : s.goalCheck.floorUnreachable(formatRupees(dailyFloor))}
            </AppText>
            <View style={styles.actions}>
              {onEditGoal ? (
                <Button
                  testID={`goal-check-edit-goal-${goalIndex}`}
                  variant="secondary"
                  label={s.goalCheck.editGoal}
                  onPress={onEditGoal}
                />
              ) : null}
              <Button
                testID={`goal-check-keep-${goalIndex}`}
                variant="text"
                label={s.goalCheck.keepCurrent}
                onPress={() => onKeep(goal.id)}
              />
            </View>
          </Card>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: spacing.sm },
  card: { gap: spacing.xs },
  actions: { gap: spacing.xs, marginTop: spacing.xs },
});
