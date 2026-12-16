import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useStrings } from '../../../i18n';
import {
  AppText,
  BucketDot,
  Card,
  formatRupees,
  spacing,
  useColors,
} from '../../../ui';
import type { Allocation, Rule } from '../hooks/usePlan';
import { percentOf } from '../hooks/usePlan';
import { bucketName } from './text';

/** Each bucket of the split with its share and monthly amount. */
export function BucketList({
  buckets,
  rule,
}: {
  buckets: Allocation[];
  rule?: Rule;
}): React.JSX.Element {
  const s = useStrings();
  const colors = useColors();
  return (
    <Card style={styles.card}>
      {buckets.map((b, i) => {
        const bp = rule?.buckets?.[i]?.bp;
        return (
          <View
            key={`${b.name}-${i}`}
            style={[
              styles.row,
              i > 0 && styles.separator,
              { borderTopColor: colors.surfaceVariant },
            ]}
          >
            <BucketDot kind={b.kind} />
            <View style={styles.text}>
              <AppText variant="titleMedium">{bucketName(s, b.name)}</AppText>
              {bp === undefined ? null : (
                <AppText variant="labelMedium" color="onSurfaceVariant">
                  {percentOf(bp)}%
                </AppText>
              )}
            </View>
            <AppText
              variant="titleMedium"
              style={styles.amount}
              adjustsFontSizeToFit
              numberOfLines={1}
            >
              {formatRupees(b.amount)}
            </AppText>
          </View>
        );
      })}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { paddingVertical: spacing.sm },
  separator: { borderTopWidth: 1 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.sm,
  },
  amount: { maxWidth: '55%', fontWeight: '700' },
  text: { flex: 1 },
});
