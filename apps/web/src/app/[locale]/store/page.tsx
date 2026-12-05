import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { ChevronLeft, ChevronRight, Package, SearchX, SlidersHorizontal } from 'lucide-react';
import { ActiveFilters, FilterPanel, MobileFilters, SortSelect } from '@/components/store/filters';
import { ProductCard } from '@/components/product/product-card';
import { Button } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { apiGet } from '@/lib/api-server';
import type { BrandData, CategoryData, Paginated, ProductCardData } from '@/lib/api-types';
import { cn } from '@/lib/utils';
import type { Locale } from '@fonehaus/shared';

type SP = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const PASS = ['q', 'category', 'brand', 'minPrice', 'maxPrice', 'minRating', 'inStock', 'sort', 'newArrival', 'hot', 'featured'];

function findCategory(tree: CategoryData[] | null, slug: string | undefined): CategoryData | undefined {
  for (const c of tree ?? []) {
    if (c.slug === slug) return c;
    const child = findCategory(c.children, slug);
    if (child) return child;
  }
}

export async function generateMetadata({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<SP> }): Promise<Metadata> {
  const { locale } = await params;
  const sp = await searchParams;
  const t = await getTranslations({ locale, namespace: 'store' });
  const tree = await apiGet<CategoryData[]>('/categories', { locale: locale as Locale, revalidate: 60 });
  const category = findCategory(tree, first(sp.category));
  const q = first(sp.q);
  return { title: q ? t('resultsFor', { query: q }) : (category?.name ?? (first(sp.newArrival) ? t('newArrivals') : t('title'))), description: category?.description || undefined };
}

