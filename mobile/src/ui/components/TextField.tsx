import React from 'react';
import { StyleSheet, TextInput, View, type TextInputProps } from 'react-native';
import {
  fontStyle,
  radius,
  sizes,
  spacing,
  typography,
  useColors,
  useFont,
} from '../theme';
import { AppText } from './AppText';
import { MintIcon, type MintIconName } from './MintKit';

export interface TextFieldProps extends Omit<TextInputProps, 'style'> {
  label?: string;
  /** Shown inside the field before the text, e.g. "₹" or "+91". */
  prefix?: string;
  /** Optional Mint icon rendered inside the left side of the field. */
  leftIcon?: MintIconName;
  error?: string | null;
}

/** A labelled input with an optional prefix, icon and error line. */
export function TextField({
  label,
  prefix,
  leftIcon,
  error,
  ...input
}: TextFieldProps): React.JSX.Element {
  const colors = useColors();
  const font = useFont();
  return (
    <View style={styles.wrap}>
      {label ? (
        <AppText variant="labelMedium" color="onSurfaceVariant">
          {label}
        </AppText>
      ) : null}
      <View
        style={[
          styles.field,
          {
            backgroundColor: colors.surface,
            borderColor: error ? colors.error : colors.surfaceVariant,
          },
        ]}
      >
        {leftIcon ? (
          <MintIcon name={leftIcon} color={colors.outline} size={18} />
        ) : null}
        {prefix ? (
          <AppText variant="bodyLarge" color="onSurfaceVariant">
            {prefix}
          </AppText>
        ) : null}
        <TextInput
          accessibilityLabel={label ?? input.placeholder}
          placeholderTextColor={colors.outline}
          {...input}
          style={[
            styles.input,
            typography.bodyLarge,
            fontStyle(font),
            { color: colors.onSurface },
          ]}
        />
      </View>
      {error ? (
        <AppText
          variant="labelMedium"
          color="error"
          accessibilityLiveRegion="polite"
        >
          {error}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.xs },
  field: {
    minHeight: sizes.minTouchTarget + 4,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radius.md,
    borderWidth: 1.5,
    paddingHorizontal: spacing.lg,
    gap: spacing.sm,
  },
  input: { flex: 1, paddingVertical: spacing.sm },
});
