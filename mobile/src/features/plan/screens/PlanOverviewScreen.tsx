import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useStrings } from '../../../i18n';
import {
  AppText,
  Button,
  Card,
  MintBottomNav,
  MintGrid2,
  MintHeader,
  MintMetric,
  MintPill,
  MintRow,
  MintSection,
  MintSplitBar,
  Screen,
  formatRupees,
  spacing,
} from '../../../ui';
import { ruleName } from '../components/text';
import { useDailyMint } from '../hooks/useDailyMint';
import { percentOf } from '../hooks/usePlan';

export interface PlanOverviewScreenProps {
  onChangePlan: () => void;
  onChangeTiming?: () => void;
  onManageInputs: () => void;
  onRules: () => void;
  onHistory: () => void;
  onMonthEnd: () => void;
  onBack?: () => void;
  onNotifications?: () => void;
  onMore?: () => void;
  onNavHome?: () => void;
  onScanPay?: () => void;
  onNavAsk?: () => void;
  onNavGoals?: () => void;
}

/** #22 Plan & rules · Plan overview (01 · Mint). */
export function PlanOverviewScreen({
  onChangePlan,
  onChangeTiming,
  onManageInputs,
  onRules,
  onHistory,
  onMonthEnd,
  onBack,
  onNotifications,
  onMore,
  onNavHome,
  onScanPay,
  onNavAsk,
  onNavGoals,
}: PlanOverviewScreenProps): React.JSX.Element {
  const s = useStrings();
  const t = s.mint.planOverview;
  const { plan, home } = useDailyMint();
  const income = plan.base?.income ?? home.expectedSalary;
  const fixed = plan.base?.monthlyFixed ?? home.monthlyFixed ?? 0;
  const toPlan = plan.base?.toPlan ?? Math.max(0, income - fixed);

  const shareOf = (name: string): number | null => {
    const spec = home.rule?.buckets?.find(sb => sb.name === name);
    return spec ? percentOf(spec.bp) : null;
  };

  const segments = home.buckets.map(b => ({
    label: b.name,
    percent: shareOf(b.name) ?? 0,
    color: (b.kind === 'spend'
      ? 'primary'
      : b.kind === 'invest'
      ? 'bucketInvest'
      : 'bucketSave') as 'primary' | 'bucketInvest' | 'bucketSave',
  }));

  return (
    <Screen
      testID="mint-plan-overview"
      header={
        <MintHeader
          title={s.appName}
          onBack={onBack}
          onNotifications={onNotifications}
          onMore={onMore}
        />
      }
      title={t.title}
      subtitle={
        home.cycle ? `${home.cycle.start} – ${home.cycle.end}` : undefined
      }
      flushFooter
      footer={
        onNavHome ? (
          <MintBottomNav
            active="plan"
            onHome={onNavHome}
            onPlan={() => {}}
            onScanPay={onScanPay}
            scanPayLabel={s.scanPay.open}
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
      <MintGrid2>
        <MintMetric
          label={t.monthlyIncome}
          value={formatRupees(income)}
          note={plan.incomes.map(i => i.name).join(', ') || undefined}
        />
        <MintMetric
          label={t.fixedCosts}
          value={formatRupees(fixed)}
          note={t.reservedFirst}
        />
      </MintGrid2>

      <Card style={styles.ruleCard}>
        <MintRow
          label={t.leftToPlan}
          amount={formatRupees(toPlan)}
          divider={false}
        />
      </Card>

      {home.rule ? (
        <Card style={styles.ruleCard}>
          <View style={styles.ruleHead}>
            <View>
              <AppText variant="labelMedium" color="onSurfaceVariant">
                {t.currentRule}
              </AppText>
              <AppText variant="headlineMedium" accessibilityRole="header">
                {ruleName(s, home.rule)}
              </AppText>
            </View>
            <MintPill label={t.activePill} />
          </View>
          {segments.some(seg => seg.percent > 0) ? (
            <MintSplitBar segments={segments} />
          ) : null}
          {home.buckets.map((b, i) => {
            const pct = shareOf(b.name);
            return (
              <MintRow
                key={b.name}
                label={b.name}
                detail={pct !== null ? `${pct}%` : undefined}
                amount={formatRupees(b.amount)}
                divider={i < home.buckets.length - 1}
              />
            );
          })}
        </Card>
      ) : null}

      <View style={styles.actions}>
        <Button
          testID="plan-change-btn"
          label={t.changePlan}
          onPress={onChangeTiming ?? onChangePlan}
        />
        <Button
          testID="plan-manage-inputs"
          variant="secondary"
          label={t.manageInputs}
          onPress={onManageInputs}
        />
      </View>

      <MintSection title={t.morePlanning} />
      <Card style={styles.listCard}>
        <MintRow
          testID="plan-to-rules"
          label={t.rulesRow}
          detail={t.rulesSub}
          icon="plan"
          onPress={onRules}
        />
        <MintRow
          testID="plan-to-history"
          label={t.historyRow}
          detail={t.historySub}
          icon="list"
          onPress={onHistory}
        />
        <MintRow
          testID="plan-to-month-end"
          label={t.monthEndRow}
          detail={t.monthEndSub}
          icon="calendar"
          onPress={onMonthEnd}
          divider={false}
        />
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  ruleCard: { gap: spacing.sm },
  ruleHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  listCard: { padding: 0, overflow: 'hidden' },
  actions: { gap: spacing.sm },
});
