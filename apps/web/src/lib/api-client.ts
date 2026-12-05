'use client';

import type { UserData } from './api-types';
import { hasSessionFlag, useAuthStore } from '@/stores/auth-store';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly body: Record<string, unknown> & { message?: string | string[]; code?: string },
  ) {
    super(Array.isArray(body?.message) ? body.message.join(', ') : (body?.message ?? `Request failed (${status})`));
  }
  get code(): string | undefined {
    return this.body?.code;
  }
}

let currentLocale = 'en';
/** Called once by the layout so every request carries the page language (names/prices text come back localized). */
export function setApiLocale(locale: string) {
  currentLocale = locale;
}

interface Session {
  accessToken: string;
  user: UserData;
}

let refreshing: Promise<boolean> | null = null;

/** Exchange the refresh cookie for a new access token. Concurrent callers share one request. */
export function refreshSession(): Promise<boolean> {
  refreshing ??= (async () => {
    try {
      const res = await fetch('/api/auth/refresh', { method: 'POST', credentials: 'include' });
      if (!res.ok) {
        // Only an authoritative "no" ends the session. A rate limit, a restart (502/503) or a lost race with another tab
        // must not log the customer out: the cookie is still good.
        const body = (await res.json().catch(() => ({}))) as { code?: string };
        if ((res.status === 401 || res.status === 403) && body.code !== 'REFRESH_RACE') useAuthStore.getState().clear();
        return false;
      }
      const data = (await res.json()) as Session;
      useAuthStore.getState().setSession(data.accessToken, data.user);
      return true;
    } catch {
      return false;
    } finally {
      setTimeout(() => (refreshing = null), 0);
    }
  })();
  return refreshing;
}

/** Restore the session on page load, but only if this browser has signed in before (avoids a pointless 401 for guests). */
export async function restoreSession(): Promise<void> {
  if (!hasSessionFlag()) {
    useAuthStore.getState().setReady();
    return;
  }
  await refreshSession();
  useAuthStore.getState().setReady();
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  form?: FormData;
  headers?: Record<string, string>;
  signal?: AbortSignal;
  /** Do not try to refresh an expired token (used by auth endpoints themselves). */
  noRetry?: boolean;
}

/**
 * Same-origin call to the API (Next.js proxies /api to NestJS). Sends the access token when there is one and, on a
 * 401, silently refreshes once and retries. Throws ApiError with the server's message for any non-2xx response.
 */
export async function api<T = unknown>(path: string, opts: RequestOptions = {}): Promise<T> {
  const send = async () => {
    const headers: Record<string, string> = { Accept: 'application/json', 'X-Locale': currentLocale, ...opts.headers };
    const token = useAuthStore.getState().token;
    if (token) headers.Authorization = `Bearer ${token}`;
    let body: BodyInit | undefined;
    if (opts.form) body = opts.form;
    else if (opts.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(opts.body);
    }
    return fetch(`/api${path}`, { method: opts.method ?? 'GET', headers, body, credentials: 'include', signal: opts.signal });
  };

  let res = await send();
  if (res.status === 401 && !opts.noRetry && useAuthStore.getState().token && (await refreshSession())) res = await send();

  if (res.status === 204) return undefined as T;
  const text = await res.text();
  let json: unknown;
  try {
    json = text ? JSON.parse(text) : undefined;
  } catch {
    json = undefined;
  }
  if (!res.ok) throw new ApiError(res.status, (json as ApiError['body']) ?? { message: res.statusText });
  return json as T;
}

/** Friendly text for an unknown thrown value. */
export function errorMessage(error: unknown, fallback = 'Something went wrong'): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}
