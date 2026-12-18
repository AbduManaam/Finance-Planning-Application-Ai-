import React, { useContext } from 'react';
import { useColorScheme } from 'react-native';
import {
  darkColors,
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

const darkMint: Colors = {
  ...darkColors,
  primary: '#6FD0A5',
  onPrimary: '#05291B',
  primaryContainer: '#173E30',
  onPrimaryContainer: '#D4EDE0',
  background: '#0F1512',
  onBackground: '#E6EFEA',
  surface: '#171F1B',
  onSurface: '#E6EFEA',
  surfaceVariant: '#24312B',
  onSurfaceVariant: '#B4C9BE',
  outline: '#839C90',
  secondary: '#B4C9BE',
  warning: '#F4B860',
  onWarning: '#3B2300',
  error: '#F29B96',
  onError: '#541210',
  success: '#7FD89E',
  onSuccess: '#0B381B',
  bucketSpend: '#53C696',
  bucketSave: '#E7BC72',
  bucketInvest: '#94B0DB',
};

export type ThemeMode = 'system' | 'light' | 'dark';

export function asThemeMode(raw?: string | null): ThemeMode {
  if (raw === 'light' || raw === 'dark' || raw === 'system') {
    return raw;
  }
  return 'system';
}

const ThemeContext = React.createContext<ThemeMode>('system');

export function ThemeProvider({
  mode,
  children,
}: {
  mode: ThemeMode;
  children: React.ReactNode;
}): React.JSX.Element {
  return React.createElement(ThemeContext.Provider, { value: mode }, children);
}

export function useThemeMode(): ThemeMode {
  return useContext(ThemeContext);
}

export function useIsDark(): boolean {
  const mode = useContext(ThemeContext);
  const system = useColorScheme();
  if (mode === 'dark') return true;
  if (mode === 'light') return false;
  return system === 'dark';
}

export function useColors(): Colors {
  return useIsDark() ? darkMint : mint;
}

export const theme = { radius, sizes, spacing, typography };
