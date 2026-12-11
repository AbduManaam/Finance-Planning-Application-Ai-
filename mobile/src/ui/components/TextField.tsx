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

export interface TextFieldProps extends Omit<TextInputProps, 'style'> {
  label: string;
  /** Shown inside the field before the text, e.g. "₹" or "+91". */
  prefix?: string;
  error?: string | null;
}

/** A labelled input with an optional prefix and an error line. */
export function TextField({
  label,
  prefix,
  error,
  ...input
}: TextFieldProps): React.JSX.Element {
  const colors = useColors();
  const font = useFont();
  return (
    <View style={styles.wrap}>
      <AppText variant="labelMedium" color="onSurfaceVariant">
        {label}
      </AppText>
      <View
        style={[
          styles.field,
          {
            backgroundColor: colors.surface,
            borderColor: error ? colors.error : colors.surfaceVariant,
          },
        ]}
      >
        {prefix ? (
          <AppText variant="bodyLarge" color="onSurfaceVariant">
            {prefix}
          </AppText>
        ) : null}
        <TextInput
          accessibilityLabel={label}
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
