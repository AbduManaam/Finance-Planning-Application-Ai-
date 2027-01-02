import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useStrings } from '../../../i18n';
import {
  Button,
  Card,
  MintBarChart,
  MintBottomNav,
  MintCallout,
  MintHeader,
  MintHero,
  MintRow,
  MintStatusBanner,
  Screen,
  formatRupees,
  spacing,
} from '../../../ui';
import {
  useInsights,
  type InsightsDeps,
  type InsightsInputContext,
} from '../hooks/useInsights';

export interface ForecastScreenProps {
  planContext: InsightsInputContext;
  deps?: InsightsDeps;
  onCalendar?: () => void;
  onPricing?: () => void;
  onBack: () => void;
  onNotifications?: () => void;
  onMore?: () => void;
  onNavHome?: () => void;
  onNavPlan?: () => void;
  onNavAsk?: () => void;
  onNavGoals?: () => void;
}

/** #47 Tools & Plus · Cash-flow forecast (01 · Mint). */
export function ForecastScreen({
  planContext,
  deps,
  onCalendar,
  onPricing,
  onBack,
  onNotifications,
  onMore,
  onNavHome,
  onNavPlan,
  onNavAsk,
  onNavGoals,
}: ForecastScreenProps): React.JSX.Element {
  const s = useStrings();
  const t = s.mint.forecastScreen;
  const insights = useInsights(planContext, deps);
  const forecast = insights.report?.forecast ?? [];
  const lastPoint = forecast[forecast.length - 1] ?? null;

  return (
    <Screen
      testID="mint-forecast"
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
        eyebrow={t.projectedTitle}
        amount={lastPoint ? formatRupees(lastPoint.projectedSavings) : '—'}
        subtitle={
          forecast.length > 0 && lastPoint
            ? `${forecast[0].month} – ${lastPoint.month}`
            : undefined
        }
      />

      {forecast.length > 0 ? (
        <Card style={styles.card}>
          <MintBarChart
            bars={forecast.map(pt => ({
              label: pt.month.slice(5),
              value: Math.max(0, pt.projectedSavings),
            }))}
          />
          {forecast.map((pt, i) => (
            <MintRow
              key={pt.month}
              label={pt.month}
              detail={`${pt.progressPct}%`}
              amount={formatRupees(pt.projectedSavings)}
              divider={i < forecast.length - 1}
            />
          ))}
        </Card>
      ) : null}

      <MintCallout>{t.callout}</MintCallout>

      <View style={styles.actions}>
        {onCalendar ? (
          <Button
            testID="forecast-calendar"
            label={t.viewCalendar}
            onPress={onCalendar}
          />
        ) : null}
        {onPricing ? (
          <Button
            testID="forecast-pricing"
            variant="secondary"
            label={t.explorePlus}
            onPress={onPricing}
          />
        ) : null}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.sm },
  actions: { gap: spacing.sm },
});
