import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { LOCALE_META, isLocale, type Locale } from '@fonehaus/shared';

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

const intl = (locale: string) => LOCALE_META[isLocale(locale) ? locale : 'en'].intl;

/** USD amount in the visitor's number conventions, e.g. "$149.99" / "149,99 US$". */
export function formatMoney(amount: number | null | undefined, locale: string = 'en'): string {
  if (amount === null || amount === undefined) return '—';
  return new Intl.NumberFormat(intl(locale), { style: 'currency', currency: 'USD' }).format(amount);
}

export function formatDate(value: string | Date, locale: string = 'en', withTime = false): string {
  return new Intl.DateTimeFormat(intl(locale), {
    dateStyle: 'medium',
    ...(withTime ? { timeStyle: 'short' } : {}),
    timeZone: 'Asia/Dili',
  }).format(typeof value === 'string' ? new Date(value) : value);
}

export function formatNumber(n: number, locale: string = 'en'): string {
  return new Intl.NumberFormat(intl(locale)).format(n);
}

export const pad2 = (n: number) => String(Math.max(0, Math.floor(n))).padStart(2, '0');

/** Remaining time split into the four countdown units. */
export function splitDuration(ms: number): { days: number; hours: number; minutes: number; seconds: number } {
  const total = Math.max(0, Math.floor(ms / 1000));
  return { days: Math.floor(total / 86400), hours: Math.floor((total % 86400) / 3600), minutes: Math.floor((total % 3600) / 60), seconds: total % 60 };
}

export type { Locale };

/** Absolute URL for the canonical / OpenGraph tags. */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000').replace(/\/$/, '');
