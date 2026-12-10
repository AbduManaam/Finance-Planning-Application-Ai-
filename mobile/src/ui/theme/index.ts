import { useColorScheme } from 'react-native';
import {
  darkColors,
  lightColors,
  radius,
  sizes,
  spacing,
  typography,
  type ColorName,
} from './tokens';

export type { ColorName, TypeName } from './tokens';
export { radius, sizes, spacing, typography } from './tokens';

export type Colors = Record<ColorName, string>;

/** Light or dark colours, following the phone's setting. */
export function useColors(): Colors {
  return useColorScheme() === 'dark' ? darkColors : lightColors;
}

export const theme = { radius, sizes, spacing, typography };
