import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useStrings } from '../../../i18n';
import { AppText, Card, formatRupees, spacing } from '../../../ui';
import type { GoalDate } from '../hooks/usePlan';
import { monthLabel } from './text';

export interface GoalLine {
  name: string;
  targetPaise: number;
}

/** Where savings go, in priority order, and when each goal is ready (FR-20). */
export function GoalDates({
  goals,
  dates,
  perMonth,
}: {
  goals: GoalLine[];
  dates: GoalDate[];
  perMonth: number;
}): React.JSX.Element | null {
  const s = useStrings();
  if (goals.length === 0) {
    return null;
  }
  return (
    <View style={styles.wrap}>
      <AppText variant="titleMedium">{s.plan.whereSavingsGo}</AppText>
      <AppText variant="bodyMedium" color="onSurfaceVariant">
        {s.plan.savingsOrder(formatRupees(perMonth))}
      </AppText>
      <Card style={styles.card}>
        {goals.map((g, i) => {
          const d = dates[i];
          const when = !d
            ? ''
            : d.alreadyReached
            ? s.plan.alreadyThere
            : d.reachable
            ? monthLabel(s, d.readyBy)
            : s.plan.notWithinYears;
          return (
            <View key={`${g.name}-${i}`} style={styles.row}>
              <AppText variant="labelLarge" color="onSurfaceVariant">
                {i + 1}
              </AppText>
              <View style={styles.text}>
                <AppText variant="titleMedium">{g.name}</AppText>
                <AppText variant="bodyMedium" color="onSurfaceVariant">
                  {formatRupees(g.targetPaise)}
                </AppText>
              </View>
              <View style={styles.right}>
                <AppText variant="labelMedium" color="onSurfaceVariant">
                  {s.plan.readyBy}
                </AppText>
                <AppText
                  testID={`ready-${i}`}
                  variant="titleMedium"
                  color="primary"
                >
                  {when}
                </AppText>
              </View>
            </View>
          );
        })}
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.xs },
  card: { gap: spacing.md, marginTop: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  text: { flex: 1 },
  right: { alignItems: 'flex-end' },
});
