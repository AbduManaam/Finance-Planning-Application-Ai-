import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useStrings } from '../../../i18n';
import {
  Button,
  Card,
  MintBottomNav,
  MintHeader,
  MintHero,
  MintRow,
  Screen,
  formatRupees,
  spacing,
} from '../../../ui';
import { useDailyMint } from '../hooks/useDailyMint';

export interface BillsScreenProps {
  onAddCost: () => void;
  onAlerts: () => void;
  onBack?: () => void;
  onNotifications?: () => void;
  onMore?: () => void;
  onNavHome?: () => void;
  onNavPlan?: () => void;
  onNavAsk?: () => void;
  onNavGoals?: () => void;
}

/** #20 Daily money · Bills & EMIs (01 · Mint). */
export function BillsScreen({
  onAddCost,
  onAlerts,
  onBack,
  onNotifications,
  onMore,
  onNavHome,
  onNavPlan,
  onNavAsk,
  onNavGoals,
}: BillsScreenProps): React.JSX.Element {
  const s = useStrings();
  const t = s.mint.billsScreen;
  const { home, recentCycleCosts } = useDailyMint();

  return (
    <Screen
      testID="mint-bills"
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
            active="home"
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
      <MintHero
        eyebrow={t.monthlyTotal}
        amount={formatRupees(home.monthlyFixed ?? 0)}
        subtitle={
          recentCycleCosts.length > 0
            ? `${recentCycleCosts.length} items`
            : undefined
        }
      />

      <Card style={styles.card}>
        {recentCycleCosts.length === 0 ? (
          <MintRow label={t.none} icon="calendar" divider={false} />
        ) : (
          recentCycleCosts.map((cost, i) => {
            const repeat = s.fixed.repeatEvery[cost.repeatMonths] ?? '';
            const monthIdx = cost.nextDueYearMonth
              ? (cost.nextDueYearMonth % 100) - 1
              : -1;
            const due =
              monthIdx >= 0 && monthIdx < 12
                ? `${s.fixed.dueOn(cost.dueDay)} · ${s.goal.months[monthIdx]}`
                : s.fixed.dueOn(cost.dueDay);
            return (
              <MintRow
                key={cost.id}
                testID={`bill-row-${cost.id}`}
                label={cost.name}
                detail={repeat ? `${repeat} · ${due}` : due}
                amount={formatRupees(cost.amountPaise)}
                icon="calendar"
                divider={i < recentCycleCosts.length - 1}
              />
            );
          })
        )}
      </Card>

      <View style={styles.actions}>
        <Button testID="bills-add-cost" label={t.addCost} onPress={onAddCost} />
        <Button
          testID="bills-alerts"
          variant="secondary"
          label={t.prefs}
          onPress={onAlerts}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { padding: 0, overflow: 'hidden' },
  actions: { gap: spacing.sm },
});
