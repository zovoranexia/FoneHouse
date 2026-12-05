import { LOCALES, type Locale } from './locales';

/**
 * Shape stored in the JSONB columns of every translatable entity
 * (Product.name, Category.description, HeroSlide.headline, ...).
 *
 * `en` is mandatory so there is always a fallback; other locales are optional.
 */
export type LocalizedText = { en: string } & { [K in Exclude<Locale, 'en'>]?: string };

export function isLocalizedText(value: unknown): value is LocalizedText {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  if (typeof record.en !== 'string') return false;
  return LOCALES.every((l) => record[l] === undefined || typeof record[l] === 'string');
}

/**
 * Pick the text for `locale`, falling back to English when the translation is
 * missing or blank. Returns '' for null/undefined/malformed input so callers
 * never have to null-check in templates.
 */
export function resolveLocalized(value: unknown, locale: Locale): string {
  if (!isLocalizedText(value)) return '';
  const wanted = value[locale as keyof LocalizedText];
  if (typeof wanted === 'string' && wanted.trim() !== '') return wanted;
  return value.en;
}

/** Locales that still lack a (non-blank) translation — drives the admin "missing translation" badge. */
export function missingLocales(value: unknown): Locale[] {
  const record = (typeof value === 'object' && value !== null ? value : {}) as Record<string, unknown>;
  return LOCALES.filter((l) => typeof record[l] !== 'string' || (record[l] as string).trim() === '');
}
