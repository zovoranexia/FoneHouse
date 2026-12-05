'use client';

import { SlidersHorizontal, Star, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { useId, useState, type ReactNode, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox, Input } from '@/components/ui/form';
import { Sheet, SheetContent, SheetTrigger } from '@/components/ui/sheet';
import { Link, useRouter } from '@/i18n/navigation';
import type { BrandData, CategoryData } from '@/lib/api-types';
import { cn } from '@/lib/utils';

/** Current query as a plain object, with `updates` applied (null/'' removes a key) and the page reset. */
export function nextQuery(current: URLSearchParams, updates: Record<string, string | null>): Record<string, string> {
  const q: Record<string, string> = {};
  current.forEach((v, k) => {
    if (k !== 'page') q[k] = v;
  });
  for (const [k, v] of Object.entries(updates)) {
    if (v === null || v === '') delete q[k];
    else q[k] = v;
  }
  return q;
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <div role="group" aria-labelledby={id} className="border-b border-dashed border-border py-5 first:pt-0 last:border-b-0 last:pb-0">
      <h3 id={id} className="mb-3 flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-primary dark:text-gold-light"><span aria-hidden className="h-4 w-1 rounded-full bg-[linear-gradient(180deg,#4b53f0,#1d2399)]" />{title}</h3>
      {children}
    </div>
  );
}

export function FilterPanel({ categories, brands, onDone }: { categories: CategoryData[]; brands: BrandData[]; onDone?: () => void }) {
  const t = useTranslations('store');
  const params = useSearchParams();
  const router = useRouter();
  const go = (updates: Record<string, string | null>) => {
    router.push({ pathname: '/store', query: nextQuery(params, updates) });
    onDone?.();
  };

  const activeCategory = params.get('category');
  const selectedBrands = (params.get('brand') ?? '').split(',').filter(Boolean);
  const [min, setMin] = useState(params.get('minPrice') ?? '');
  const [max, setMax] = useState(params.get('maxPrice') ?? '');
  const urlMin = params.get('minPrice') ?? '';
  const urlMax = params.get('maxPrice') ?? '';
  useEffect(() => {
    setMin(urlMin);
    setMax(urlMax);
  }, [urlMin, urlMax]);
  const minRating = Number(params.get('minRating') ?? 0);
  const hasFilters = ['category', 'brand', 'minPrice', 'maxPrice', 'minRating', 'inStock', 'q', 'newArrival'].some((k) => params.has(k));

  const catLink = (c: CategoryData, depth: number) => {
    const active = activeCategory === c.slug;
    return (
      <li key={c.id}>
        <Link
          href={{ pathname: '/store', query: nextQuery(params, { category: c.slug }) }}
          onClick={onDone}
          aria-current={active ? 'true' : undefined}
          className={cn('block rounded-lg px-3 py-1.5 text-sm transition-colors hover:bg-primary/5', depth > 0 && 'ml-3 text-muted-foreground', active && 'bg-primary/10 font-semibold text-primary dark:text-gold-light')}
        >
          {c.name}
        </Link>
        {c.children.length > 0 && <ul>{c.children.map((ch) => catLink(ch, depth + 1))}</ul>}
      </li>
    );
  };

  return (
    <div>
      {hasFilters && (
        <Button variant="ghost" size="sm" className="mb-3 w-full justify-start rounded-lg px-3 text-promo hover:bg-promo/10" onClick={() => go({ category: null, brand: null, minPrice: null, maxPrice: null, minRating: null, inStock: null, q: null, newArrival: null })}>
          {t('clearFilters')}
        </Button>
      )}

      <Section title={t('categories')}>
        <ul>
          <li>
            <Link href={{ pathname: '/store', query: nextQuery(params, { category: null }) }} onClick={onDone} className={cn('block rounded-lg px-3 py-1.5 text-sm transition-colors hover:bg-primary/5', !activeCategory && 'bg-primary/10 font-semibold text-primary dark:text-gold-light')}>
              {t('allCategories')}
            </Link>
          </li>
          {categories.map((c) => catLink(c, 0))}
        </ul>
      </Section>

      {brands.length > 0 && (
        <Section title={t('brands')}>
          <ul className="space-y-2">
            {brands.map((b) => {
              const checked = selectedBrands.includes(b.slug);
              return (
                <li key={b.slug}>
                  <label className="flex cursor-pointer items-center gap-2 text-sm">
                    <Checkbox checked={checked} onChange={() => go({ brand: (checked ? selectedBrands.filter((s) => s !== b.slug) : [...selectedBrands, b.slug]).join(',') || null })} />
                    {b.name}
                  </label>
                </li>
              );
            })}
          </ul>
        </Section>
      )}

      <Section title={t('price')}>
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            go({ minPrice: min || null, maxPrice: max || null });
          }}
        >
          <div className="flex items-center gap-2">
            <Input type="number" min={0} inputMode="decimal" value={min} onChange={(e) => setMin(e.target.value)} placeholder={t('min')} aria-label={t('min')} />
            <span aria-hidden>–</span>
            <Input type="number" min={0} inputMode="decimal" value={max} onChange={(e) => setMax(e.target.value)} placeholder={t('max')} aria-label={t('max')} />
          </div>
          <Button type="submit" variant="outline" size="sm" className="w-full">{t('applyPrice')}</Button>
        </form>
      </Section>

      <Section title={t('rating')}>
        <ul className="space-y-1">
          {[4, 3, 2].map((r) => (
            <li key={r}>
              <button type="button" onClick={() => go({ minRating: minRating === r ? null : String(r) })} aria-pressed={minRating === r} className={cn('flex w-full items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm transition-colors hover:bg-primary/5', minRating === r && 'bg-primary/10 font-semibold text-primary dark:text-gold-light')}>
                <span className="flex" aria-hidden>{Array.from({ length: 5 }, (_, i) => <Star key={i} className={cn('size-3.5', i < r ? 'fill-gold text-gold' : 'text-gold/40')} />)}</span>
                {t('andUp', { stars: r })}
              </button>
            </li>
          ))}
        </ul>
      </Section>

      <Section title={t('onlyInStock')}>
        <label className="flex cursor-pointer items-center gap-2 text-sm">
          <Checkbox checked={params.get('inStock') === 'true'} onChange={(e) => go({ inStock: e.target.checked ? 'true' : null })} />
          {t('onlyInStock')}
        </label>
      </Section>
    </div>
  );
}

