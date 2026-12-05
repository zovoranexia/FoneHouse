'use client';

import { refreshSession } from '@/lib/api-client';
import { useAuthStore } from '@/stores/auth-store';

/** Query string from an object; empty values are dropped. */
export function qs(params: Record<string, string | number | boolean | null | undefined>): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : '';
}

async function authedFetch(path: string): Promise<Response> {
  const send = () => fetch(`/api${path}`, { headers: { Authorization: `Bearer ${useAuthStore.getState().token ?? ''}` }, credentials: 'include' });
  let res = await send();
  if (res.status === 401 && (await refreshSession())) res = await send();
  return res;
}

/** Fetch an authenticated file (CSV export) and hand it to the browser as a download. */
export async function downloadFile(path: string, fallbackName: string): Promise<void> {
  const res = await authedFetch(path);
  if (!res.ok) throw new Error(res.status === 403 ? 'You do not have permission to export this.' : `Download failed (${res.status})`);
  const name = /filename="([^"]+)"/.exec(res.headers.get('content-disposition') ?? '')?.[1] ?? fallbackName;
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Fetch an authenticated file as an object URL (payment receipts are not publicly reachable). Caller revokes it. */
export async function fetchBlobUrl(path: string): Promise<{ url: string; type: string }> {
  const res = await authedFetch(path);
  if (!res.ok) throw new Error(res.status === 404 ? 'The file is not available.' : `Could not load the file (${res.status})`);
  const blob = await res.blob();
  return { url: URL.createObjectURL(blob), type: blob.type };
}

export const money = (n: number | null | undefined, currency = 'USD') => (n === null || n === undefined ? '—' : new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(n));

export const when = (v: string | Date | null | undefined, time = true) =>
  v ? new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', ...(time ? { timeStyle: 'short' } : {}), timeZone: 'Asia/Dili' }).format(new Date(v)) : '—';

/** `datetime-local` input value (Dili wall-clock) ⇄ ISO instant. Dili is a fixed UTC+9. */
export function isoToLocalInput(iso: string | null | undefined): string {
  return iso ? new Date(new Date(iso).getTime() + 9 * 3_600_000).toISOString().slice(0, 16) : '';
}
export function localInputToIso(value: string): string | null {
  return value ? new Date(new Date(`${value}:00Z`).getTime() - 9 * 3_600_000).toISOString() : null;
}

export interface Paginated<T> {
  items: T[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}

export const ORDER_STATUSES = ['PENDING', 'AWAITING_PAYMENT', 'PAYMENT_UNDER_REVIEW', 'PAID', 'PROCESSING', 'SHIPPED', 'READY_FOR_PICKUP', 'COMPLETED', 'CANCELLED'] as const;
export const PAYMENT_METHODS = ['BANK_TRANSFER', 'PAYPAL', 'TPAY', 'MOSAN', 'CASH_AT_OFFICE'] as const;
export const PAYMENT_METHOD_LABEL: Record<string, string> = { BANK_TRANSFER: 'Bank transfer', PAYPAL: 'PayPal', TPAY: 'T-Pay', MOSAN: 'Mosan', CASH_AT_OFFICE: 'Cash at office' };
