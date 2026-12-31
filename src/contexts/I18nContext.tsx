import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';

export type Locale = 'zh' | 'en';

const STORAGE_KEY = 'openpack_lang';

interface I18nContextValue {
  locale: Locale;
  isEn: boolean;
  setLocale: (next: Locale) => void;
  toggleLocale: () => void;
  /** Lightweight inline helper: returns Chinese when locale==='zh', English when locale==='en'. */
  tr: (zh: string, en: string) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

function loadInitialLocale(): Locale {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'en' || saved === 'zh') return saved;
  } catch {
    // ignore storage errors
  }
  return 'zh';
}

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(loadInitialLocale);

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // ignore storage errors
    }
  }, []);

  const toggleLocale = useCallback(() => {
    setLocaleState((prev) => {
      const next: Locale = prev === 'zh' ? 'en' : 'zh';
      try {
        localStorage.setItem(STORAGE_KEY, next);
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  useEffect(() => {
    document.documentElement.lang = locale === 'en' ? 'en' : 'zh-CN';
    document.title =
      locale === 'en'
        ? 'OpenPack · 3D Battery Pack Design & Quote Studio'
        : '排芯 OpenPack · 电池包接单出图';
  }, [locale]);

  const tr = useCallback((zh: string, en: string) => (locale === 'en' ? en : zh), [locale]);

  return (
    <I18nContext.Provider
      value={{
        locale,
        isEn: locale === 'en',
        setLocale,
        toggleLocale,
        tr,
      }}
    >
      {children}
    </I18nContext.Provider>
  );
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    return {
      locale: 'zh',
      isEn: false,
      setLocale: () => {},
      toggleLocale: () => {},
      tr: (zh) => zh,
    };
  }
  return ctx;
}
