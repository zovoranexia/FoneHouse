import 'server-only';
import type { Locale } from '@fonehaus/shared';

const BASE = (process.env.API_INTERNAL_URL ?? 'http://localhost:4000').replace(/\/$/, '');

interface Options {
  locale?: Locale;
  /** Seconds the Next.js data cache may serve this response. 0 = never cached. */
  revalidate?: number;
  tags?: string[];
  /** Throw on anything but "404 not found" (so the error page renders and crawlers see a 5xx) instead of returning null. */
  strict?: boolean;
}

/**
 * GET from the API on the server (server components, metadata, sitemap).
 * Returns null instead of throwing when the API is down or the resource is missing, so one broken
 * section degrades to "nothing to show" instead of taking the whole page down.
 */
export async function apiGet<T>(path: string, { locale = 'en', revalidate = 30, tags, strict = false }: Options = {}): Promise<T | null> {
  try {
    const res = await fetch(`${BASE}/api${path}${path.includes('?') ? '&' : '?'}locale=${locale}`, {
      headers: { Accept: 'application/json', 'X-Locale': locale },
      ...(revalidate === 0 ? { cache: 'no-store' as const } : { next: { revalidate, tags } }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      if (strict && res.status !== 404) throw new Error(`API ${res.status} for ${path}`);
      return null;
    }
    return (await res.json()) as T;
  } catch (error) {
    if (strict) throw error;
    return null;
  }
}
