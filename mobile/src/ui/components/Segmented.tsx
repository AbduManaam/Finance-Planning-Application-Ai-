import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { radius, spacing, useColors } from '../theme';
import { AppText } from './AppText';

export interface SegmentedProps<T extends string> {
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  testID?: string;
}

/** A row of mutually exclusive tabs, e.g. Day · Week · Month. */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  testID,
}: SegmentedProps<T>): React.JSX.Element {
  const colors = useColors();
  return (
    <View
      testID={testID}
      accessibilityRole="tablist"
      style={[styles.track, { backgroundColor: colors.surfaceVariant }]}
    >
      {options.map(o => {
        const selected = o.value === value;
        return (
          <Pressable
            key={o.value}
            testID={testID ? `${testID}-${o.value}` : undefined}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            onPress={() => onChange(o.value)}
            style={[
              styles.tab,
              selected && { backgroundColor: colors.surface },
            ]}
          >
            <AppText
              variant="labelLarge"
              color={selected ? 'onSurface' : 'onSurfaceVariant'}
            >
              {o.label}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: { flexDirection: 'row', borderRadius: radius.md, padding: 3 },
  tab: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: spacing.sm,
    borderRadius: radius.md - 2,
  },
});
