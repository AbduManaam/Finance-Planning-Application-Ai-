import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useStrings } from '../../../i18n';
import { AppText, Card, sizes, spacing } from '../../../ui';

export interface GoalRowProps {
  title: string;
  detail: string;
  /** Already formatted, e.g. "₹40,000". */
  amount: string;
  onUp?: () => void;
  onDown?: () => void;
  onRemove: () => void;
  /** Tapping the goal opens it filled in, to change it. */
  onEdit?: () => void;
  testID?: string;
}

/** A goal in priority order, with move up / move down and remove (FR-16). */
export function GoalRow({
  title,
  detail,
  amount,
  onUp,
  onDown,
  onRemove,
  onEdit,
  testID,
}: GoalRowProps): React.JSX.Element {
  const s = useStrings();
  const icon = (
    label: string,
    glyph: string,
    onPress: (() => void) | undefined,
    id: string,
  ) => (
    <Pressable
      testID={testID ? `${testID}-${id}` : undefined}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !onPress }}
      disabled={!onPress}
      onPress={onPress}
      hitSlop={8}
      style={[styles.icon, !onPress && styles.off]}
    >
      <AppText variant="titleMedium" color="onSurfaceVariant">
        {glyph}
      </AppText>
    </Pressable>
  );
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
          {detail ? (
            <AppText variant="bodyMedium" color="onSurfaceVariant">
              {detail}
            </AppText>
          ) : null}
        </View>
        <AppText variant="titleMedium">{amount}</AppText>
      </Pressable>
      {icon(s.goal.moveUp(title), '↑', onUp, 'up')}
      {icon(s.goal.moveDown(title), '↓', onDown, 'down')}
      {icon(`${s.common.remove} ${title}`, '×', onRemove, 'remove')}
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  main: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  text: { flex: 1, gap: 2 },
  icon: {
    minWidth: sizes.minTouchTarget - 16,
    alignItems: 'center',
  },
  off: { opacity: 0.3 },
});
