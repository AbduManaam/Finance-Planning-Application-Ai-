import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useStrings } from '../../../i18n';
import { AppText, Card, spacing } from '../../../ui';

export interface ItemCardProps {
  title: string;
  detail: string;
  /** Already formatted, e.g. "₹45,000". */
  amount: string;
  /** Tapping the card opens it filled in, to change it. */
  onEdit?: () => void;
  onRemove?: () => void;
  testID?: string;
}

/** A saved income, fixed cost or goal in a list. */
export function ItemCard({
  title,
  detail,
  amount,
  onEdit,
  onRemove,
  testID,
}: ItemCardProps): React.JSX.Element {
  const s = useStrings();
  return (
    <Card style={styles.row}>
      <Pressable
        testID={testID ? `${testID}-edit` : undefined}
        accessibilityRole="button"
        accessibilityLabel={`${s.common.edit} ${title}, ${amount}`}
        disabled={!onEdit}
        onPress={onEdit}
        style={styles.main}
      >
        <View style={styles.text}>
          <AppText variant="titleMedium">{title}</AppText>
          <AppText variant="bodyMedium" color="onSurfaceVariant">
            {detail}
          </AppText>
        </View>
        <AppText variant="titleMedium">{amount}</AppText>
        {onEdit ? (
          <AppText variant="titleMedium" color="onSurfaceVariant">
            ✎
          </AppText>
        ) : null}
      </Pressable>
      {onRemove ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${s.common.remove} ${title}`}
          onPress={onRemove}
          hitSlop={12}
        >
          <AppText variant="titleMedium" color="onSurfaceVariant">
            ×
          </AppText>
        </Pressable>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  main: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  text: { flex: 1, gap: 2 },
});
