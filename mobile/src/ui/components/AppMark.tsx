import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useColors } from '../theme';

/** Mint monogram. The adjacent app name supplies the accessible label. */
export function AppMark({ size = 56 }: { size?: number }): React.JSX.Element {
  const colors = useColors();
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
          borderRadius: size * 0.3,
        },
      ]}
    >
      <Text
        allowFontScaling={false}
        style={[
          styles.letter,
          { fontSize: size * 0.7, color: colors.onPrimary },
        ]}
      >
        P
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { alignItems: 'center', justifyContent: 'center' },
  letter: { fontFamily: 'Inter', fontWeight: '700', includeFontPadding: false },
});
