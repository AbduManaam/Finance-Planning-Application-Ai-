import React from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useStrings } from '../../i18n';
import { radius, sizes, spacing, useColors } from '../theme';
import { AppText } from './AppText';

export interface ScreenProps {
  title?: string;
  subtitle?: string;
  /** Shows "Step n of total" and a progress bar. */
  step?: { current: number; total: number };
  onBack?: () => void;
  /** Pinned under the scrolling content, e.g. the Next button. */
  footer?: React.ReactNode;
  children?: React.ReactNode;
  testID?: string;
}

/** Page frame: safe area, back arrow, step progress, title, scroll body, footer. */
export function Screen({
  title,
  subtitle,
  step,
  onBack,
  footer,
  children,
  testID,
}: ScreenProps): React.JSX.Element {
  const colors = useColors();
  const s = useStrings();
  return (
    <SafeAreaView
      testID={testID}
      style={[styles.fill, { backgroundColor: colors.background }]}
    >
      {onBack || step ? (
        <View style={styles.top}>
          {onBack ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={s.common.back}
              onPress={onBack}
              hitSlop={12}
              style={styles.back}
            >
              <AppText variant="titleLarge">‹</AppText>
            </Pressable>
          ) : (
            <View style={styles.back} />
          )}
          {step ? (
            <AppText variant="labelMedium" color="onSurfaceVariant">
              {s.common.stepOf(step.current, step.total)}
            </AppText>
          ) : null}
        </View>
      ) : null}
      {step ? (
        <View
          accessibilityRole="progressbar"
          accessibilityValue={{ min: 0, max: step.total, now: step.current }}
          style={[styles.track, { backgroundColor: colors.surfaceVariant }]}
        >
          <View
            style={[
              styles.bar,
              {
                backgroundColor: colors.primary,
                flex: step.current,
              },
            ]}
          />
          <View style={{ flex: step.total - step.current }} />
        </View>
      ) : null}
      <ScrollView
        style={styles.fill}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.body}
      >
        {title ? (
          <AppText variant="headlineMedium" accessibilityRole="header">
            {title}
          </AppText>
        ) : null}
        {subtitle ? (
          <AppText variant="bodyMedium" color="onSurfaceVariant">
            {subtitle}
          </AppText>
        ) : null}
        <View style={styles.content}>{children}</View>
      </ScrollView>
      {footer ? <View style={styles.footer}>{footer}</View> : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    minHeight: sizes.minTouchTarget,
  },
  back: { width: sizes.minTouchTarget, justifyContent: 'center' },
  track: {
    flexDirection: 'row',
    height: 3,
    marginHorizontal: spacing.xl,
    borderRadius: radius.pill,
    overflow: 'hidden',
  },
  bar: { borderRadius: radius.pill },
  body: { padding: spacing.xl, gap: spacing.sm },
  content: { marginTop: spacing.lg, gap: spacing.md },
  footer: {
    paddingHorizontal: spacing.xl,
    paddingBottom: spacing.lg,
    gap: spacing.sm,
  },
});