/** "Filters" button + bottom sheet for small screens. */
export function MobileFilters({ categories, brands }: { categories: CategoryData[]; brands: BrandData[] }) {
  const t = useTranslations('store');
  const [open, setOpen] = useState(false);
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button variant="outline" size="sm" className="h-10 rounded-xl border-2 lg:hidden"><SlidersHorizontal aria-hidden />{t('filters')}</Button>
      </SheetTrigger>
      <SheetContent side="bottom" title={t('filters')} className="overflow-y-auto p-5">
        <h2 className="mb-4 text-lg font-bold">{t('filters')}</h2>
        <FilterPanel categories={categories} brands={brands} onDone={() => setOpen(false)} />
      </SheetContent>
    </Sheet>
  );
}

export function SortSelect({ value }: { value: string }) {
  const t = useTranslations('store');
  const params = useSearchParams();
  const router = useRouter();
  const options = [
    ['newest', t('sortNewest')],
    ['popular', t('sortPopular')],
    ['price_asc', t('sortPriceAsc')],
    ['price_desc', t('sortPriceDesc')],
    ['rating', t('sortRating')],
  ];
  return (
    <label className="flex items-center gap-2 text-sm">
      <span className="hidden text-muted-foreground sm:inline">{t('sortBy')}</span>
      <select
        value={value}
        onChange={(e) => router.push({ pathname: '/store', query: nextQuery(params, { sort: e.target.value === 'newest' ? null : e.target.value }) })}
        className="h-10 rounded-xl border-2 border-border bg-card px-3 text-sm font-medium focus-visible:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/20"
      >
        {options.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
      </select>
    </label>
  );
}

/** Removable chips for every filter that is currently applied. */
export function ActiveFilters({ categories, brands }: { categories: CategoryData[]; brands: BrandData[] }) {
  const t = useTranslations('store');
  const params = useSearchParams();
  const chips: Array<{ key: string; label: string; updates: Record<string, string | null> }> = [];

  const flat = (list: CategoryData[]): CategoryData[] => list.flatMap((c) => [c, ...flat(c.children)]);
  const cat = flat(categories).find((c) => c.slug === params.get('category'));
  if (params.get('category')) chips.push({ key: 'category', label: cat?.name ?? params.get('category')!, updates: { category: null } });

  const selected = (params.get('brand') ?? '').split(',').filter(Boolean);
  for (const slug of selected) {
    const name = brands.find((b) => b.slug === slug)?.name ?? slug;
    chips.push({ key: `brand-${slug}`, label: name, updates: { brand: selected.filter((s) => s !== slug).join(',') || null } });
  }
  const min = params.get('minPrice');
  const max = params.get('maxPrice');
  if (min || max) chips.push({ key: 'price', label: `${t('price')}: ${min ? `$${min}` : '…'} – ${max ? `$${max}` : '…'}`, updates: { minPrice: null, maxPrice: null } });
  if (params.get('minRating')) chips.push({ key: 'rating', label: `★ ${t('andUp', { stars: params.get('minRating')! })}`, updates: { minRating: null } });
  if (params.get('inStock') === 'true') chips.push({ key: 'stock', label: t('onlyInStock'), updates: { inStock: null } });
  if (params.get('newArrival')) chips.push({ key: 'new', label: t('newArrivals'), updates: { newArrival: null } });

  if (chips.length === 0) return null;
  return (
    <ul className="flex flex-wrap items-center gap-2" aria-label={t('activeFilters')}>
      {chips.map((c) => (
        <li key={c.key}>
          <Link href={{ pathname: '/store', query: nextQuery(params, c.updates) }} aria-label={t('removeFilter', { name: c.label })} className="group inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-primary/10 py-1 pl-3 pr-2 text-xs font-semibold text-primary ring-1 ring-primary/15 transition hover:bg-promo/10 hover:text-promo hover:ring-promo/30 dark:text-gold-light">
            {c.label}
            <X className="size-3.5 opacity-70 group-hover:opacity-100" aria-hidden />
          </Link>
        </li>
      ))}
      <li>
        <Link href={{ pathname: '/store', query: nextQuery(params, { category: null, brand: null, minPrice: null, maxPrice: null, minRating: null, inStock: null, newArrival: null }) }} className="whitespace-nowrap px-1 text-xs font-semibold text-muted-foreground underline-offset-2 hover:text-promo hover:underline">{t('clearFilters')}</Link>
      </li>
    </ul>
  );
}
