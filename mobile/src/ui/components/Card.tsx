import React from 'react';
import { StyleSheet, View, type ViewProps } from 'react-native';
import { radius, spacing, useColors } from '../theme';

/** Rounded surface shared across the mobile screens. */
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
    boxShadow: '0 3px 12px #143B2910',
  },
});
