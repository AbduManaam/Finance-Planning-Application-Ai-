import React from 'react';
import { StyleSheet } from 'react-native';
import { useStrings } from '../../../i18n';
import {
  Card,
  MintBottomNav,
  MintHeader,
  MintRow,
  MintSection,
  Screen,
} from '../../../ui';

export interface MoreToolsScreenProps {
  onActivity: () => void;
  onCalendar: () => void;
  onStreak: () => void;
  onReports: () => void;
  onPacks: () => void;
  onInsights: () => void;
  onForecast: () => void;
  onSubscriptions: () => void;
  onSplitBills: () => void;
  onReceipts: () => void;
  onScanPay: () => void;
  onQuickAsk: () => void;
  onPricing: () => void;
  onSettings: () => void;
  onSupport: () => void;
  onDebugScreens?: () => void;
  onBack?: () => void;
  onNotifications?: () => void;
  onNavHome?: () => void;
  onNavPlan?: () => void;
  onNavAsk?: () => void;
  onNavGoals?: () => void;
}

/** #43 Tools & Plus · More tools hub (01 · Mint). */
export function MoreToolsScreen({
  onActivity,
  onCalendar,
  onStreak,
  onReports,
  onInsights,
  onForecast,
  onSubscriptions,
  onReceipts,
  onScanPay,
  onSettings,
  onSupport,
  onDebugScreens,
  onBack,
  onNotifications,
  onNavHome,
  onNavPlan,
  onNavAsk,
  onNavGoals,
}: MoreToolsScreenProps): React.JSX.Element {
  const s = useStrings();
  const t = s.mint.moreTools;

  return (
    <Screen
      testID="mint-more-tools"
      header={
        <MintHeader
          title={s.appName}
          onBack={onBack}
          onNotifications={onNotifications}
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
      <MintSection title={t.everyday} />
      <Card style={styles.card}>
        <MintRow
          testID="more-activity"
          label={t.activity}
          detail={t.activitySub}
          icon="list"
          onPress={onActivity}
        />
        <MintRow
          testID="more-calendar"
          label={t.calendarBills}
          detail={t.calendarSub}
          icon="calendar"
          onPress={onCalendar}
        />
        <MintRow
          testID="more-streak"
          label={t.streak}
          detail={t.streakSub}
          icon="check"
          onPress={onStreak}
          divider={false}
        />
      </Card>

      <MintSection title={t.planningPlus} />
      <Card style={styles.card}>
        <MintRow
          testID="more-reports"
          label={t.reports}
          detail={t.reportsSub}
          icon="chart"
          onPress={onReports}
        />
        <MintRow
          testID="more-insights"
          label={t.insights}
          detail={t.insightsSub}
          icon="chart"
          onPress={onInsights}
        />
        <MintRow
          testID="more-forecast"
          label={t.forecast}
          detail={t.forecastSub}
          icon="chart"
          onPress={onForecast}
        />
        <MintRow
          testID="more-subscriptions"
          label={t.subscriptions}
          detail={t.subscriptionsSub}
          icon="calendar"
          onPress={onSubscriptions}
        />
        <MintRow
          testID="more-receipts"
          label={t.receipts}
          detail={t.receiptsSub}
          icon="list"
          onPress={onReceipts}
        />
        <MintRow
          testID="more-scan-pay"
          label={t.scanPay}
          detail={t.scanPaySub}
          icon="qr"
          onPress={onScanPay}
          divider={false}
        />
      </Card>

      <MintSection title={t.account} />
      <Card style={styles.card}>
        <MintRow
          testID="more-settings"
          label={t.settings}
          detail={t.settingsSub}
          icon="settings"
          onPress={onSettings}
        />
        <MintRow
          testID="more-support"
          label={t.support}
          detail={t.supportSub}
          icon="ask"
          onPress={onSupport}
          divider={Boolean(__DEV__ && onDebugScreens)}
        />
        {__DEV__ && onDebugScreens ? (
          <MintRow
            testID="more-debug-screens"
            label={t.debugScreens}
            detail={t.debugSub}
            icon="list"
            pill="DEV"
            pillTone="rule"
            onPress={onDebugScreens}
            divider={false}
          />
        ) : null}
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { padding: 0, overflow: 'hidden' },
});
