import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useStrings } from '../../../i18n';
import {
  AppText,
  Button,
  Card,
  Chip,
  Sheet,
  formatRupees,
  spacing,
} from '../../../ui';
import type { Goal } from '../../../core/store';
import type { GoalDate, GoalSimulation } from '../hooks/usePlan';
import type { GoalLine } from './GoalDates';
import { GoalSavingsPanel } from './GoalSavingsPanel';
import { monthLabel } from './text';

const DEFAULT_VISIBLE_MONTHS = 24;

export interface GoalRoadmapSheetProps {
  visible: boolean;
  goals: GoalLine[];
  fullGoals?: Goal[];
  dates: GoalDate[];
  selectedIndex: number;
  onSelectIndex: (index: number) => void;
  simulation: GoalSimulation | null;
  loading: boolean;
  failed: boolean;
  schedule: { from: string; amount: number }[];
  fullFirstCycleAssumed: boolean;
  isFundedMode?: boolean;
  investCounts: boolean;
  onClose: () => void;
}

/**
 * Per-goal projected monthly allocation roadmap (FR-16):
 * displays Go-computed monthly opening saved, planned contribution,
 * projected closing, remaining target and unallocated pool while keeping
 * actual saved balances untouched and forecast assumptions visible.
 */
export function GoalRoadmapSheet({
  visible,
  goals,
  fullGoals,
  dates,
  selectedIndex,
  onSelectIndex,
  simulation,
  loading,
  failed,
  schedule,
  fullFirstCycleAssumed,
  isFundedMode = false,
  investCounts,
  onClose,
}: GoalRoadmapSheetProps): React.JSX.Element {
  const s = useStrings();
  const [showAll, setShowAll] = useState(false);
  const [showLedger, setShowLedger] = useState(false);

  useEffect(() => {
    if (visible) {
      setShowAll(false);
      setShowLedger(false);
    }
  }, [visible, selectedIndex]);

  const safeIndex =
    selectedIndex >= 0 && selectedIndex < goals.length ? selectedIndex : 0;
  const goal = goals[safeIndex];
  const fullGoal = fullGoals?.[safeIndex] ?? null;
  const date = dates[safeIndex];
  const actualSaved = goal?.savedPaise ?? 0;

  const higherPriorityNames = goals
    .slice(0, safeIndex)
    .map(g => g.name)
    .join(', ');

  const allZeroPool =
    schedule.length > 0 && schedule.every(seg => seg.amount === 0);
  const allMonths = simulation?.months ?? [];
  const visibleMonths =
    showAll || allMonths.length <= DEFAULT_VISIBLE_MONTHS
      ? allMonths
      : allMonths.slice(0, DEFAULT_VISIBLE_MONTHS);

  return (
    <Sheet
      visible={visible}
      title={s.goalRoadmap.title}
      subtitle={
        goal
          ? s.goalRoadmap.subtitle(
              formatRupees(goal.targetPaise),
              formatRupees(actualSaved),
            )
          : undefined
      }
      onClose={onClose}
      footer={
        <Button
          testID="goal-roadmap-close"
          variant="text"
          label={s.common.done}
          onPress={onClose}
        />
      }
    >
      {goals.length > 1 ? (
        <View style={styles.chips}>
          {goals.map((g, i) => (
            <Chip
              key={`${g.id ?? g.name}-${i}`}
              testID={`roadmap-goal-chip-${i}`}
              label={`#${i + 1} ${g.name}`}
              selected={i === safeIndex}
              onPress={() => onSelectIndex(i)}
            />
          ))}
        </View>
      ) : null}

      <AppText
        testID="roadmap-projected-note"
        variant="bodyMedium"
        color="onSurfaceVariant"
      >
        {s.goalRoadmap.projectedBadge}
      </AppText>

      {fullGoal ? (
        <View style={styles.moreWrap}>
          <Button
            testID="roadmap-open-ledger"
            variant="secondary"
            label={s.goalLedger.openButton}
            onPress={() => setShowLedger(v => !v)}
          />
          {showLedger ? <GoalSavingsPanel goal={fullGoal} /> : null}
        </View>
      ) : null}

      <AppText testID="roadmap-priority-note" variant="bodyMedium">
        {safeIndex === 0
          ? s.goalRoadmap.priorityFirst
          : s.goalRoadmap.priorityOrder(safeIndex + 1, higherPriorityNames)}
      </AppText>

      <Card testID="roadmap-assumptions" style={styles.card}>
        <AppText variant="labelLarge">{s.goalRoadmap.assumptionsTitle}</AppText>
        {schedule.length > 1 ? (
          <AppText variant="bodyMedium" color="onSurfaceVariant">
            {s.goalRoadmap.assumptionVaryingRate(
              formatRupees(schedule[0].amount),
              formatRupees(schedule[1].amount),
            )}
          </AppText>
        ) : schedule.length === 1 ? (
          <AppText variant="bodyMedium" color="onSurfaceVariant">
            {s.goalRoadmap.assumptionRate(formatRupees(schedule[0].amount))}
          </AppText>
        ) : null}
        <AppText variant="bodyMedium" color="onSurfaceVariant">
          {investCounts
            ? s.goalRoadmap.assumptionInvestCounts
            : s.goalRoadmap.assumptionSaveOnly}
        </AppText>
        <AppText variant="bodyMedium" color="onSurfaceVariant">
          {fullFirstCycleAssumed
            ? s.goalRoadmap.assumptionFirstCycleFull
            : isFundedMode &&
              schedule.length > 0 &&
              schedule[0].amount !== schedule[1]?.amount
            ? s.goalRoadmap.assumptionFirstCycleFunded(
                formatRupees(schedule[0].amount),
              )
            : s.goalRoadmap.assumptionCycleAdjusted}
        </AppText>
        <AppText variant="bodyMedium" color="onSurfaceVariant">
          {s.goalRoadmap.assumptionTargetRule}
        </AppText>
      </Card>

      {loading ? (
        <AppText testID="roadmap-loading" variant="bodyMedium">
          {s.goalRoadmap.loading}
        </AppText>
      ) : failed ? (
        <AppText testID="roadmap-failed" variant="bodyMedium" color="error">
          {s.goalRoadmap.failed}
        </AppText>
      ) : date?.alreadyReached ? (
        <AppText testID="roadmap-already-done" variant="bodyMedium">
          {s.goalRoadmap.alreadyDone}
        </AppText>
      ) : allZeroPool ? (
        <AppText
          testID="roadmap-no-savings"
          variant="bodyMedium"
          color="warning"
        >
          {s.goalRoadmap.noSavingsNote}
        </AppText>
      ) : (
        <View style={styles.months}>
          {visibleMonths.map(m => {
            const alloc =
              m.allocations.find(a => a.goalIndex === safeIndex) ??
              m.allocations[safeIndex];
            if (!alloc) {
              return null;
            }
            const filledEarlier =
              alloc.plannedContribution === 0 &&
              alloc.remaining > 0 &&
              m.allocated > 0;
            return (
              <Card
                key={m.month}
                testID={`roadmap-month-${m.month}`}
                style={styles.monthCard}
              >
                <View style={styles.monthHeader}>
                  <AppText variant="titleMedium">
                    {monthLabel(s, m.month)}
                  </AppText>
                  <AppText variant="labelMedium" color="onSurfaceVariant">
                    {s.goalRoadmap.monthPool(formatRupees(m.pool))}
                  </AppText>
                </View>
                <AppText variant="bodyMedium" color="onSurfaceVariant">
                  {s.goalRoadmap.opening(formatRupees(alloc.openingSaved))}
                </AppText>
                <AppText
                  testID={`roadmap-contrib-${m.month}`}
                  variant="bodyMedium"
                  color={
                    alloc.plannedContribution > 0 ? 'primary' : 'onSurface'
                  }
                >
                  {filledEarlier
                    ? s.goalRoadmap.filledHigher
                    : s.goalRoadmap.contribution(
                        formatRupees(alloc.plannedContribution),
                      )}
                </AppText>
                <AppText variant="bodyMedium">
                  {s.goalRoadmap.closing(formatRupees(alloc.projectedClosing))}
                </AppText>
                <AppText variant="bodyMedium" color="onSurfaceVariant">
                  {s.goalRoadmap.remaining(formatRupees(alloc.remaining))}
                </AppText>
                {m.unallocatedPool > 0 ? (
                  <AppText
                    testID={`roadmap-unallocated-${m.month}`}
                    variant="labelMedium"
                    color="onSurfaceVariant"
                  >
                    {s.goalRoadmap.unallocated(formatRupees(m.unallocatedPool))}
                  </AppText>
                ) : null}
              </Card>
            );
          })}
          {simulation?.horizonReached ? (
            <AppText
              testID="roadmap-horizon-note"
              variant="bodyMedium"
              color="warning"
            >
              {s.goalRoadmap.horizonNote(
                visibleMonths.length,
                allMonths.length,
              )}
            </AppText>
          ) : !showAll && allMonths.length > DEFAULT_VISIBLE_MONTHS ? (
            <View style={styles.moreWrap}>
              <AppText variant="bodyMedium" color="onSurfaceVariant">
                {s.goalRoadmap.showingMonths(
                  visibleMonths.length,
                  allMonths.length,
                )}
              </AppText>
              <Button
                testID="roadmap-show-all"
                variant="text"
                label={s.goalRoadmap.showAllMonths}
                onPress={() => setShowAll(true)}
              />
            </View>
          ) : null}
        </View>
      )}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  card: { gap: spacing.xs },
  months: { gap: spacing.sm },
  monthCard: { gap: spacing.xs },
  monthHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  moreWrap: { gap: spacing.xs, alignItems: 'flex-start' },
});
