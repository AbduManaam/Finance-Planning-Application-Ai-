import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { BalanceSnapshot } from '../hooks/useHome';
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
import { AvailableMoneySheet } from '../components/AvailableMoneySheet';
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
  const [availOpen, setAvailOpen] = useState(false);
  const [onboardingSnap, setOnboardingSnap] = useState<BalanceSnapshot | null>(
    null,
  );
  useEffect(() => {
    let live = true;
    plan.store.cycleSnapshot?.().then(snap => {
      if (live) setOnboardingSnap(snap);
    });
    return () => {
      live = false;
    };
  }, [plan.store]);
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

      <Card testID="plan-ready-available-card" style={styles.availCard}>
        <AppText variant="titleMedium">
          {s.home.availableMoney.onboardingOffer}
        </AppText>
        <AppText variant="bodyMedium" color="onSurfaceVariant">
          {onboardingSnap
            ? s.home.availableMoney.provenance(
                formatRupees(onboardingSnap.reportedBalancePaise),
                s.home.availableMoney.scopes[onboardingSnap.scope],
                onboardingSnap.asOfDate,
              )
            : s.home.availableMoney.onboardingNote}
        </AppText>
        <Button
          testID="plan-ready-avail-btn"
          variant="secondary"
          label={
            onboardingSnap
              ? s.home.availableMoney.cta
              : s.home.availableMoney.onboardingOffer
          }
          onPress={() => setAvailOpen(true)}
        />
      </Card>

      <AvailableMoneySheet
        visible={availOpen}
        source="onboarding"
        fixedCosts={plan.costs}
        goalsPerMonth={0}
        existingSnapshot={onboardingSnap}
        currentDaily={chosen.spend.day}
        currentSpendLeft={chosen.spend.month}
        math={plan.math}
        onApply={async draft => {
          try {
            const saved = await plan.store.saveBalanceSnapshot(draft);
            setOnboardingSnap(saved);
            return true;
          } catch {
            return false;
          }
        }}
        onClear={
          onboardingSnap && plan.store.clearBalanceSnapshot
            ? async () => {
                if (!plan.store.clearBalanceSnapshot) return false;
                await plan.store.clearBalanceSnapshot();
                setOnboardingSnap(null);
                return true;
              }
            : undefined
        }
        onClose={() => setAvailOpen(false)}
      />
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
  availCard: { gap: spacing.sm },
  footer: { gap: spacing.sm },
});
