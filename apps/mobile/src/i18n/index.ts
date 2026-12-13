import { useCallback } from 'react';
import i18next, { type i18n as I18nInstance } from 'i18next';
import { initReactI18next, useTranslation } from 'react-i18next';
import en from './en.json';

export const DEFAULT_LOCALE = 'en' as const;
export const DEFAULT_NAMESPACE = 'translation' as const;

export const resources = {
  en: {
    translation: en,
  },
} as const;

export type SupportedLocale = keyof typeof resources;
export type TranslationSchema = typeof en;

type JoinKey<Prefix extends string, Key extends string> = `${Prefix}.${Key}`;

type NestedKeyOf<T extends Record<string, unknown>> = {
  [K in keyof T & string]: T[K] extends Record<string, unknown>
    ? JoinKey<K, NestedKeyOf<T[K]>>
    : K;
}[keyof T & string];

/**
 * Compile-time union of all valid dot-separated translation keys in `en.json`.
 */
export type TranslationKey = NestedKeyOf<TranslationSchema>;

export type TranslationParams = Record<string, string | number>;

let initialized = false;

export function initI18n(): I18nInstance {
  if (!initialized && !i18next.isInitialized) {
    initialized = true;
    void i18next.use(initReactI18next).init({
      lng: DEFAULT_LOCALE,
      fallbackLng: DEFAULT_LOCALE,
      defaultNS: DEFAULT_NAMESPACE,
      resources,
      interpolation: {
        escapeValue: false,
      },
      returnNull: false,
    });
  }
  return i18next;
}

initI18n();

/**
 * Strictly typed translation helper for non-hook usage.
 */
export function t(key: TranslationKey, params?: TranslationParams): string {
  const instance = initI18n();
  return params
    ? instance.t(key, params)
    : instance.t(key);
}

/**
 * Strictly typed translation hook for React Native components.
 */
export function useAppTranslation() {
  const { t: rawT, i18n } = useTranslation(DEFAULT_NAMESPACE);

  const translate = useCallback(
    (key: TranslationKey, params?: TranslationParams): string =>
      params ? rawT(key, params) : rawT(key),
    [rawT],
  );

  return {
    t: translate,
    locale: i18n.language as SupportedLocale,
  };
}

export { i18next };
