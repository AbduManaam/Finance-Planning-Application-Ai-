import React from 'react';
import { StyleSheet, View, type ViewProps } from 'react-native';
import { radius, spacing, useColors } from '../theme';

/** A white rounded card on the cream background. */
export function Card({ style, ...rest }: ViewProps): React.JSX.Element {
  const colors = useColors();
  return (
    <View
      {...rest}
      style={[
        styles.card,
        { backgroundColor: colors.surface, borderColor: colors.surfaceVariant },
        style,
      ]}
    />
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: radius.lg,
    borderWidth: 1,
    padding: spacing.lg,
  },
});