export default async function StorePage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<SP> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const l = locale as Locale;
  const sp = await searchParams;
  const t = await getTranslations('store');
  const n = await getTranslations('nav');

  const qs = new URLSearchParams({ limit: '24' });
  for (const k of PASS) {
    const v = first(sp[k]);
    if (v) qs.set(k, v);
  }
  const page = Math.max(1, Number(first(sp.page)) || 1);
  qs.set('page', String(page));

  const [result, tree, brands] = await Promise.all([
    apiGet<Paginated<ProductCardData>>(`/products?${qs}`, { locale: l, revalidate: 20 }),
    apiGet<CategoryData[]>('/categories', { locale: l, revalidate: 60 }),
    apiGet<BrandData[]>('/brands', { locale: l, revalidate: 120 }),
  ]);

  const category = findCategory(tree, first(sp.category));
  const q = first(sp.q);
  const heading = q ? t('resultsFor', { query: q }) : (category?.name ?? (first(sp.newArrival) ? t('newArrivals') : t('title')));
  const items = result?.items ?? [];
  const meta = result?.meta;

  // Pagination keeps every other filter in the URL.
  const pageHref = (p: number) => {
    const query: Record<string, string> = {};
    for (const k of PASS) {
      const v = first(sp[k]);
      if (v) query[k] = v;
    }
    if (p > 1) query.page = String(p);
    return { pathname: '/store' as const, query };
  };

  // Page numbers with gaps collapsed: 1 … 4 5 6 … 12
  const pageNumbers = (current: number, total: number): Array<number | 'gap'> => {
    const keep = new Set([1, total, current - 1, current, current + 1]);
    const out: Array<number | 'gap'> = [];
    let prev = 0;
    for (const n of [...keep].filter((n) => n >= 1 && n <= total).sort((a, b) => a - b)) {
      if (n - prev > 1) out.push('gap');
      out.push(n);
      prev = n;
    }
    return out;
  };
  const from = meta ? (meta.page - 1) * meta.limit + 1 : 0;
  const to = meta ? Math.min(meta.total, from + items.length - 1) : 0;
  const pill = 'inline-flex size-10 items-center justify-center rounded-xl border-2 text-sm font-semibold transition';

  return (
    <>
      <section className="relative overflow-hidden bg-[linear-gradient(120deg,#080c3d,#1d2399)] text-white">
        <span aria-hidden className="pointer-events-none absolute -left-24 -top-24 size-72 rounded-full bg-white/10 blur-3xl" />
        <span aria-hidden className="pointer-events-none absolute -bottom-32 right-0 size-96 rounded-full bg-[#6b73ff]/30 blur-3xl" />
        <div className="container-shop relative pb-16 pt-8 sm:pb-20 sm:pt-10">
          <nav aria-label="Breadcrumb" className="mb-3 flex items-center gap-1.5 text-sm text-white/70">
            <Link href="/" className="hover:text-white">{n('home')}</Link>
            <ChevronRight className="size-3.5" aria-hidden />
            <Link href="/store" className={category || q ? 'hover:text-white' : 'font-medium text-white'}>{t('title')}</Link>
            {(category || q) && (
              <>
                <ChevronRight className="size-3.5" aria-hidden />
                <span className="font-medium text-white" aria-current="page">{q ? t('resultsFor', { query: q }) : category?.name}</span>
              </>
            )}
          </nav>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">{heading}</h1>
              {category?.description && !q && <p className="mt-2 max-w-2xl text-sm text-white/75">{category.description}</p>}
            </div>
            {meta && <p className="flex items-center gap-2 rounded-full bg-white/10 px-3.5 py-1.5 text-sm font-semibold ring-1 ring-white/20"><Package className="size-4 text-[#aab0ff]" aria-hidden />{t('resultsCount', { count: meta.total })}</p>}
          </div>
        </div>
      </section>

      <div className="container-shop relative z-10 -mt-8 pb-16 sm:-mt-10">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card px-4 py-3 shadow-card">
          <p className="w-full text-sm text-muted-foreground sm:w-auto sm:min-w-0 sm:flex-1">{meta && meta.total > 0 ? t('showing', { from, to, total: meta.total }) : t('resultsCount', { count: 0 })}</p>
          <div className="flex w-full items-center justify-between gap-2 sm:w-auto sm:justify-end">
            <MobileFilters categories={tree ?? []} brands={brands ?? []} />
            <SortSelect value={first(sp.sort) ?? 'newest'} />
          </div>
          <div className="order-last w-full empty:hidden"><ActiveFilters categories={tree ?? []} brands={brands ?? []} /></div>
        </div>

        <div className="grid items-start gap-6 lg:grid-cols-[270px_1fr] lg:gap-8">
          <aside className="hidden lg:block" aria-label={t('filters')}>
            <div className="sticky top-32 max-h-[calc(100vh-9rem)] overflow-y-auto rounded-3xl border border-border bg-card p-5 shadow-card">
              <h2 className="mb-4 flex items-center gap-2 text-base font-extrabold"><SlidersHorizontal className="size-4 text-primary dark:text-gold-light" aria-hidden />{t('filters')}</h2>
              <FilterPanel categories={tree ?? []} brands={brands ?? []} />
            </div>
          </aside>

          <div>
            {items.length === 0 ? (
              <div className="relative overflow-hidden rounded-3xl border border-border bg-card px-6 py-16 text-center shadow-card">
                <span aria-hidden className="pointer-events-none absolute -right-16 -top-16 size-56 rounded-full bg-primary/10 blur-3xl" />
                <span aria-hidden className="pointer-events-none absolute -bottom-20 -left-16 size-56 rounded-full bg-[#6b73ff]/15 blur-3xl" />
                <span className="relative mx-auto flex size-24 items-center justify-center rounded-full bg-primary/5 ring-1 ring-primary/15">
                  <span className="flex size-16 items-center justify-center rounded-full bg-primary/10 ring-1 ring-primary/20"><SearchX className="size-8 text-primary dark:text-gold-light" aria-hidden /></span>
                </span>
                <h2 className="relative mt-5 text-2xl font-extrabold">{t('noResults')}</h2>
                <p className="relative mx-auto mt-2 max-w-sm text-sm text-muted-foreground">{t('noResultsText')}</p>
                <Button asChild size="lg" className="relative mt-6"><Link href="/store">{t('clearFilters')}</Link></Button>
              </div>
            ) : (
              <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 xl:grid-cols-4">
                {items.map((p) => <li key={p.id} className="contents"><ProductCard product={p} /></li>)}
              </ul>
            )}

            {meta && meta.totalPages > 1 && (
              <nav className="mt-10 flex flex-wrap items-center justify-center gap-2" aria-label="Pagination">
                {meta.page > 1 ? (
                  <Link href={pageHref(meta.page - 1)} rel="prev" aria-label={t('previous')} className={cn(pill, 'border-border bg-card hover:border-primary hover:text-primary')}><ChevronLeft className="size-4" aria-hidden /></Link>
                ) : <span className={cn(pill, 'border-border/60 text-muted-foreground/40')} aria-hidden><ChevronLeft className="size-4" /></span>}
                {pageNumbers(meta.page, meta.totalPages).map((n, i) =>
                  n === 'gap' ? <span key={`g${i}`} className="px-1 text-muted-foreground" aria-hidden>…</span> : (
                    <Link key={n} href={pageHref(n)} aria-current={n === meta.page ? 'page' : undefined} aria-label={t('pageOf', { page: n, total: meta.totalPages })} className={cn(pill, n === meta.page ? 'border-primary bg-primary text-primary-foreground shadow-sm' : 'border-border bg-card hover:border-primary hover:text-primary')}>{n}</Link>
                  ),
                )}
                {meta.page < meta.totalPages ? (
                  <Link href={pageHref(meta.page + 1)} rel="next" aria-label={t('next')} className={cn(pill, 'border-border bg-card hover:border-primary hover:text-primary')}><ChevronRight className="size-4" aria-hidden /></Link>
                ) : <span className={cn(pill, 'border-border/60 text-muted-foreground/40')} aria-hidden><ChevronRight className="size-4" /></span>}
              </nav>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
