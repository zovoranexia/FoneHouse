import { defineRouting } from 'next-intl/routing';
import { DEFAULT_LOCALE, LOCALES } from '@fonehaus/shared';

/**
 * English lives at the root (/store), the others under a prefix (/pt/store, /tet/store, /id/store).
 * The visitor's choice is remembered in a cookie by the middleware.
 */
export const routing = defineRouting({
  locales: [...LOCALES],
  defaultLocale: DEFAULT_LOCALE,
  localePrefix: 'as-needed',
});
