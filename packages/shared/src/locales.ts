/**
 * Supported storefront languages.
 * English is the default and the universal fallback for missing translations.
 */
export const LOCALES = ['en', 'tet', 'pt', 'id'] as const;
export type Locale = (typeof LOCALES)[number];

export const DEFAULT_LOCALE: Locale = 'en';

export interface LocaleMeta {
  /** Short code shown in the language switcher (EN | TET | PT | ID). */
  code: string;
  /** Name in English, for admin UI. */
  name: string;
  /** Name in the language itself. */
  nativeName: string;
  /** Flag emoji used next to the switcher label. */
  flag: string;
  /** Value for the <html lang> attribute (BCP 47). */
  htmlLang: string;
  /**
   * Locale handed to Intl.* formatters. Tetun has no CLDR data of its own,
   * so number/date formatting borrows pt-TL (Timor-Leste conventions).
   */
  intl: string;
}

export const LOCALE_META: Record<Locale, LocaleMeta> = {
  en: { code: 'EN', name: 'English', nativeName: 'English', flag: '🇬🇧', htmlLang: 'en', intl: 'en-US' },
  tet: { code: 'TET', name: 'Tetun', nativeName: 'Tetun', flag: '🇹🇱', htmlLang: 'tet', intl: 'pt-TL' },
  pt: { code: 'PT', name: 'Portuguese', nativeName: 'Português', flag: '🇵🇹', htmlLang: 'pt', intl: 'pt-PT' },
  id: { code: 'ID', name: 'Indonesian', nativeName: 'Bahasa Indonesia', flag: '🇮🇩', htmlLang: 'id', intl: 'id-ID' },
};

export function isLocale(value: unknown): value is Locale {
  return typeof value === 'string' && (LOCALES as readonly string[]).includes(value);
}

export const DEFAULT_TIMEZONE = 'Asia/Dili';
export const DEFAULT_CURRENCY = 'USD';
