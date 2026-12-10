import React from 'react';
import { StyleSheet, View } from 'react-native';
import { radius, useColors } from '../theme';

/** Placeholder app mark (a pie with one slice) until the real logo lands. */
export function AppMark({ size = 56 }: { size?: number }): React.JSX.Element {
  const colors = useColors();
  const inner = size * 0.56;
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        styles.box,
        {
          width: size,
          height: size,
          backgroundColor: colors.primary,
          borderRadius: radius.lg,
        },
      ]}
    >
      <View
        style={[
          styles.slice,
          {
            width: inner,
            height: inner,
            borderRadius: inner / 2,
            backgroundColor: colors.bucketSave,
          },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { alignItems: 'center', justifyContent: 'center' },
  slice: { borderTopRightRadius: 0 },
});
