import React from 'react';
import { StyleSheet } from 'react-native';
import { useStrings } from '../../../i18n';
import {
  Button,
  Card,
  MintBottomNav,
  MintHeader,
  MintRow,
  Screen,
} from '../../../ui';
import { useToolsSnapshot } from '../hooks/useToolsData';

export interface ReportDetailScreenProps {
  monthLabel?: string;
  onMonthEnd: () => void;
  onBack: () => void;
  onNotifications?: () => void;
  onMore?: () => void;
  onNavHome?: () => void;
  onNavPlan?: () => void;
  onNavAsk?: () => void;
  onNavGoals?: () => void;
}

/** #45 Tools & Plus · Report detail (01 · Mint). */
export function ReportDetailScreen({
  monthLabel,
  onMonthEnd,
  onBack,
  onNotifications,
  onMore,
  onNavHome,
  onNavPlan,
  onNavAsk,
  onNavGoals,
}: ReportDetailScreenProps): React.JSX.Element {
  const s = useStrings();
  const t = s.mint.reports;
  const tools = useToolsSnapshot();

  return (
    <Screen
      testID="mint-report-detail"
      header={
        <MintHeader
          title={s.appName}
          onBack={onBack}
          onNotifications={onNotifications}
          onMore={onMore}
        />
      }
      title={t.detailTitle}
      subtitle={monthLabel ?? tools.history[0]?.effectiveFrom}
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
      <Card style={styles.card}>
        <MintRow
          label={t.allocation}
          amount={`${tools.history.length}`}
          icon="chart"
        />
        <MintRow
          label={t.csvTitle}
          icon="down"
          onPress={() => tools.exportFile(s.localData.export, 'csv')}
        />
        <MintRow
          label={t.excelTitle}
          icon="down"
          onPress={() => tools.exportFile(s.localData.excel, 'excel')}
          divider={false}
        />
      </Card>

      <Button
        testID="report-detail-month-end"
        label={t.openPdf}
        onPress={onMonthEnd}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { padding: 0, overflow: 'hidden' },
});
