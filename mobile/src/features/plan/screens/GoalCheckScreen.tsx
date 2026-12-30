import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useStrings } from '../../../i18n';
import {
  Button,
  Card,
  MintBottomNav,
  MintHeader,
  MintRow,
  Screen,
  formatRupees,
  spacing,
} from '../../../ui';
import { useGoalCheck, type DatedGoalCheck } from '../hooks/useGoalCheck';
import { firstMonthPoolForCycle, useHome } from '../hooks/useHome';

export interface GoalCheckScreenProps {
  onPreview: (check: DatedGoalCheck) => void;
  onEditGoal: () => void;
  onBack: () => void;
  onNotifications?: () => void;
  onMore?: () => void;
  onNavHome?: () => void;
  onNavPlan?: () => void;
  onNavAsk?: () => void;
  onNavGoals?: () => void;
}

/** #39 Goals & assistant · Goal-date check (01 · Mint). */
export function GoalCheckScreen({
  onPreview,
  onEditGoal,
  onBack,
  onNotifications,
  onMore,
  onNavHome,
  onNavPlan,
  onNavAsk,
  onNavGoals,
}: GoalCheckScreenProps): React.JSX.Element {
  const s = useStrings();
  const t = s.mint.goalCheckScreen;
  const home = useHome();
  const goalCheck = useGoalCheck(
    home.rule && home.rule.id !== 'zero' ? home.rule : null,
    firstMonthPoolForCycle(home.accounting, home.goalSchedule),
  );

  const first = goalCheck.checks[0] ?? null;

  return (
    <Screen
      testID="mint-goal-check"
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
      {!first ? (
        <Card style={styles.card}>
          <MintRow label={t.noDatedGoals} icon="goal" divider={false} />
        </Card>
      ) : (
        <>
          <Card style={styles.card}>
            <MintRow
              label={first.goal.name}
              detail={first.targetIso}
              pill={
                first.check.outcome === 'on_track' ? t.onTrack : t.needsChange
              }
              pillTone={first.check.outcome === 'on_track' ? 'default' : 'warn'}
              icon="goal"
            />
            <MintRow
              label={t.needed}
              amount={formatRupees(first.check.neededPerMonth)}
            />
            <MintRow
              label={t.current}
              amount={formatRupees(first.check.currentPerMonth)}
            />
            {first.check.approxPercent ? (
              <MintRow
                label={t.suggestedSplit}
                amount={first.check.approxPercent.join(' / ') + '%'}
              />
            ) : null}
            <MintRow
              label={t.dailyFloor}
              amount={formatRupees(goalCheck.dailyFloor)}
              pill={
                first.check.dailySpend !== undefined &&
                first.check.dailySpend >= goalCheck.dailyFloor
                  ? t.met
                  : undefined
              }
              divider={false}
            />
          </Card>

          <View style={styles.actions}>
            {first.check.outcome === 'standard_rule' ||
            first.check.outcome === 'custom_split' ? (
              <Button
                testID="goal-check-preview"
                label={t.previewFix}
                onPress={() => onPreview(first)}
              />
            ) : null}
            <Button
              testID="goal-check-edit"
              variant="secondary"
              label={t.laterDate}
              onPress={onEditGoal}
            />
          </View>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { padding: 0, overflow: 'hidden' },
  actions: { gap: spacing.sm },
});
