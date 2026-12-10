import React from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { useStrings } from '../../i18n';
import { radius, spacing, useColors } from '../theme';
import { AppText } from './AppText';

export interface SheetProps {
  visible: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
}

/** A bottom sheet over a dimmed screen. Tapping outside closes it. */
export function Sheet({
  visible,
  title,
  subtitle,
  onClose,
  children,
  footer,
}: SheetProps): React.JSX.Element {
  const colors = useColors();
  const s = useStrings();
  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView behavior="padding" style={styles.fill}>
        <Pressable
          accessibilityLabel={s.common.close}
          style={[styles.fill, styles.scrim]}
          onPress={onClose}
        />
        <View style={[styles.sheet, { backgroundColor: colors.surface }]}>
          <View
            style={[styles.handle, { backgroundColor: colors.surfaceVariant }]}
          />
          <AppText variant="titleLarge" accessibilityRole="header">
            {title}
          </AppText>
          {subtitle ? (
            <AppText variant="bodyMedium" color="onSurfaceVariant">
              {subtitle}
            </AppText>
          ) : null}
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.body}
          >
            {children}
          </ScrollView>
          {footer}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  scrim: { backgroundColor: 'rgba(0,0,0,0.35)' },
  sheet: {
    borderTopLeftRadius: radius.lg + 8,
    borderTopRightRadius: radius.lg + 8,
    padding: spacing.xl,
    paddingTop: spacing.md,
    gap: spacing.sm,
    maxHeight: '88%',
  },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    marginBottom: spacing.sm,
  },
  body: { gap: spacing.lg, paddingVertical: spacing.lg },
});
