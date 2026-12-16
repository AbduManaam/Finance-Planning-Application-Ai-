import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { radius, sizes, spacing, useColors, type ColorName } from '../theme';
import { AppText } from './AppText';

export type ButtonVariant = 'primary' | 'secondary' | 'text';

export interface ButtonProps {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  disabled?: boolean;
  busy?: boolean;
  /** Shown before the label, e.g. a brand mark. */
  leading?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  /** What a screen reader says when the label alone is not enough (an icon). */
  accessibilityLabel?: string;
}

/** Full-width Mint action with a quieter secondary variant. */
export function Button({
  label,
  onPress,
  variant = 'primary',
  disabled = false,
  busy = false,
  leading,
  style,
  testID,
  accessibilityLabel,
}: ButtonProps): React.JSX.Element {
  const colors = useColors();
  const inactive = disabled || busy;
  const look: Record<
    ButtonVariant,
    { bg: string; fg: ColorName; border?: string }
  > = {
    primary: { bg: colors.primary, fg: 'onPrimary' },
    secondary: {
      bg: colors.primaryContainer,
      fg: 'primary',
      border: colors.surfaceVariant,
    },
    text: { bg: 'transparent', fg: 'onSurfaceVariant' },
  };
  const { bg, fg, border } = look[variant];
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: inactive, busy }}
      disabled={inactive}
      onPress={onPress}
      style={({ pressed }) => [
        styles.base,
        {
          backgroundColor: bg,
          borderColor: border ?? 'transparent',
          opacity: inactive ? 0.4 : pressed ? 0.85 : 1,
        },
        style,
      ]}
    >
      {busy ? (
        <ActivityIndicator color={colors[fg]} />
      ) : (
        <View style={styles.row}>
          {leading}
          <AppText variant="labelLarge" color={fg} style={styles.label}>
            {label}
          </AppText>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: sizes.minTouchTarget + 4,
    borderRadius: radius.lg,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  label: {
    textAlign: 'center',
    fontWeight: '600',
    flexShrink: 1,
    paddingVertical: spacing.sm,
  },
});
