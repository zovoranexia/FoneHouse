'use client';

import { useQuery } from '@tanstack/react-query';
import { Loader2, Search } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Link, useRouter } from '@/i18n/navigation';
import { api } from '@/lib/api-client';
import type { ProductCardData } from '@/lib/api-types';
import { cn, formatMoney } from '@/lib/utils';

interface Suggest {
  products: ProductCardData[];
  categories: Array<{ slug: string; name: string }>;
  brands: Array<{ slug: string; name: string }>;
}

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setV(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return v;
}

/** Live search with a debounced product / category / brand autocomplete (WAI-ARIA combobox: ↑ ↓ Enter Esc). */
export function SearchBox({ className, onNavigate, autoFocus }: { className?: string; onNavigate?: () => void; autoFocus?: boolean }) {
  const t = useTranslations('nav');
  const locale = useLocale();
  const router = useRouter();
  const [value, setValue] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const rootRef = useRef<HTMLDivElement>(null);
  const listId = useId();
  const term = useDebounced(value.trim(), 250);

  const { data, isFetching } = useQuery({
    queryKey: ['suggest', locale, term],
    queryFn: ({ signal }) => api<Suggest>(`/products/suggest?q=${encodeURIComponent(term)}`, { signal }),
    enabled: term.length >= 2,
    staleTime: 60_000,
  });

  // One flat list of targets, so the arrow keys can walk across the three groups.
  const targets = useMemo(() => {
    if (!data) return [] as Array<{ href: string; key: string }>;
    return [
      ...data.products.map((p) => ({ href: `/product/${p.slug}`, key: `p-${p.id}` })),
      ...data.categories.map((c) => ({ href: `/store?category=${c.slug}`, key: `c-${c.slug}` })),
      ...data.brands.map((b) => ({ href: `/store?brand=${b.slug}`, key: `b-${b.slug}` })),
    ];
  }, [data]);

  useEffect(() => setActive(-1), [data, term]);
  useEffect(() => {
    const close = (e: MouseEvent) => !rootRef.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const go = (href: string) => {
    setOpen(false);
    router.push(href);
    onNavigate?.();
  };
  const submit = () => {
    const q = value.trim();
    if (q) go(`/store?q=${encodeURIComponent(q)}`);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (targets.length === 0) return;
      e.preventDefault();
      setOpen(true);
      setActive((i) => (e.key === 'ArrowDown' ? (i + 1) % targets.length : (i - 1 + targets.length) % targets.length));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = targets[active];
      if (target) go(target.href);
      else submit();
    } else if (e.key === 'Escape') setOpen(false);
  };

  const showPanel = open && term.length >= 2;
  const empty = data && targets.length === 0;
  let index = -1;

  return (
    <div ref={rootRef} className={cn('relative w-full', className)}>
      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        className="on-light flex h-11 items-center overflow-hidden rounded-lg border border-input bg-card transition-colors focus-within:border-gold focus-within:ring-2 focus-within:ring-gold/30"
      >
        <input
          type="search"
          value={value}
          autoFocus={autoFocus}
          onChange={(e) => {
            setValue(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
          placeholder={t('searchPlaceholder')}
          aria-label={t('searchLabel')}
          role="combobox"
          aria-expanded={showPanel}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
          autoComplete="off"
          className="h-full min-w-0 flex-1 bg-transparent px-4 text-sm outline-none placeholder:text-muted-foreground [&::-webkit-search-cancel-button]:hidden"
        />
        <button type="submit" className="flex h-full w-12 items-center justify-center bg-primary text-primary-foreground hover:bg-primary-hover dark:bg-gold-gradient" aria-label={t('searchLabel')}>
          {isFetching ? <Loader2 className="size-5 animate-spin" aria-hidden /> : <Search className="size-5" aria-hidden />}
        </button>
      </form>

      {showPanel && (
        <div id={listId} role="listbox" className="on-light absolute inset-x-0 top-full z-50 mt-2 max-h-[70vh] overflow-y-auto rounded-xl border border-border bg-card p-2 shadow-2xl">
          {!data && <p className="px-3 py-4 text-sm text-muted-foreground">…</p>}
          {empty && <p className="px-3 py-4 text-sm text-muted-foreground">{t('noSuggestions', { query: term })}</p>}

          {data && data.products.length > 0 && (
            <Group label={t('suggestProducts')}>
              {data.products.map((p) => {
                index++;
                const i = index;
                return (
                  <Link
                    key={p.id}
                    id={`${listId}-${i}`}
                    role="option"
                    aria-selected={active === i}
                    href={`/product/${p.slug}`}
                    onClick={() => {
                      setOpen(false);
                      onNavigate?.();
                    }}
                    className={cn('flex items-center gap-3 rounded-lg px-3 py-2 hover:bg-muted', active === i && 'bg-muted')}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {p.image ? <img src={p.image.url} alt="" className="size-11 rounded-md bg-muted object-cover" /> : <span className="size-11 rounded-md bg-muted" />}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{p.name}</span>
                      <span className="block truncate text-xs text-muted-foreground">{p.category.name}</span>
                    </span>
                    <span className="text-sm font-semibold text-primary dark:text-gold-light">{formatMoney(p.price, locale)}</span>
                  </Link>
                );
              })}
            </Group>
          )}

          {data && data.categories.length > 0 && (
            <Group label={t('suggestCategories')}>
              {data.categories.map((c) => {
                index++;
                const i = index;
                return (
                  <Link key={c.slug} id={`${listId}-${i}`} role="option" aria-selected={active === i} href={`/store?category=${c.slug}`} onClick={() => { setOpen(false); onNavigate?.(); }} className={cn('block rounded-lg px-3 py-2 text-sm hover:bg-muted', active === i && 'bg-muted')}>
                    {c.name}
                  </Link>
                );
              })}
            </Group>
          )}

          {data && data.brands.length > 0 && (
            <Group label={t('suggestBrands')}>
              {data.brands.map((b) => {
                index++;
                const i = index;
                return (
                  <Link key={b.slug} id={`${listId}-${i}`} role="option" aria-selected={active === i} href={`/store?brand=${b.slug}`} onClick={() => { setOpen(false); onNavigate?.(); }} className={cn('block rounded-lg px-3 py-2 text-sm hover:bg-muted', active === i && 'bg-muted')}>
                    {b.name}
                  </Link>
                );
              })}
            </Group>
          )}

          {data && targets.length > 0 && (
            <button type="button" onClick={submit} className="mt-1 w-full rounded-lg px-3 py-2 text-left text-sm font-medium text-primary hover:bg-muted dark:text-gold-light">
              {t('searchAll', { query: term })}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function Group({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="mb-1">
      <p className="px-3 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{label}</p>
      {children}
    </div>
  );
}
