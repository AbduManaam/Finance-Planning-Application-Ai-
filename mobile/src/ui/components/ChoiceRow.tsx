import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { radius, sizes, spacing, useColors, type FontChoice } from '../theme';
import { AppText } from './AppText';

export interface ChoiceRowProps {
  label: string;
  detail?: string;
  /** Small tag on the right, e.g. "Suggested". */
  badge?: string;
  selected: boolean;
  onPress: () => void;
  testID?: string;
  /** Draws the label in this font, for a font preview. */
  labelFont?: FontChoice;
}

/** One option in a single-choice list, shown as a card with a radio dot. */
export function ChoiceRow({
  label,
  detail,
  badge,
  selected,
  onPress,
  testID,
  labelFont,
}: ChoiceRowProps): React.JSX.Element {
  const colors = useColors();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[
        styles.row,
        {
          backgroundColor: selected ? colors.primaryContainer : colors.surface,
          borderColor: selected ? colors.primary : colors.surfaceVariant,
        },
      ]}
    >
      <View style={styles.text}>
        <AppText
          variant="titleMedium"
          color={selected ? 'onPrimaryContainer' : 'onSurface'}
          font={labelFont}
        >
          {label}
        </AppText>
        {detail ? (
          <AppText variant="bodyMedium" color="onSurfaceVariant">
            {detail}
          </AppText>
        ) : null}
      </View>
      {badge ? (
        <AppText variant="labelMedium" color="primary" style={styles.badge}>
          {badge}
        </AppText>
      ) : null}
      <View
        style={[
          styles.radio,
          { borderColor: selected ? colors.primary : colors.outline },
        ]}
      >
        {selected ? (
          <View style={[styles.dot, { backgroundColor: colors.primary }]} />
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: sizes.minTouchTarget + 8,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radius.md,
    borderWidth: 1.5,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    gap: spacing.md,
  },
  text: { flex: 1, gap: 2 },
  badge: { marginRight: spacing.xs },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: { width: 12, height: 12, borderRadius: 6 },
});
