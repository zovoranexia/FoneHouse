import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { SearchX } from 'lucide-react';
import { FilterPanel, MobileFilters, SortSelect } from '@/components/store/filters';
import { ProductCard } from '@/components/product/product-card';
import { Button } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { apiGet } from '@/lib/api-server';
import type { BrandData, CategoryData, Paginated, ProductCardData } from '@/lib/api-types';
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

  return (
    <div className="container-shop py-8">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight">{heading}</h1>
          {category?.description && !q && <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{category.description}</p>}
          {meta && <p className="mt-1 text-sm text-muted-foreground">{t('resultsCount', { count: meta.total })}</p>}
        </div>
        <div className="flex items-center gap-2">
          <MobileFilters categories={tree ?? []} brands={brands ?? []} />
          <SortSelect value={first(sp.sort) ?? 'newest'} />
        </div>
      </div>

      <div className="grid gap-8 lg:grid-cols-[260px_1fr]">
        <aside className="hidden lg:block" aria-label={t('filters')}>
          <div className="sticky top-32 max-h-[calc(100vh-9rem)] overflow-y-auto pr-2">
            <FilterPanel categories={tree ?? []} brands={brands ?? []} />
          </div>
        </aside>

        <div>
          {items.length === 0 ? (
            <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-border px-6 py-16 text-center">
              <SearchX className="size-12 text-muted-foreground" strokeWidth={1.25} aria-hidden />
              <h2 className="text-xl font-bold">{t('noResults')}</h2>
              <p className="max-w-sm text-sm text-muted-foreground">{t('noResultsText')}</p>
              <Button asChild variant="outline"><Link href="/store">{t('clearFilters')}</Link></Button>
            </div>
          ) : (
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
              {items.map((p) => <li key={p.id} className="contents"><ProductCard product={p} /></li>)}
            </ul>
          )}

          {meta && meta.totalPages > 1 && (
            <nav className="mt-8 flex items-center justify-center gap-3" aria-label="Pagination">
              {meta.page > 1 ? <Button asChild variant="outline" size="sm"><Link href={pageHref(meta.page - 1)} rel="prev">{t('previous')}</Link></Button> : <span className="w-20" />}
              <span className="text-sm text-muted-foreground">{t('pageOf', { page: meta.page, total: meta.totalPages })}</span>
              {meta.page < meta.totalPages ? <Button asChild variant="outline" size="sm"><Link href={pageHref(meta.page + 1)} rel="next">{t('next')}</Link></Button> : <span className="w-20" />}
            </nav>
          )}
        </div>
      </div>
    </div>
  );
}
