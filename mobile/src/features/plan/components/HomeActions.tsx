import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText, radius, spacing, useColors } from '../../../ui';

type Icon = 'home' | 'plan' | 'ask' | 'goals' | 'add' | 'activity';
type Action = { icon: Icon; label: string; id: string; onPress?: () => void };

// Draw small line icons with native views so these work offline without a font pack.
function ActionIcon({ name, color }: { name: Icon; color: string }) {
  const stroke = { borderColor: color };
  const fill = { backgroundColor: color };
  switch (name) {
    case 'add':
      return (
        <>
          <View style={[styles.line, fill]} />
          <View style={[styles.vertical, fill]} />
        </>
      );
    case 'activity':
      return (
        <>
          {[0, 1, 2].map(i => (
            <View key={i} style={styles.item}>
              <View style={[styles.dot, fill]} />
              <View style={[styles.dash, fill]} />
            </View>
          ))}
        </>
      );
    case 'ask':
      return (
        <View style={[styles.chat, stroke]}>
          <View style={[styles.tail, stroke]} />
          <View style={[styles.dash, fill]} />
        </View>
      );
    case 'home':
      return (
        <>
          <View style={[styles.roof, stroke]} />
          <View style={[styles.house, stroke]}>
            <View style={[styles.door, stroke]} />
          </View>
        </>
      );
    case 'goals':
      return (
        <View style={[styles.target, stroke]}>
          <View style={[styles.inner, stroke]} />
        </View>
      );
    case 'plan':
      return (
        <View style={[styles.page, stroke]}>
          <View style={[styles.dash, fill]} />
          <View style={[styles.dash, fill]} />
        </View>
      );
  }
}

export function HomeActions({
  items,
  footer = false,
}: {
  items: Action[];
  footer?: boolean;
}) {
  const c = useColors();
  return (
    <View
      style={[
        styles.row,
        footer && [styles.footer, { borderTopColor: c.surfaceVariant }],
      ]}
    >
      {items.map(({ icon, label, id, onPress }) => {
        if (!onPress) return null;
        const active = icon === 'home';
        const ink = active
          ? 'primary'
          : footer
          ? 'onSurfaceVariant'
          : 'onSurface';
        return (
          <Pressable
            key={id}
            testID={id}
            accessibilityRole="button"
            accessibilityLabel={label}
            onPress={onPress}
            style={({ pressed }) => [
              styles.tile,
              footer
                ? styles.tab
                : { borderColor: c.surfaceVariant, borderWidth: 1 },
              {
                backgroundColor:
                  pressed || active
                    ? c.primaryContainer
                    : footer
                    ? 'transparent'
                    : c.surface,
              },
            ]}
          >
            <View
              style={styles.icon}
              importantForAccessibility="no-hide-descendants"
            >
              <ActionIcon name={icon} color={c[ink]} />
            </View>
            <AppText
              variant="labelMedium"
              color={ink}
              style={styles.label}
              numberOfLines={2}
              adjustsFontSizeToFit
              minimumFontScale={0.8}
            >
              {label}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: spacing.sm },
  footer: { borderTopWidth: 1, paddingTop: 6, gap: spacing.xs },
  tile: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 66,
    paddingVertical: 9,
    paddingHorizontal: 3,
    gap: 5,
    borderRadius: radius.lg,
  },
  tab: { minHeight: 50, paddingVertical: 5, borderRadius: radius.md, gap: 2 },
  label: { fontSize: 11, fontWeight: '600', textAlign: 'center' },
  icon: {
    width: 22,
    height: 22,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  line: { height: 2, width: 16, borderRadius: 1 },
  vertical: { width: 2, height: 16, borderRadius: 1, position: 'absolute' },
  item: { flexDirection: 'row', gap: 3, alignItems: 'center' },
  dot: { width: 3, height: 3, borderRadius: 2 },
  dash: { width: 10, height: 2, borderRadius: 1 },
  chat: {
    width: 19,
    height: 14,
    borderWidth: 1.8,
    borderRadius: 4,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  tail: {
    position: 'absolute',
    bottom: -5,
    left: 2,
    width: 2,
    height: 5,
    borderLeftWidth: 2,
    transform: [{ rotate: '35deg' }],
  },
  roof: {
    position: 'absolute',
    top: 4,
    height: 14,
    width: 14,
    borderTopWidth: 2,
    borderLeftWidth: 2,
    transform: [{ rotate: '45deg' }],
  },
  house: {
    position: 'absolute',
    bottom: 2,
    width: 15,
    height: 10,
    borderWidth: 2,
    borderTopWidth: 0,
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  door: { height: 5, width: 5, borderWidth: 1.5, borderBottomWidth: 0 },
  target: {
    width: 19,
    height: 19,
    borderRadius: 10,
    borderWidth: 2,
    justifyContent: 'center',
    alignItems: 'center',
  },
  inner: { width: 9, height: 9, borderRadius: 5, borderWidth: 2 },
  page: {
    width: 17,
    height: 19,
    borderWidth: 2,
    borderRadius: 3,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
});
