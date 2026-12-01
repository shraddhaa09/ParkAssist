import React, { createContext, useContext, useSyncExternalStore } from 'react';
import { getLanguage, setLanguage, subscribeLanguage, tr, type Language } from '../i18n';

interface LanguageContextType {
  language: Language;
  setLanguage: (lang: Language) => void;
  /** Translates a legacy key or English text into the current language. */
  t: typeof tr;
}

const LanguageContext = createContext<LanguageContextType | undefined>(undefined);

/** Tracks the project-wide language; components re-render when it changes. */
export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const language = useSyncExternalStore(subscribeLanguage, getLanguage, getLanguage);
  return <LanguageContext.Provider value={{ language, setLanguage, t: tr }}>{children}</LanguageContext.Provider>;
};

export const useLanguage = (): LanguageContextType => {
  const context = useContext(LanguageContext);
  if (!context) {
    throw new Error(tr('useLanguage must be used within a LanguageProvider'));
  }
  return context;
};
