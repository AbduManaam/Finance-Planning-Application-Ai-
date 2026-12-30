import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useStrings } from '../../../i18n';
import {
  AppText,
  Button,
  Card,
  Screen,
  formatRupees,
  radius,
  spacing,
  useColors,
} from '../../../ui';
import {
  useInsights,
  type InsightsDeps,
  type InsightsInputContext,
} from '../hooks/useInsights';

/**
 * Insights & Forecasting (M15): monthly spending trend deltas, category breakdown
 * bars, recurring subscription detection, and 6-month savings/goal trajectory —
 * every amount and percentage comes from the Go engine.
 */
export function InsightsScreen({
  onBack,
  planContext,
  deps,
}: {
  onBack: () => void;
  planContext: InsightsInputContext;
  deps?: InsightsDeps;
}): React.JSX.Element {
  const s = useStrings();
  const colors = useColors();
  const insights = useInsights(planContext, deps);

  if (insights.tier === 'loading') {
    return <Screen testID="insights" onBack={onBack} />;
  }

  if (insights.tier === 'free') {
    return (
      <Screen
        testID="insights"
        title={s.insights.upgradeTitle}
        onBack={onBack}
        footer={<Button label={s.common.back} onPress={onBack} />}
      >
        <AppText testID="insights-upgrade" variant="bodyLarge">
          {s.insights.upgradeBody}
        </AppText>
      </Screen>
    );
  }

  const r = insights.report;

  return (
    <Screen testID="insights" title={s.insights.title} onBack={onBack}>
      <AppText variant="bodyMedium" color="onSurfaceVariant">
        {s.insights.intro}
      </AppText>
      {insights.loading && !r ? (
        <AppText
          testID="insights-loading"
          variant="bodyMedium"
          color="onSurfaceVariant"
        >
          {s.insights.loading}
        </AppText>
      ) : null}
      {insights.failed ? (
        <Card style={styles.card}>
          <AppText testID="insights-error" variant="bodyMedium" color="error">
            {s.insights.loadError}
          </AppText>
          <Button
            testID="insights-retry"
            variant="secondary"
            label={s.insights.retry}
            onPress={insights.reload}
          />
        </Card>
      ) : null}

      {r ? (
        <>
          <Card testID="insights-summary" style={styles.card}>
            <AppText variant="titleMedium">{s.insights.summaryTitle}</AppText>
            <AppText variant="headlineMedium">
              {formatRupees(r.currentTotal)}
            </AppText>
            <AppText variant="bodyMedium" color="onSurfaceVariant">
              {s.insights.previousSpent(formatRupees(r.previousTotal))}
            </AppText>
            <AppText
              testID="insights-delta"
              variant="labelLarge"
              color={r.totalDelta > 0 ? 'warning' : 'primary'}
            >
              {r.totalDelta === 0
                ? s.insights.deltaSame
                : r.totalDelta > 0
                ? s.insights.deltaUp(
                    formatRupees(r.totalDelta),
                    r.totalChangePct,
                  )
                : s.insights.deltaDown(
                    formatRupees(-r.totalDelta),
                    -r.totalChangePct,
                  )}
            </AppText>
            <AppText variant="bodyMedium">
              {s.insights.savingsRate(r.savingsRatePct)}
            </AppText>
            {insights.meta?.currentInProgress ? (
              <AppText
                testID="insights-partial-note"
                variant="labelMedium"
                color="onSurfaceVariant"
              >
                {s.insights.currentPartialNote(
                  insights.meta.currentStart,
                  insights.meta.currentEnd,
                )}
              </AppText>
            ) : null}
            {insights.meta && !insights.meta.hasPrevCycle ? (
              <AppText
                testID="insights-no-prev-note"
                variant="labelMedium"
                color="onSurfaceVariant"
              >
                {s.insights.noPrevCycleNote}
              </AppText>
            ) : null}
          </Card>

          <Card testID="insights-categories" style={styles.card}>
            <AppText variant="titleMedium">
              {s.insights.categoriesTitle}
            </AppText>
            {r.categories.length === 0 ? (
              <AppText variant="bodyMedium" color="onSurfaceVariant">
                {s.insights.noCategories}
              </AppText>
            ) : (
              r.categories.map(cat => {
                const catMap = s.home.categories as Record<string, string>;
                const label = catMap[cat.category] ?? cat.category;
                return (
                  <View
                    key={cat.category}
                    testID={`insight-cat-${cat.category}`}
                    style={styles.barItem}
                  >
                    <View style={styles.barHeader}>
                      <AppText variant="bodyLarge">{label}</AppText>
                      <AppText variant="bodyLarge">
                        {formatRupees(cat.current)} ({cat.sharePct}%)
                      </AppText>
                    </View>
                    <AppText variant="bodyMedium" color="onSurfaceVariant">
                      {s.insights.previous(formatRupees(cat.previous))}
                    </AppText>
                    <View
                      style={[
                        styles.track,
                        { backgroundColor: colors.surfaceVariant },
                      ]}
                    >
                      <View
                        style={[
                          styles.fill,
                          {
                            width: `${Math.min(
                              100,
                              Math.max(0, cat.sharePct),
                            )}%`,
                            backgroundColor: colors.primary,
                          },
                        ]}
                      />
                    </View>
                  </View>
                );
              })
            )}
          </Card>

          <Card testID="insights-recurring" style={styles.card}>
            <AppText variant="titleMedium">{s.insights.recurringTitle}</AppText>
            {r.recurring.length === 0 ? (
              <AppText variant="bodyMedium" color="onSurfaceVariant">
                {s.insights.noRecurring}
              </AppText>
            ) : (
              r.recurring.map(rec => (
                <View
                  key={`${rec.merchant}-${rec.amount}`}
                  testID={`insight-rec-${rec.merchant}`}
                  style={styles.recRow}
                >
                  <View style={styles.recText}>
                    <AppText variant="bodyLarge">{rec.merchant}</AppText>
                    <AppText variant="labelMedium" color="onSurfaceVariant">
                      {s.insights.recurringDetail(rec.count, rec.lastSeenOn)}
                    </AppText>
                  </View>
                  <AppText variant="titleMedium">
                    {formatRupees(rec.amount)}
                  </AppText>
                </View>
              ))
            )}
          </Card>

          <Card testID="insights-forecast" style={styles.card}>
            <AppText variant="titleMedium">{s.insights.forecastTitle}</AppText>
            {insights.meta?.forecastRange ? (
              <AppText
                testID="insights-forecast-window"
                variant="labelMedium"
                color="onSurfaceVariant"
              >
                {s.insights.forecastRange(
                  insights.meta.forecastRange.from,
                  insights.meta.forecastRange.to,
                )}
              </AppText>
            ) : null}
            <AppText variant="bodyMedium">{s.insights.planned}</AppText>
            {r.forecast.some(pt => pt.atPreviousPace !== undefined) ? (
              <AppText variant="bodyMedium">{s.insights.scenario}</AppText>
            ) : null}
            {r.forecast.map(pt => (
              <View
                key={pt.month}
                testID={`insight-forecast-${pt.month}`}
                style={styles.barItem}
              >
                <View style={styles.barHeader}>
                  <AppText variant="bodyMedium">{pt.month}</AppText>
                  <AppText variant="bodyLarge">
                    {formatRupees(pt.projectedSavings)}
                  </AppText>
                </View>
                {pt.atPreviousPace !== undefined ? (
                  <AppText testID={`pace-${pt.month}`} variant="bodyMedium">
                    {s.insights.pace(formatRupees(pt.atPreviousPace))}
                  </AppText>
                ) : null}
                <View
                  style={[
                    styles.track,
                    { backgroundColor: colors.surfaceVariant },
                  ]}
                >
                  <View
                    style={[
                      styles.fill,
                      {
                        width: `${Math.min(100, Math.max(0, pt.progressPct))}%`,
                        backgroundColor: colors.primary,
                      },
                    ]}
                  />
                </View>
              </View>
            ))}
            {r.goals.length > 0 ? (
              <View style={styles.goals}>
                <AppText variant="labelLarge">
                  {s.insights.projectedGoals}
                </AppText>
                {r.goals.map(g => (
                  <AppText
                    key={g.name}
                    testID={`insight-goal-${g.name}`}
                    variant="bodyMedium"
                  >
                    {g.alreadyReached
                      ? s.insights.goalReached(g.name)
                      : g.reachable
                      ? s.insights.goalReady(g.name, g.readyBy)
                      : s.insights.goalUnreachable(g.name)}
                  </AppText>
                ))}
              </View>
            ) : null}
          </Card>
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.sm },
  barItem: { gap: spacing.xs },
  barHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  track: {
    height: 8,
    borderRadius: radius.sm,
    overflow: 'hidden',
  },
  fill: {
    height: 8,
    borderRadius: radius.sm,
  },
  recRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  recText: { flex: 1 },
  goals: { gap: spacing.xs, paddingTop: spacing.xs },
});
