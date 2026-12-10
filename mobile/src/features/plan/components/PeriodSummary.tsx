import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useStrings } from '../../../i18n';
import { AppText, Card, Segmented, formatRupees, spacing } from '../../../ui';
import type { RuleSummary } from '../hooks/usePlan';

type Span = 'day' | 'week' | 'month';

/** "You can spend" and "You'll set aside", per day, week or month (FR-20). */
export function PeriodSummary({
  summary,
  initial = 'month',
}: {
  summary: RuleSummary;
  initial?: Span;
}): React.JSX.Element {
  const s = useStrings();
  const [span, setSpan] = useState<Span>(initial);
  const per = {
    day: s.plan.perDay,
    week: s.plan.perWeek,
    month: s.plan.perMonth,
  }[span];
  return (
    <Card style={styles.card}>
      <Segmented
        testID="span"
        value={span}
        onChange={setSpan}
        options={[
          { value: 'day', label: s.plan.day },
          { value: 'week', label: s.plan.week },
          { value: 'month', label: s.plan.month },
        ]}
      />
      <View style={styles.row}>
        <View style={styles.col}>
          <AppText variant="labelMedium" color="onSurfaceVariant">
            {s.plan.youCanSpend}
          </AppText>
          <AppText testID="spend-amount" variant="headlineMedium">
            {formatRupees(summary.spend[span])}
          </AppText>
          <AppText variant="labelMedium" color="onSurfaceVariant">
            {per}
          </AppText>
        </View>
        <View style={styles.col}>
          <AppText variant="labelMedium" color="onSurfaceVariant">
            {s.plan.youSetAside}
          </AppText>
          <AppText
            testID="aside-amount"
            variant="headlineMedium"
            color="warning"
          >
            {formatRupees(summary.setAside[span])}
          </AppText>
          <AppText variant="labelMedium" color="onSurfaceVariant">
            {per}
          </AppText>
        </View>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.lg },
  row: { flexDirection: 'row', gap: spacing.lg },
  col: { flex: 1, gap: 2 },
});
