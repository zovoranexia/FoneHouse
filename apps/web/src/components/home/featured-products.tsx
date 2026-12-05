'use client';

import { useQuery } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { ProductCard, SpotlightCard } from '@/components/product/product-card';
import { SectionTitle } from '@/components/common/section-title';
import { Skeleton } from '@/components/ui/misc';
import { api } from '@/lib/api-client';
import type { Paginated, ProductCardData } from '@/lib/api-types';
import { cn } from '@/lib/utils';

interface Pill {
  slug: string | null;
  name: string;
}

/**
 * "Featured Products": category filter pills, two large spotlight cards, then a 5-column grid.
 * The unfiltered list arrives from the server; other pills are fetched on click (and cached).
 */
export function FeaturedProducts({ initial, pills }: { initial: ProductCardData[]; pills: Pill[] }) {
  const t = useTranslations('home');
  const locale = useLocale();
  const [active, setActive] = useState<string | null>(null);

  const { data, isFetching } = useQuery({
    queryKey: ['featured', locale, active],
    queryFn: async () => (await api<Paginated<ProductCardData>>(`/products?featured=true&limit=12&sort=popular${active ? `&category=${active}` : ''}`)).items,
    initialData: active === null ? initial : undefined,
    staleTime: 60_000,
  });

  const all = [...(data ?? [])].sort((a, b) => Number(b.badges.isSpotlight) - Number(a.badges.isSpotlight));
  const spotlight = all.slice(0, 2);
  const rest = all.slice(2, 7);
  const loading = isFetching && !data;

  return (
    <section className="container-shop py-10" aria-labelledby="featured-title">
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <SectionTitle>
          <span id="featured-title">{t.rich('featuredTitle', { gold: (c) => <span className="text-gold-gradient">{c}</span> })}</span>
        </SectionTitle>
        <div role="group" aria-label={t('filterLabel')} className="scrollbar-none -mx-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:px-0">
          {[{ slug: null, name: t('filterAll') }, ...pills].map((p) => (
            <button
              key={p.slug ?? 'all'}
              type="button"
              aria-pressed={active === p.slug}
              onClick={() => setActive(p.slug)}
              className={cn('whitespace-nowrap rounded-full border px-4 py-1.5 text-xs font-semibold transition', active === p.slug ? 'border-gold bg-gold/20 text-foreground' : 'border-border text-muted-foreground hover:border-gold/60 hover:text-foreground')}
            >
              {p.name}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="space-y-4"><div className="grid gap-4 md:grid-cols-2"><Skeleton className="h-64" /><Skeleton className="h-64" /></div><div className="grid grid-cols-2 gap-4 md:grid-cols-5">{Array.from({ length: 5 }, (_, i) => <Skeleton key={i} className="h-72" />)}</div></div>
      ) : all.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border p-10 text-center text-muted-foreground">{t('noFeatured')}</p>
      ) : (
        <div className={cn('space-y-4 transition-opacity', isFetching && 'opacity-60')}>
          {spotlight.length > 0 && (
            <div className="grid gap-4 lg:grid-cols-2">
              {spotlight.map((p) => <SpotlightCard key={p.id} product={p} />)}
            </div>
          )}
          {rest.length > 0 && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              {rest.map((p) => <ProductCard key={p.id} product={p} />)}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
