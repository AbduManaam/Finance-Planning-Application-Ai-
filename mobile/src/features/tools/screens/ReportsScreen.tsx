import React from 'react';
import { StyleSheet } from 'react-native';
import { useStrings } from '../../../i18n';
import {
  AppText,
  Card,
  MintBottomNav,
  MintHeader,
  MintRow,
  Screen,
} from '../../../ui';
import { useToolsSnapshot } from '../hooks/useToolsData';

export interface ReportsScreenProps {
  onOpenReport: (ym?: string) => void;
  onMonthEnd: () => void;
  onBack: () => void;
  onNotifications?: () => void;
  onMore?: () => void;
  onNavHome?: () => void;
  onNavPlan?: () => void;
  onNavAsk?: () => void;
  onNavGoals?: () => void;
}

/** #44 Tools & Plus · Reports & exports (01 · Mint). */
export function ReportsScreen({
  onOpenReport,
  onMonthEnd,
  onBack,
  onNotifications,
  onMore,
  onNavHome,
  onNavPlan,
  onNavAsk,
  onNavGoals,
}: ReportsScreenProps): React.JSX.Element {
  const s = useStrings();
  const t = s.mint.reports;
  const tools = useToolsSnapshot();

  return (
    <Screen
      testID="mint-reports"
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
      <Card style={styles.card}>
        <MintRow
          testID="report-open-detail"
          label={t.detailTitle}
          detail={tools.history[0]?.effectiveFrom ?? t.allocation}
          icon="chart"
          onPress={() => onOpenReport(tools.history[0]?.effectiveFrom)}
        />
        <MintRow
          testID="report-export-csv"
          label={t.csvTitle}
          icon="down"
          onPress={() => tools.exportFile(s.localData.export, 'csv')}
        />
        <MintRow
          testID="report-export-excel"
          label={t.excelTitle}
          icon="down"
          onPress={() => tools.exportFile(s.localData.excel, 'excel')}
        />
        <MintRow
          testID="report-month-end"
          label={t.pdfTitle}
          detail={t.openPdf}
          icon="list"
          onPress={onMonthEnd}
          divider={false}
        />
      </Card>

      {tools.exportStatus === 'failed' ? (
        <AppText
          testID="report-export-failed"
          variant="bodyMedium"
          color="error"
        >
          {s.common.somethingWrong}
        </AppText>
      ) : tools.exportStatus === 'incomplete' ? (
        <AppText
          testID="report-export-incomplete"
          variant="bodyMedium"
          color="error"
        >
          {s.localData.exportIncomplete}
        </AppText>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { padding: 0, overflow: 'hidden' },
});
