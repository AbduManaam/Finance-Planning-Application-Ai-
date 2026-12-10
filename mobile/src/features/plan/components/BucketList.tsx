import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useStrings } from '../../../i18n';
import { AppText, BucketDot, Card, formatRupees, spacing } from '../../../ui';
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
  return (
    <Card style={styles.card}>
      {buckets.map((b, i) => {
        const bp = rule?.buckets?.[i]?.bp;
        return (
          <View key={`${b.name}-${i}`} style={styles.row}>
            <BucketDot kind={b.kind} />
            <View style={styles.text}>
              <AppText variant="titleMedium">
                {bucketName(s, b.name)}
                {bp === undefined ? '' : `  ${percentOf(bp)}%`}
              </AppText>
            </View>
            <AppText variant="titleMedium">{formatRupees(b.amount)}</AppText>
          </View>
        );
      })}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  text: { flex: 1 },
});
