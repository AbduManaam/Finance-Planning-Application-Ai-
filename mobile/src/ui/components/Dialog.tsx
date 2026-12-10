import React from 'react';
import { Modal, StyleSheet, View } from 'react-native';
import { radius, spacing, useColors } from '../theme';
import { AppText } from './AppText';
import { Button } from './Button';

export interface DialogProps {
  visible: boolean;
  title: string;
  body: string;
  confirmLabel: string;
  cancelLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
  busy?: boolean;
}

/** A centred confirm dialog: nothing changes until the user taps Confirm. */
export function Dialog({
  visible,
  title,
  body,
  confirmLabel,
  cancelLabel,
  onConfirm,
  onCancel,
  busy = false,
}: DialogProps): React.JSX.Element {
  const colors = useColors();
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onCancel}
    >
      <View style={styles.scrim}>
        <View
          style={[styles.box, { backgroundColor: colors.surface }]}
          accessibilityRole="alert"
        >
          <AppText variant="titleLarge">{title}</AppText>
          <AppText variant="bodyMedium" color="onSurfaceVariant">
            {body}
          </AppText>
          <View style={styles.row}>
            <Button
              testID="dialog-cancel"
              variant="secondary"
              label={cancelLabel}
              onPress={onCancel}
              style={styles.grow}
            />
            <Button
              testID="dialog-confirm"
              label={confirmLabel}
              busy={busy}
              onPress={onConfirm}
              style={styles.grow}
            />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.35)',
    justifyContent: 'center',
    padding: spacing.xl,
  },
  box: { borderRadius: radius.lg + 4, padding: spacing.xl, gap: spacing.md },
  row: { flexDirection: 'row', gap: spacing.md, marginTop: spacing.sm },
  grow: { flex: 1, paddingHorizontal: spacing.md },
});
