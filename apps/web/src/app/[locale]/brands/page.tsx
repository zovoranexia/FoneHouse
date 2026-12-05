import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { apiGet } from '@/lib/api-server';
import type { BrandData } from '@/lib/api-types';
import type { Locale } from '@fonehaus/shared';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  return { title: (await getTranslations({ locale, namespace: 'nav' }))('brands') };
}

export default async function BrandsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations();
  const brands = (await apiGet<BrandData[]>('/brands', { locale: locale as Locale, revalidate: 120 })) ?? [];

  return (
    <div className="container-shop py-10">
      <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">{t.rich('store.brandsTitle', { gold: (c) => <span className="text-gold-gradient">{c}</span> })}</h1>
      <p className="mt-2 text-muted-foreground">{t('brandsPage.intro')}</p>
      <ul className="mt-8 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
        {brands.map((b) => (
          <li key={b.id}>
            <Link href={`/store?brand=${b.slug}`} className="group flex h-full flex-col items-center justify-center gap-3 rounded-xl border border-border bg-card px-4 py-8 text-center transition hover:-translate-y-0.5 hover:border-gold hover:shadow-card">
              {b.logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={b.logoUrl} alt="" className="h-12 object-contain" />
              ) : (
                <span className="text-2xl font-extrabold italic tracking-tight text-foreground/80">{b.name.toUpperCase()}</span>
              )}
              <span className="text-xs font-medium text-primary opacity-0 transition group-hover:opacity-100 dark:text-gold-light">{t('store.brandProducts')} →</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
