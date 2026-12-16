import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useStrings } from '../../../i18n';
import {
  Button,
  Card,
  MintBottomNav,
  MintHeader,
  MintHero,
  MintProgressBar,
  MintRow,
  Screen,
  formatRupees,
  spacing,
} from '../../../ui';
import { useDailyMint } from '../hooks/useDailyMint';
import { GoalSavingsPanel } from '../components/GoalSavingsPanel';

function formatYm(ym: number | null): string | null {
  if (!ym) return null;
  const year = Math.floor(ym / 100);
  const month = String(ym % 100).padStart(2, '0');
  return `${year}-${month}`;
}

export interface GoalDetailScreenProps {
  goalId?: number;
  onCheckDate: () => void;
  onEditGoal: () => void;
  onBack: () => void;
  onNotifications?: () => void;
  onMore?: () => void;
  onNavHome?: () => void;
  onNavPlan?: () => void;
  onNavAsk?: () => void;
  onNavGoals?: () => void;
}

/** #37 Goals & assistant · Goal detail (01 · Mint). */
export function GoalDetailScreen({
  goalId,
  onCheckDate,
  onEditGoal,
  onBack,
  onNotifications,
  onMore,
  onNavHome,
  onNavPlan,
  onNavAsk,
  onNavGoals,
}: GoalDetailScreenProps): React.JSX.Element {
  const s = useStrings();
  const t = s.mint.goalDetail;
  const { plan, home } = useDailyMint();

  const idx = goalId
    ? Math.max(
        0,
        plan.goals.findIndex(g => g.id === goalId),
      )
    : 0;
  const goal = plan.goals[idx] ?? null;
  const ready = home.goalDates[idx];

  const pct =
    goal && goal.targetPaise > 0
      ? Math.min(100, Math.round((goal.savedPaise * 100) / goal.targetPaise))
      : 0;

  return (
    <Screen
      testID="mint-goal-detail"
      header={
        <MintHeader
          title={s.appName}
          onBack={onBack}
          onNotifications={onNotifications}
          onMore={onMore}
        />
      }
      title={goal?.name ?? t.title}
      subtitle={formatYm(goal?.targetYearMonth ?? null) ?? t.notSet}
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
      {!goal ? (
        <Card style={styles.card}>
          <MintRow label={t.noGoal} icon="goal" divider={false} />
        </Card>
      ) : (
        <>
          <MintHero
            eyebrow={t.targetAmount}
            amount={formatRupees(goal.targetPaise)}
            subtitle={
              ready?.alreadyReached
                ? s.plan.alreadyThere
                : ready?.reachable
                ? ready.readyBy
                : undefined
            }
          />

          <Card style={styles.progressCard}>
            <MintProgressBar percent={pct} />
          </Card>

          <Card style={styles.card}>
            <MintRow
              label={t.targetAmount}
              amount={formatRupees(goal.targetPaise)}
            />
            <MintRow
              label={t.savedSoFar}
              amount={formatRupees(goal.savedPaise)}
            />
            <MintRow
              label={t.targetDate}
              amount={formatYm(goal.targetYearMonth) ?? t.notSet}
            />
            <MintRow
              label={t.priority}
              amount={`#${idx + 1}`}
              divider={false}
            />
          </Card>

          <GoalSavingsPanel goal={goal} />

          <View style={styles.actions}>
            <Button
              testID="goal-detail-check"
              label={t.checkEarlier}
              onPress={onCheckDate}
            />
            <Button
              testID="goal-detail-edit"
              variant="secondary"
              label={t.editGoal}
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
  progressCard: { gap: spacing.sm },
  actions: { gap: spacing.sm },
});
