// GENERATED from design/tokens.json by design/generate.mjs. Do not edit.

export const lightColors = {
  primary: '#1E6A4E',
  onPrimary: '#FFFFFF',
  primaryContainer: '#E1F1E5',
  onPrimaryContainer: '#0A2B1F',
  secondary: '#55624F',
  onSecondary: '#FFFFFF',
  background: '#F5F1EB',
  onBackground: '#1C1B17',
  surface: '#FFFFFF',
  onSurface: '#1C1B17',
  surfaceVariant: '#ECE6DA',
  onSurfaceVariant: '#4A473F',
  outline: '#7A766C',
  error: '#B3261E',
  onError: '#FFFFFF',
  success: '#1E6B3A',
  onSuccess: '#FFFFFF',
  warning: '#8A5300',
  onWarning: '#FFFFFF',
  bucketSpend: '#2E7D4F',
  bucketInvest: '#5B5BD6',
  bucketSave: '#A86F0C',
};

export type ColorName = keyof typeof lightColors;

export const darkColors: Record<ColorName, string> = {
  primary: '#9FD5BA',
  onPrimary: '#06301F',
  primaryContainer: '#164532',
  onPrimaryContainer: '#CDEBDC',
  secondary: '#BCCBB3',
  onSecondary: '#273422',
  background: '#141412',
  onBackground: '#E7E2D9',
  surface: '#1C1B18',
  onSurface: '#E7E2D9',
  surfaceVariant: '#4A473F',
  onSurfaceVariant: '#D0CABE',
  outline: '#969185',
  error: '#F2B8B5',
  onError: '#601410',
  success: '#8FD6A4',
  onSuccess: '#0B3A1C',
  warning: '#F5C07A',
  onWarning: '#3F2600',
  bucketSpend: '#7FCB9C',
  bucketInvest: '#A9A9F5',
  bucketSave: '#F0C068',
};

export const typography = {
  displaySmall: { fontSize: 36, lineHeight: 44, fontWeight: '600' },
  headlineMedium: { fontSize: 28, lineHeight: 36, fontWeight: '600' },
  titleLarge: { fontSize: 22, lineHeight: 28, fontWeight: '600' },
  titleMedium: { fontSize: 16, lineHeight: 24, fontWeight: '600' },
  bodyLarge: { fontSize: 16, lineHeight: 24, fontWeight: '400' },
  bodyMedium: { fontSize: 14, lineHeight: 20, fontWeight: '400' },
  labelLarge: { fontSize: 14, lineHeight: 20, fontWeight: '500' },
  labelMedium: { fontSize: 12, lineHeight: 16, fontWeight: '500' },
} as const;

export type TypeName = keyof typeof typography;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

export const radius = {
  sm: 8,
  md: 12,
  lg: 16,
  pill: 999,
} as const;

export const sizes = {
  minTouchTarget: 48,
} as const;
