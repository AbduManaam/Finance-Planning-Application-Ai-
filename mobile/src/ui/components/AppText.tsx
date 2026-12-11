import React from 'react';
import { Text, type TextProps } from 'react-native';
import {
  fontStyle,
  typography,
  useColors,
  useFont,
  type ColorName,
  type FontChoice,
  type TypeName,
} from '../theme';

export interface AppTextProps extends TextProps {
  variant?: TypeName;
  color?: ColorName;
  /** Draws this text in another font than the app's, e.g. a font preview. */
  font?: FontChoice;
}

/** Text in one of the token type styles and colours, in the user's font. */
export function AppText({
  variant = 'bodyLarge',
  color = 'onBackground',
  font,
  style,
  ...rest
}: AppTextProps): React.JSX.Element {
  const colors = useColors();
  const appFont = useFont();
  return (
    <Text
      {...rest}
      style={[
        typography[variant],
        fontStyle(font ?? appFont),
        { color: colors[color] },
        style,
      ]}
    />
  );
}
