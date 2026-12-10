import React from 'react';
import { View } from 'react-native';
import { useColors } from '../theme';

export type BucketKind = 'spend' | 'invest' | 'save';

/** The coloured dot for a bucket kind: Spend, Invest or Save. */
export function BucketDot({
  kind,
  size = 10,
}: {
  kind: BucketKind;
  size?: number;
}): React.JSX.Element {
  const colors = useColors();
  const color = {
    spend: colors.bucketSpend,
    invest: colors.bucketInvest,
    save: colors.bucketSave,
  }[kind];
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: color,
      }}
    />
  );
}
