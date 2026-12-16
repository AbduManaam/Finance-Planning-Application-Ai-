import {
  lightColors,
  radius as sharedRadius,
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
export { sizes, spacing, typography } from './tokens';
export const radius = { ...sharedRadius, lg: 20 } as const;

export type Colors = Record<ColorName, string>;

// Mint is specific to the mobile app. Keep shared platform tokens generated.
// Darken the prototype's muted text for contrast on tinted surfaces.
const mint: Colors = {
  ...lightColors,
  primary: '#176E53',
  primaryContainer: '#E2F1E8',
  onPrimaryContainer: '#183A31',
  background: '#F4F8F5',
  onBackground: '#183A31',
  onSurface: '#183A31',
  surfaceVariant: '#DBE7DF',
  onSurfaceVariant: '#496258',
  outline: '#587167',
  secondary: '#496258',
  warning: '#9B5318',
  error: '#A23A38',
  bucketSpend: '#176E53',
  bucketSave: '#D3A65C',
  bucketInvest: '#7E99BF',
};

export function useColors(): Colors {
  return mint;
}

export const theme = { radius, sizes, spacing, typography };
