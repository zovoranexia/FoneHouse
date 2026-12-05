'use client';

import * as Dialog from '@radix-ui/react-dialog';
import { ChevronLeft, ChevronRight, Inbox, Search, X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Badge } from '@/components/ui/misc';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/form';
import { Skeleton } from '@/components/ui/misc';
import { cn } from '@/lib/utils';

/* ── layout ─────────────────────────────────────────────────────────────── */

export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-2xl font-extrabold tracking-tight">{title}</h1>
        {description && <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Card({ title, actions, children, className, padded = true }: { title?: string; actions?: ReactNode; children: ReactNode; className?: string; padded?: boolean }) {
  return (
    <section className={cn('min-w-0 rounded-xl border border-border bg-card shadow-card', className)}>
      {(title || actions) && (
        <header className="flex items-center justify-between gap-3 border-b border-border px-5 py-3.5">
          {title && <h2 className="text-sm font-bold uppercase tracking-wide text-muted-foreground">{title}</h2>}
          {actions}
        </header>
      )}
      <div className={padded ? 'p-5' : undefined}>{children}</div>
    </section>
  );
}

export function EmptyState({ title, hint, action }: { title: string; hint?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 px-4 py-14 text-center">
      <Inbox className="size-9 text-muted-foreground/60" aria-hidden />
      <p className="font-semibold">{title}</p>
      {hint && <p className="max-w-sm text-sm text-muted-foreground">{hint}</p>}
      {action}
    </div>
  );
}

export function ErrorNote({ error, retry }: { error: unknown; retry?: () => void }) {
  const msg = error instanceof Error ? error.message : 'Something went wrong';
  return (
    <div role="alert" className="flex items-center justify-between gap-3 rounded-lg border border-promo/40 bg-promo/10 p-3 text-sm text-promo">
      <span>{msg}</span>
      {retry && (
        <Button size="sm" variant="danger" onClick={retry}>
          Retry
        </Button>
      )}
    </div>
  );
}

/* ── status pills ───────────────────────────────────────────────────────── */

type Tone = 'gold' | 'promo' | 'success' | 'muted' | 'warning' | 'solid';

const TONES: Record<string, Tone> = {
  PENDING: 'muted', AWAITING_PAYMENT: 'warning', PAYMENT_UNDER_REVIEW: 'gold', PAID: 'success', PROCESSING: 'gold', SHIPPED: 'gold',
  READY_FOR_PICKUP: 'gold', COMPLETED: 'success', CANCELLED: 'promo',
  PROOF_SUBMITTED: 'gold', APPROVED: 'success', REJECTED: 'promo', FAILED: 'promo', REFUNDED: 'muted',
  ACTIVE: 'success', DRAFT: 'muted', ARCHIVED: 'muted',
};

export const labelOf = (v: string) => v.toLowerCase().replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());

export function StatusPill({ value, tone }: { value: string | null | undefined; tone?: Tone }) {
  if (!value) return <span className="text-muted-foreground">—</span>;
  return <Badge tone={tone ?? TONES[value] ?? 'muted'}>{labelOf(value)}</Badge>;
}

/* ── table ──────────────────────────────────────────────────────────────── */

export interface Column<T> {
  key: string;
  header: string;
  cell: (row: T) => ReactNode;
  className?: string;
  align?: 'right';
}

