import React from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { radius, spacing, useColors } from '../theme';
import { AppText } from './AppText';

export interface ChipProps {
  label: string;
  selected: boolean;
  onPress: () => void;
  testID?: string;
}

/** A small pill toggle, used for types, frequencies and presets. */
export function Chip({
  label,
  selected,
  onPress,
  testID,
}: ChipProps): React.JSX.Element {
  const colors = useColors();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      hitSlop={6}
      style={[
        styles.chip,
        {
          backgroundColor: selected ? colors.onBackground : colors.surface,
          borderColor: selected ? colors.onBackground : colors.surfaceVariant,
        },
      ]}
    >
      <AppText
        variant="labelLarge"
        color={selected ? 'background' : 'onSurface'}
      >
        {label}
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    borderRadius: radius.pill,
    borderWidth: 1,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
});
