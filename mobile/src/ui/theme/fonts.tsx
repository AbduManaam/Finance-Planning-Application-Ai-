import React, { createContext, useContext } from 'react';

/** The fonts a user can pick; "system" is the phone's own font. */
export type FontChoice = 'system' | 'inter' | 'jakarta' | 'serif';

export const FONT_CHOICES: readonly FontChoice[] = [
  'system',
  'inter',
  'jakarta',
  'serif',
];

/**
 * Family names registered in MainApplication.kt (res/font). A family keeps
 * fontWeight working: each weight has its own file. Malayalam letters are not
 * in these fonts, so Android draws them in the phone's Malayalam font.
 */
const FAMILIES: Record<FontChoice, string | undefined> = {
  system: undefined,
  inter: 'Inter',
  jakarta: 'PlusJakartaSans',
  serif: 'SourceSerif4',
};

/** The font for a stored value; anything unknown is the phone's own font. */
export function asFont(value: string | null | undefined): FontChoice {
  return FONT_CHOICES.find(f => f === value) ?? 'system';
}

/** The style that draws text in `font`; empty for the phone's own font. */
export function fontStyle(font: FontChoice): { fontFamily?: string } {
  const family = FAMILIES[font];
  return family ? { fontFamily: family } : {};
}

const FontContext = createContext<FontChoice>('system');

/** Makes `font` the text font for everything below it. */
export function FontProvider({
  font,
  children,
}: {
  font: FontChoice;
  children: React.ReactNode;
}): React.JSX.Element {
  return <FontContext.Provider value={font}>{children}</FontContext.Provider>;
}

/** The current text font. */
export function useFont(): FontChoice {
  return useContext(FontContext);
}
