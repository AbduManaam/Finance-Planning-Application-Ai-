import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useStrings } from '../../../i18n';
import {
  AppText,
  Button,
  Card,
  MintBottomNav,
  MintHeader,
  MintHero,
  MintPill,
  MintProgressBar,
  MintRow,
  Screen,
  formatRupees,
  spacing,
} from '../../../ui';
import { useDailyMint } from '../hooks/useDailyMint';
import { firstMonthPoolForCycle } from '../hooks/useHome';

export interface GoalsOverviewScreenProps {
  onOpenGoal: (goalId: number) => void;
  onCheckDate: () => void;
  onAddGoal: () => void;
  onBack?: () => void;
  onNotifications?: () => void;
  onMore?: () => void;
  onNavHome?: () => void;
  onNavPlan?: () => void;
  onScanPay?: () => void;
  onNavAsk?: () => void;
}

/** #36 Goals & assistant · Goals overview (01 · Mint). */
export function GoalsOverviewScreen({
  onOpenGoal,
  onCheckDate,
  onAddGoal,
  onBack,
  onNotifications,
  onMore,
  onNavHome,
  onNavPlan,
  onScanPay,
  onNavAsk,
}: GoalsOverviewScreenProps): React.JSX.Element {
  const s = useStrings();
  const t = s.mint.goalsOverview;
  const { plan, home } = useDailyMint();

  const primaryGoal = plan.goals[0] ?? null;
  const activePool =
    firstMonthPoolForCycle(home.accounting, home.goalSchedule) ??
    home.goalsPerMonth;

  return (
    <Screen
      testID="mint-goals-overview"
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
            onScanPay={onScanPay}
            scanPayLabel={s.scanPay.open}
            onAsk={onNavAsk}
            onGoals={() => {}}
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
        eyebrow={primaryGoal ? primaryGoal.name : t.totalTarget}
        amount={formatRupees(primaryGoal ? primaryGoal.targetPaise : 0)}
        subtitle={`${formatRupees(activePool)} / mo`}
      />

      {plan.goals.length === 0 ? (
        <Card style={styles.card}>
          <MintRow label={t.noGoals} icon="goal" divider={false} />
        </Card>
      ) : (
        plan.goals.map((g, idx) => {
          const pct =
            g.targetPaise > 0
              ? Math.min(100, Math.round((g.savedPaise * 100) / g.targetPaise))
              : 0;
          const ready = home.goalDates[idx];
          const pillLabel = ready?.alreadyReached
            ? s.plan.alreadyThere
            : ready?.reachable
            ? ready.readyBy
            : undefined;
          return (
            <Card key={g.id} style={styles.goalCard}>
              <View style={styles.goalHead}>
                <AppText variant="titleMedium">{g.name}</AppText>
                {pillLabel ? <MintPill label={pillLabel} /> : null}
              </View>
              <AppText variant="bodyMedium" color="onSurfaceVariant">
                {`${formatRupees(g.savedPaise)} / ${formatRupees(
                  g.targetPaise,
                )}`}
              </AppText>
              <MintProgressBar percent={pct} />
              <Button
                testID={`goal-open-${g.id}`}
                variant="secondary"
                label={t.viewGoal}
                onPress={() => onOpenGoal(g.id)}
              />
            </Card>
          );
        })
      )}

      <View style={styles.actions}>
        <Button
          testID="goals-check-date"
          label={t.checkDate}
          onPress={onCheckDate}
        />
        <Button
          testID="goals-edit"
          variant="secondary"
          label={t.editGoals}
          onPress={onAddGoal}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { padding: 0, overflow: 'hidden' },
  goalCard: { gap: spacing.sm },
  goalHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  actions: { gap: spacing.sm },
});
