import {
  lightColors,
  radius,
  sizes,
  spacing,
  typography,
  type ColorName,
} from './tokens';

export type { ColorName, TypeName } from './tokens';
export {
  FONT_CHOICES,
  FontProvider,
  asFont,
  fontStyle,
  useFont,
  type FontChoice,
} from './fonts';
export { radius, sizes, spacing, typography } from './tokens';

export type Colors = Record<ColorName, string>;

/**
 * The app's colours. Light only, as in the design walkthrough, even when the
 * phone is in dark mode; the dark set in tokens.ts waits for a design pass.
 */
export function useColors(): Colors {
  return lightColors;
}

export const theme = { radius, sizes, spacing, typography };
