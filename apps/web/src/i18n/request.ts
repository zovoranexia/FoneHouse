import { getRequestConfig } from 'next-intl/server';
import { hasLocale } from 'next-intl';
import { routing } from './routing';

export default getRequestConfig(async ({ requestLocale }) => {
  const requested = await requestLocale;
  const locale = hasLocale(routing.locales, requested) ? requested : routing.defaultLocale;

  // English is loaded underneath every other language, so a string that has not been translated yet
  // falls back to English instead of showing a raw key.
  const en = (await import('../messages/en.json')).default;
  const messages = locale === 'en' ? en : merge(en, (await import(`../messages/${locale}.json`)).default);

  return {
    locale,
    messages,
    timeZone: 'Asia/Dili',
    onError(error) {
      // Missing keys are reported by the message-parity script, not by crashing the page.
      if (process.env.NODE_ENV === 'development') console.warn(error.message);
    },
    getMessageFallback({ namespace, key }) {
      return [namespace, key].filter(Boolean).join('.');
    },
  };
});

type Tree = { [key: string]: string | Tree };
function merge(base: Tree, over: Tree): Tree {
  const out: Tree = { ...base };
  for (const [k, v] of Object.entries(over)) {
    const b = out[k];
    out[k] = typeof v === 'object' && v !== null && typeof b === 'object' && b !== null ? merge(b as Tree, v) : v;
  }
  return out;
}