export function DataTable<T>({ columns, rows, loading, empty, rowKey, onRowClick }: { columns: Column<T>[]; rows: T[] | undefined; loading?: boolean; empty?: ReactNode; rowKey: (row: T) => string; onRowClick?: (row: T) => void }) {
  if (loading || !rows) return <div className="space-y-2 p-4">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-10" />)}</div>;
  if (rows.length === 0) return <>{empty ?? <EmptyState title="Nothing here yet" />}</>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] text-left text-sm">
        <thead>
          <tr className="border-b border-border text-xs uppercase tracking-wide text-muted-foreground">
            {columns.map((c) => (
              <th key={c.key} scope="col" className={cn('px-4 py-3 font-semibold', c.align === 'right' && 'text-right', c.className)}>
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={rowKey(row)}
              onClick={onRowClick ? () => onRowClick(row) : undefined}
              className={cn('border-b border-border/60 last:border-0', onRowClick && 'cursor-pointer hover:bg-muted/60')}
            >
              {columns.map((c) => (
                <td key={c.key} className={cn('px-4 py-3 align-middle', c.align === 'right' && 'text-right tabular-nums', c.className)}>
                  {c.cell(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Pagination({ page, pages, total, onChange }: { page: number; pages: number; total?: number; onChange: (page: number) => void }) {
  if (pages <= 1 && !total) return null;
  return (
    <nav aria-label="Pagination" className="flex items-center justify-between gap-3 border-t border-border px-4 py-3 text-sm text-muted-foreground">
      <span>{total !== undefined ? `${total.toLocaleString('en')} total` : ''}</span>
      <div className="flex items-center gap-2">
        <Button size="icon-sm" variant="secondary" aria-label="Previous page" disabled={page <= 1} onClick={() => onChange(page - 1)}>
          <ChevronLeft />
        </Button>
        <span className="tabular-nums">
          {page} / {Math.max(1, pages)}
        </span>
        <Button size="icon-sm" variant="secondary" aria-label="Next page" disabled={page >= pages} onClick={() => onChange(page + 1)}>
          <ChevronRight />
        </Button>
      </div>
    </nav>
  );
}

/** Debounced search box that reports its value after the user stops typing. */
export function SearchInput({ value, onChange, placeholder = 'Search…', className }: { value: string; onChange: (v: string) => void; placeholder?: string; className?: string }) {
  const [text, setText] = useState(value);
  const sent = useRef(value);
  // Follow the outside value only when it changed from somewhere else (clear filters, back/forward). The echo of what we just
  // sent arrives a round trip later and must not overwrite characters typed in the meantime.
  useEffect(() => {
    if (value !== sent.current) {
      sent.current = value;
      setText(value);
    }
  }, [value]);
  useEffect(() => {
    if (text === sent.current) return;
    const id = setTimeout(() => {
      sent.current = text;
      onChange(text);
    }, 350);
    return () => clearTimeout(id);
  }, [text, onChange]);
  return (
    <div className={cn('relative', className)}>
      <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
      <Input value={text} onChange={(e) => setText(e.target.value)} placeholder={placeholder} aria-label={placeholder} className="pl-9" />
    </div>
  );
}

/* ── modal / confirm ────────────────────────────────────────────────────── */

export function Modal({ open, onOpenChange, title, description, children, wide }: { open: boolean; onOpenChange: (open: boolean) => void; title: string; description?: string; children: ReactNode; wide?: boolean }) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] data-[state=open]:animate-[fade-in_.15s_ease-out]" />
        <Dialog.Content
          className={cn('fixed left-1/2 top-1/2 z-50 flex max-h-[90dvh] w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 flex-col rounded-2xl border border-border bg-card shadow-2xl outline-none data-[state=open]:animate-[pop_.18s_ease-out]', wide ? 'max-w-3xl' : 'max-w-lg')}
        >
          <header className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
            <div>
              <Dialog.Title className="text-lg font-bold">{title}</Dialog.Title>
              <Dialog.Description className={description ? 'mt-0.5 text-sm text-muted-foreground' : 'sr-only'}>{description ?? title}</Dialog.Description>
            </div>
            <Dialog.Close className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground" aria-label="Close">
              <X className="size-5" />
            </Dialog.Close>
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto p-5">{children}</div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function ConfirmDialog({ open, onOpenChange, title, description, confirmLabel = 'Confirm', danger, busy, onConfirm, children }: { open: boolean; onOpenChange: (open: boolean) => void; title: string; description?: string; confirmLabel?: string; danger?: boolean; busy?: boolean; onConfirm: () => void; children?: ReactNode }) {
  return (
    <Modal open={open} onOpenChange={onOpenChange} title={title} description={description}>
      {children}
      <div className="mt-5 flex justify-end gap-2">
        <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={busy}>
          Cancel
        </Button>
        <Button variant={danger ? 'promo' : 'primary'} onClick={onConfirm} loading={busy}>
          {confirmLabel}
        </Button>
      </div>
    </Modal>
  );
}

/* ── small form controls ────────────────────────────────────────────────── */

export function Switch({ checked, onChange, label, disabled, hideLabel }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean; hideLabel?: boolean }) {
  const id = useId();
  return (
    <label htmlFor={id} className={cn('inline-flex cursor-pointer items-center gap-2.5 text-sm', disabled && 'cursor-not-allowed opacity-50')}>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn('relative h-6 w-11 shrink-0 rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/40', checked ? 'bg-success' : 'bg-border')}
      >
        <span className={cn('absolute left-0.5 top-0.5 size-5 rounded-full bg-white shadow transition-transform', checked && 'translate-x-5')} />
      </button>
      <span className={hideLabel ? 'sr-only' : undefined}>{label}</span>
    </label>
  );
}

export function Tabs<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: Array<{ value: T; label: string; badge?: number }> }) {
  return (
    <div role="tablist" className="scrollbar-none flex gap-1 overflow-x-auto border-b border-border">
      {items.map((it) => (
        <button
          key={it.value}
          role="tab"
          type="button"
          aria-selected={value === it.value}
          onClick={() => onChange(it.value)}
          className={cn('-mb-px whitespace-nowrap border-b-2 px-3.5 py-2.5 text-sm font-semibold transition-colors', value === it.value ? 'border-gold text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground')}
        >
          {it.label}
          {it.badge ? <span className="ml-1.5 rounded-full bg-promo px-1.5 py-0.5 text-[10px] font-bold text-promo-foreground">{it.badge}</span> : null}
        </button>
      ))}
    </div>
  );
}

export function KeyValue({ rows }: { rows: Array<[string, ReactNode]> }) {
  return (
    <dl className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-2 text-sm">
      {rows.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-muted-foreground">{k}</dt>
          <dd className="min-w-0 break-words font-medium">{v ?? '—'}</dd>
        </div>
      ))}
    </dl>
  );
}
