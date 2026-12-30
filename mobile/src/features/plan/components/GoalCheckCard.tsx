import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useStrings } from '../../../i18n';
import {
  AppText,
  Button,
  Card,
  MintPill,
  formatRupees,
  radius,
  spacing,
  useColors,
} from '../../../ui';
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
 * with structured comparison metrics and safe fixes (FR-17, FR-18).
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
  const colors = useColors();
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
              <View style={styles.headRow}>
                <AppText variant="labelLarge" color="primary">
                  {s.goalCheck.title}
                </AppText>
                <MintPill label={s.goalCheck.onTrackBadge} />
              </View>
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

        if (
          (check.outcome === 'standard_rule' ||
            check.outcome === 'custom_split') &&
          check.rule
        ) {
          const isCustom = check.outcome === 'custom_split';
          const suggested = check.rule;
          const approx = check.approxPercent
            ? check.approxPercent.join('·')
            : '';
          const suggestedName = isCustom
            ? approx
              ? `${s.plan.rules.custom.name} ${approx}`
              : s.plan.rules.custom.name
            : ruleName(s, suggested);
          const shares = isCustom
            ? customSharesFromApprox(check.approxPercent)
            : null;
          const monthlyGap = Math.max(
            0,
            check.neededPerMonth - check.currentPerMonth,
          );
          const summaryText = isCustom
            ? s.goalCheck.shortCustom(
                goal.name,
                targetLabel,
                formatRupees(check.neededPerMonth),
                formatRupees(check.currentPerMonth),
              )
            : s.goalCheck.shortStandard(
                goal.name,
                targetLabel,
                formatRupees(check.neededPerMonth),
                formatRupees(check.currentPerMonth),
              );
          const suggestNote = isCustom
            ? s.goalCheck.suggestCustom(
                approx || suggestedName,
                formatRupees(check.dailySpend ?? 0),
                targetLabel,
                readyNowLabel,
              )
            : s.goalCheck.suggestStandard(
                suggestedName,
                formatRupees(check.dailySpend ?? 0),
                targetLabel,
                readyNowLabel,
              );

          return (
            <Card key={goal.id} style={styles.card}>
              <View style={styles.headRow}>
                <View style={styles.headTitle}>
                  <AppText variant="labelLarge" color="warning">
                    {s.goalCheck.title}
                  </AppText>
                  <AppText variant="titleMedium">{goal.name}</AppText>
                </View>
                <MintPill
                  tone="warn"
                  label={s.goalCheck.needsMoreBadge(formatRupees(monthlyGap))}
                />
              </View>

              <AppText
                testID={`goal-check-${goalIndex}`}
                variant="bodyMedium"
                color="onSurfaceVariant"
              >
                {summaryText}
              </AppText>

              <View style={styles.metricGrid}>
                <View
                  style={[
                    styles.metricBox,
                    {
                      backgroundColor: colors.background,
                      borderColor: colors.surfaceVariant,
                    },
                  ]}
                >
                  <AppText variant="labelMedium" color="onSurfaceVariant">
                    {s.goalCheck.thisPlanLabel}
                  </AppText>
                  <AppText variant="titleMedium">
                    {s.goalCheck.perMonth(formatRupees(check.currentPerMonth))}
                  </AppText>
                  {readyNowLabel !== targetLabel ? (
                    <AppText variant="labelMedium" color="onSurfaceVariant">
                      {s.goalCheck.readyNote(readyNowLabel)}
                    </AppText>
                  ) : null}
                </View>

                <View
                  style={[
                    styles.metricBox,
                    {
                      backgroundColor: colors.background,
                      borderColor: colors.surfaceVariant,
                    },
                  ]}
                >
                  <AppText variant="labelMedium" color="onSurfaceVariant">
                    {s.goalCheck.neededLabel(targetLabel)}
                  </AppText>
                  <AppText variant="titleMedium" color="warning">
                    {s.goalCheck.perMonth(formatRupees(check.neededPerMonth))}
                  </AppText>
                  {isCustom ? (
                    <AppText variant="labelMedium" color="onSurfaceVariant">
                      {s.goalCheck.noStandardNote}
                    </AppText>
                  ) : null}
                </View>
              </View>

              <View
                style={[
                  styles.suggestBox,
                  {
                    backgroundColor: colors.primaryContainer,
                    borderColor: colors.surfaceVariant,
                  },
                ]}
              >
                <View style={styles.suggestTop}>
                  <AppText variant="labelLarge" color="primary">
                    {suggestedName}
                  </AppText>
                  <AppText variant="labelMedium" color="primary">
                    {s.goalCheck.dailyNote(formatRupees(check.dailySpend ?? 0))}
                  </AppText>
                </View>
                <AppText variant="bodyMedium" color="onSurfaceVariant">
                  {suggestNote}
                </AppText>
              </View>

              <View style={styles.actions}>
                {onApplyRule ? (
                  <Button
                    testID={`goal-check-apply-${goalIndex}`}
                    variant="secondary"
                    label={
                      isCustom
                        ? s.goalCheck.applyCustom(approx || suggestedName)
                        : s.goalCheck.switchTo(suggestedName)
                    }
                    onPress={() => onApplyRule(suggested, suggestedName)}
                  />
                ) : null}
                <View style={styles.secondaryActions}>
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
              </View>
            </Card>
          );
        }

        return (
          <Card key={goal.id} style={styles.card}>
            <View style={styles.headRow}>
              <AppText variant="labelLarge" color="error">
                {s.goalCheck.floorTitle(
                  goal.name,
                  targetLabel,
                  formatRupees(dailyFloor),
                )}
              </AppText>
              <MintPill tone="danger" label={s.goalCheck.floorBadge} />
            </View>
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
  card: { gap: spacing.sm },
  headRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  headTitle: { flex: 1, gap: 2 },
  metricGrid: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  metricBox: {
    flex: 1,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: 2,
  },
  suggestBox: {
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: 4,
  },
  suggestTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  actions: { gap: spacing.xs, marginTop: spacing.xs },
  secondaryActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: spacing.sm,
  },
});
