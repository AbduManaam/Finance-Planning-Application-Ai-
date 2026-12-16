import React from 'react';
import { StyleSheet } from 'react-native';
import { useStrings } from '../../../i18n';
import {
  Card,
  MintBottomNav,
  MintCallout,
  MintHeader,
  MintHero,
  MintRow,
  MintStatusBanner,
  Screen,
  formatRupees,
} from '../../../ui';
import {
  useInsights,
  type InsightsDeps,
  type InsightsInputContext,
} from '../hooks/useInsights';

export interface SubscriptionsScreenProps {
  planContext: InsightsInputContext;
  deps?: InsightsDeps;
  onBack: () => void;
  onNotifications?: () => void;
  onMore?: () => void;
  onNavHome?: () => void;
  onNavPlan?: () => void;
  onNavAsk?: () => void;
  onNavGoals?: () => void;
}

/** #48 Tools & Plus · Recurring subscriptions (01 · Mint). */
export function SubscriptionsScreen({
  planContext,
  deps,
  onBack,
  onNotifications,
  onMore,
  onNavHome,
  onNavPlan,
  onNavAsk,
  onNavGoals,
}: SubscriptionsScreenProps): React.JSX.Element {
  const s = useStrings();
  const t = s.mint.subscriptionsScreen;
  const insights = useInsights(planContext, deps);
  const items = insights.report?.recurring ?? [];

  return (
    <Screen
      testID="mint-subscriptions"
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
            active="plan"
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
      <MintStatusBanner status="plus" />

      <MintHero
        eyebrow={t.totalLabel}
        amount={`${items.length}`}
        subtitle={
          items[0]
            ? `${items[0].merchant} · ${formatRupees(items[0].amount)}`
            : t.none
        }
      />

      <Card style={styles.card}>
        {items.length === 0 ? (
          <MintRow label={t.none} icon="list" divider={false} />
        ) : (
          items.map((item, i) => (
            <MintRow
              key={`${item.merchant}-${i}`}
              testID={`sub-row-${i}`}
              label={item.merchant}
              detail={`${item.count}x · ${item.lastSeenOn}`}
              amount={formatRupees(item.amount)}
              icon="calendar"
              divider={i < items.length - 1}
            />
          ))
        )}
      </Card>

      <MintCallout>{t.callout}</MintCallout>
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { padding: 0, overflow: 'hidden' },
});
