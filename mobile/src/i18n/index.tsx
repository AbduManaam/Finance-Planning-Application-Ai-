import React, { createContext, useContext, useMemo } from 'react';
import { en, type Strings } from './en';
import { ml } from './ml';

export type { Strings } from './en';
export { en } from './en';
export { ml } from './ml';

export type Language = 'en' | 'ml';

const tables: Record<Language, Strings> = { en, ml };

const LanguageContext = createContext<Language>('en');

/** Makes `language` the strings table for everything below it. */
export function I18nProvider({
  language,
  children,
}: {
  language: Language;
  children: React.ReactNode;
}): React.JSX.Element {
  return (
    <LanguageContext.Provider value={language}>
      {children}
    </LanguageContext.Provider>
  );
}

/** The strings for the current language. */
export function useStrings(): Strings {
  const language = useContext(LanguageContext);
  return useMemo(() => tables[language], [language]);
}

/** The current language code. */
export function useLanguage(): Language {
  return useContext(LanguageContext);
}
