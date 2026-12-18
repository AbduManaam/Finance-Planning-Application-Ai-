import React, { useEffect, useMemo, useRef } from 'react';
import {
  Animated,
  KeyboardAvoidingView,
  Modal,
  PanResponder,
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

const DISMISS_DY = 72;
const DISMISS_VY = 0.55;

/** A bottom sheet over a dimmed screen. Pull header down or tap outside to close. */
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
  const translateY = useRef(new Animated.Value(0)).current;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (visible) {
      translateY.setValue(0);
    }
  }, [visible, translateY]);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponder: (_evt, g) =>
          g.dy > 6 && Math.abs(g.dy) > Math.abs(g.dx),
        onPanResponderMove: (_evt, g) => {
          translateY.setValue(Math.max(0, g.dy));
        },
        onPanResponderRelease: (_evt, g) => {
          if (g.dy > DISMISS_DY || g.vy > DISMISS_VY) {
            Animated.timing(translateY, {
              toValue: 360,
              duration: 160,
              useNativeDriver: true,
            }).start(() => {
              onCloseRef.current();
            });
          } else {
            Animated.spring(translateY, {
              toValue: 0,
              useNativeDriver: true,
              bounciness: 4,
            }).start();
          }
        },
        onPanResponderTerminate: () => {
          Animated.spring(translateY, {
            toValue: 0,
            useNativeDriver: true,
            bounciness: 4,
          }).start();
        },
      }),
    [translateY],
  );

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
        <Animated.View
          style={[
            styles.sheet,
            {
              backgroundColor: colors.surface,
              transform: [{ translateY }],
            },
          ]}
        >
          <View style={styles.dragHeader} {...panResponder.panHandlers}>
            <View
              style={[
                styles.handle,
                { backgroundColor: colors.surfaceVariant },
              ]}
            />
            <AppText variant="titleLarge" accessibilityRole="header">
              {title}
            </AppText>
            {subtitle ? (
              <AppText variant="bodyMedium" color="onSurfaceVariant">
                {subtitle}
              </AppText>
            ) : null}
          </View>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.body}
          >
            {children}
          </ScrollView>
          {footer}
        </Animated.View>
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
  dragHeader: { gap: spacing.xs, paddingBottom: spacing.xs },
  handle: {
    alignSelf: 'center',
    width: 44,
    height: 4,
    borderRadius: 2,
    marginBottom: spacing.sm,
  },
  body: { gap: spacing.lg, paddingVertical: spacing.lg },
});
