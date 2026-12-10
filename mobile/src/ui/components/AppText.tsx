import React from 'react';
import { Text, type TextProps } from 'react-native';
import { typography, useColors, type ColorName, type TypeName } from '../theme';

export interface AppTextProps extends TextProps {
  variant?: TypeName;
  color?: ColorName;
}

/** Text in one of the token type styles and colours. */
export function AppText({
  variant = 'bodyLarge',
  color = 'onBackground',
  style,
  ...rest
}: AppTextProps): React.JSX.Element {
  const colors = useColors();
  return (
    <Text
      {...rest}
      style={[typography[variant], { color: colors[color] }, style]}
    />
  );
}
