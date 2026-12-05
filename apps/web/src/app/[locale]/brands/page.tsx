import type { Metadata } from 'next';
import { ArrowRight, ChevronRight, Tag } from 'lucide-react';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { apiGet } from '@/lib/api-server';
import type { BrandData, Paginated, ProductCardData } from '@/lib/api-types';
import type { Locale } from '@fonehaus/shared';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  return { title: (await getTranslations({ locale, namespace: 'nav' }))('brands') };
}

export default async function BrandsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations();
  const l = locale as Locale;
  const brands = (await apiGet<BrandData[]>('/brands', { locale: l, revalidate: 120 })) ?? [];

  // How many products each brand has in the store right now.
  const counts = await Promise.all(
    brands.map(async (b) => (await apiGet<Paginated<ProductCardData>>(`/products?brand=${encodeURIComponent(b.slug)}&limit=1`, { locale: l, revalidate: 60 }))?.meta.total ?? 0),
  );

  return (
    <>
      <section className="relative overflow-hidden bg-[linear-gradient(120deg,#080c3d,#1d2399)] text-white">
        <span aria-hidden className="pointer-events-none absolute -left-24 -top-24 size-72 rounded-full bg-white/10 blur-3xl" />
        <span aria-hidden className="pointer-events-none absolute -bottom-32 right-0 size-96 rounded-full bg-[#6b73ff]/30 blur-3xl" />
        <div className="container-shop relative pb-20 pt-8 sm:pb-24 sm:pt-10">
          <nav aria-label="Breadcrumb" className="mb-3 flex items-center gap-1.5 text-sm text-white/70">
            <Link href="/" className="hover:text-white">{t('nav.home')}</Link>
            <ChevronRight className="size-3.5" aria-hidden />
            <span className="font-medium text-white" aria-current="page">{t('nav.brands')}</span>
          </nav>
          <h1 className="text-3xl font-extrabold tracking-tight sm:text-5xl">
            {t.rich('store.brandsTitle', { gold: (c) => <span className="text-[#aab0ff]">{c}</span> })}
          </h1>
          <p className="mt-3 max-w-xl text-base text-white/80 sm:text-lg">{t('brandsPage.intro')}</p>
        </div>
      </section>

      <div className="container-shop relative z-10 -mt-10 pb-16">
        <ul className="flex flex-wrap justify-center gap-5">
          {brands.map((b, i) => (
            <li key={b.id} className="w-full sm:w-[calc(50%-0.625rem)] lg:w-[calc(33.333%-0.84rem)] xl:w-[calc(25%-0.95rem)]">
              <Link href={`/store?brand=${b.slug}`} className="group flex h-full flex-col overflow-hidden rounded-3xl border border-border bg-card shadow-card transition hover:-translate-y-1 hover:border-primary/40">
                <span className="relative flex h-44 items-center justify-center overflow-hidden bg-[radial-gradient(circle_at_50%_40%,#ffffff_0%,#eef0ff_65%,#dfe3ff_100%)] dark:bg-[radial-gradient(circle_at_50%_40%,#1c2150_0%,#12163a_70%,#0c1030_100%)]">
                  <span aria-hidden className="absolute -right-10 -top-10 size-36 rounded-full bg-primary/10 blur-2xl" />
                  <span aria-hidden className="absolute -bottom-12 -left-8 size-36 rounded-full bg-[#6b73ff]/20 blur-2xl" />
                  {b.logoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={b.logoUrl} alt="" className="relative max-h-20 max-w-[60%] object-contain drop-shadow-sm transition duration-300 group-hover:scale-105" />
                  ) : (
                    <span className="relative px-4 text-3xl font-extrabold italic tracking-tight text-primary dark:text-gold-light">{b.name.toUpperCase()}</span>
                  )}
                </span>
                <span className="flex flex-1 items-center justify-between gap-3 p-5">
                  <span className="min-w-0">
                    <span className="block text-xl font-extrabold leading-tight">{b.name}</span>
                    <span className="mt-1 flex items-center gap-1.5 text-sm text-muted-foreground"><Tag className="size-3.5" aria-hidden />{t('store.resultsCount', { count: counts[i] ?? 0 })}</span>
                  </span>
                  <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary transition group-hover:bg-primary group-hover:text-white dark:text-gold-light" aria-label={t('store.brandProducts')}>
                    <ArrowRight className="size-5" aria-hidden />
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}
