import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useStrings } from '../../../i18n';
import {
  AppText,
  Button,
  Card,
  Screen,
  formatRupees,
  spacing,
  useColors,
} from '../../../ui';
import type { ChosenPlan } from '../components/ChooseRule';
import { monthLabel } from '../components/text';
import { usePlan } from '../hooks/usePlan';

/** "Your plan is ready": today's safe-to-spend and the goal dates (Home comes next). */
export function PlanReadyScreen({
  chosen,
  onHome,
}: {
  chosen: ChosenPlan;
  /** Wired when Home lands (next batch). */
  onHome?: () => void;
}): React.JSX.Element {
  const s = useStrings();
  const colors = useColors();
  const plan = usePlan();
  const month = s.goal.monthsLong[plan.today.getMonth()];

  return (
    <Screen
      testID="plan-ready"
      footer={
        onHome ? (
          <Button testID="go-home" label={s.plan.goHome} onPress={onHome} />
        ) : undefined
      }
    >
      <View style={styles.top}>
        <View
          style={[styles.tick, { backgroundColor: colors.primaryContainer }]}
        >
          <AppText variant="headlineMedium" color="primary">
            ✓
          </AppText>
        </View>
        <AppText variant="headlineMedium" accessibilityRole="header">
          {s.plan.readyTitle}
        </AppText>
        <AppText variant="bodyMedium" color="onSurfaceVariant">
          {s.plan.readySubtitle(`${month} · ${chosen.name}`)}
        </AppText>
      </View>
      <Card style={styles.card}>
        <AppText variant="labelMedium" color="onSurfaceVariant">
          {s.plan.safeToSpendToday}
        </AppText>
        <View style={styles.row}>
          <AppText testID="ready-daily" variant="displaySmall">
            {formatRupees(chosen.spend.day)}
          </AppText>
          <AppText variant="labelMedium" color="onSurfaceVariant">
            {s.plan.forDays(
              formatRupees(chosen.spend.month),
              new Date(
                plan.today.getFullYear(),
                plan.today.getMonth() + 1,
                0,
              ).getDate(),
            )}
          </AppText>
        </View>
      </Card>
      {chosen.goals.length > 0
        ? plan.goals.map((g, i) => {
            const d = chosen.goals[i];
            return (
              <Card key={g.id} style={styles.card}>
                <AppText variant="labelMedium" color="onSurfaceVariant">
                  {g.name}
                </AppText>
                <View style={styles.row}>
                  <AppText variant="titleLarge">
                    {formatRupees(g.targetPaise)}
                  </AppText>
                  {d && d.reachable && !d.alreadyReached ? (
                    <AppText variant="labelMedium" color="primary">
                      {s.plan.readyBy} {monthLabel(s, d.readyBy)}
                    </AppText>
                  ) : null}
                </View>
              </Card>
            );
          })
        : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  top: { alignItems: 'center', gap: spacing.sm, marginVertical: spacing.xl },
  tick: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  card: { gap: spacing.xs },
  row: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
  },
});
