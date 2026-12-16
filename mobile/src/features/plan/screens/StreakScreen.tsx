import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useStrings } from '../../../i18n';
import {
  AppText,
  Card,
  MintBottomNav,
  MintCallout,
  MintGrid2,
  MintHeader,
  MintHero,
  MintMetric,
  Screen,
  radius,
  spacing,
  useColors,
} from '../../../ui';
import { useDailyMint } from '../hooks/useDailyMint';

const DAY_LABELS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

export interface StreakScreenProps {
  onBack?: () => void;
  onNotifications?: () => void;
  onMore?: () => void;
  onNavHome?: () => void;
  onNavPlan?: () => void;
  onNavAsk?: () => void;
  onNavGoals?: () => void;
}

/** #21 Daily money · Budget streak (01 · Mint). */
export function StreakScreen({
  onBack,
  onNotifications,
  onMore,
  onNavHome,
  onNavPlan,
  onNavAsk,
  onNavGoals,
}: StreakScreenProps): React.JSX.Element {
  const s = useStrings();
  const t = s.mint.streakScreen;
  const c = useColors();
  const { streak } = useDailyMint();

  const weekHits = DAY_LABELS.map(
    (_, idx) => idx < Math.min(7, Math.max(0, streak.onTrackDays)),
  );

  return (
    <Screen
      testID="mint-streak"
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
        eyebrow={t.heroLabel}
        amount={t.days(streak.onTrackDays)}
        subtitle={t.withinAllowance}
      />

      <Card style={styles.weekCard}>
        <AppText variant="titleMedium">{t.thisWeek}</AppText>
        <View style={styles.weekRow}>
          {DAY_LABELS.map((label, i) => {
            const hit = weekHits[i];
            return (
              <View key={`streak-day-${i}`} style={styles.dayCol}>
                <View
                  style={[
                    styles.dayBadge,
                    {
                      backgroundColor: hit ? c.primary : c.surfaceVariant,
                    },
                  ]}
                >
                  <AppText
                    variant="labelMedium"
                    color={hit ? 'onPrimary' : 'onSurfaceVariant'}
                  >
                    {hit ? '✓' : '·'}
                  </AppText>
                </View>
                <AppText variant="labelMedium" color="onSurfaceVariant">
                  {label}
                </AppText>
              </View>
            );
          })}
        </View>
      </Card>

      <MintCallout>{t.note}</MintCallout>

      <MintGrid2>
        <MintMetric
          label={t.withinBudget}
          value={t.days(streak.onTrackDays)}
          testID="streak-on-track"
        />
        <MintMetric
          label={t.loggingDays}
          value={t.days(streak.loggingDays)}
          testID="streak-logging"
        />
      </MintGrid2>
    </Screen>
  );
}

const styles = StyleSheet.create({
  weekCard: { gap: spacing.md },
  weekRow: { flexDirection: 'row', justifyContent: 'space-between' },
  dayCol: { alignItems: 'center', gap: spacing.xs, flex: 1 },
  dayBadge: {
    width: 34,
    height: 34,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
