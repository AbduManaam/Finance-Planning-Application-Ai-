import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useStrings } from '../../../i18n';
import {
  AppText,
  Button,
  Card,
  MintHeader,
  MintHero,
  MintRow,
  Screen,
  formatRupees,
  spacing,
  useColors,
} from '../../../ui';
import type { ChosenPlan } from '../components/ChooseRule';
import { monthLabel } from '../components/text';
import { usePlan } from '../hooks/usePlan';

/** #11 Getting started · Plan ready (01 · Mint, Step 7 of 7). */
export function PlanReadyScreen({
  chosen,
  onHome,
  onEditSetup,
}: {
  chosen: ChosenPlan;
  onHome?: () => void;
  onEditSetup?: () => void;
}): React.JSX.Element {
  const s = useStrings();
  const colors = useColors();
  const plan = usePlan();
  const month = s.goal.monthsLong[plan.today.getMonth()];
  const days = new Date(
    plan.today.getFullYear(),
    plan.today.getMonth() + 1,
    0,
  ).getDate();

  return (
    <Screen
      testID="plan-ready"
      header={<MintHeader brand title={s.appName} />}
      step={{ current: 7, total: 7 }}
      footer={
        onHome || onEditSetup ? (
          <View style={styles.footer}>
            {onHome ? (
              <Button testID="go-home" label={s.plan.goHome} onPress={onHome} />
            ) : null}
            {onEditSetup ? (
              <Button
                testID="ready-edit-setup"
                variant="secondary"
                label={s.plan.editIncome}
                onPress={onEditSetup}
              />
            ) : null}
          </View>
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

      <MintHero
        eyebrow={s.plan.safeToSpendToday}
        amount={formatRupees(chosen.spend.day)}
        amountTestID="ready-daily"
        subtitle={s.plan.forDays(formatRupees(chosen.spend.month), days)}
      />

      {plan.base ? (
        <Card style={styles.card}>
          <MintRow
            label={s.settings.incomes}
            amount={formatRupees(plan.base.income)}
          />
          <MintRow
            label={s.settings.fixedCosts}
            amount={`−${formatRupees(plan.base.monthlyFixed)}`}
          />
          <MintRow
            label={s.plan.leftToPlan}
            amount={formatRupees(plan.base.toPlan)}
            divider={false}
          />
        </Card>
      ) : null}

      {chosen.goals.length > 0 ? (
        <Card style={styles.card}>
          {plan.goals.map((g, i) => {
            const d = chosen.goals[i];
            const readyText =
              d && d.reachable && !d.alreadyReached
                ? `${s.plan.readyBy} ${monthLabel(s, d.readyBy)}`
                : undefined;
            return (
              <MintRow
                key={g.id}
                label={g.name}
                detail={readyText}
                amount={formatRupees(g.targetPaise)}
                icon="goal"
                divider={i < plan.goals.length - 1}
              />
            );
          })}
        </Card>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  top: { alignItems: 'center', gap: spacing.xs, marginVertical: spacing.xs },
  tick: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  card: { paddingVertical: spacing.xs },
  footer: { gap: spacing.sm },
});
