import { getTranslations, setRequestLocale } from 'next-intl/server';
import { BrandStrip } from '@/components/home/brand-strip';
import { CategoryGrid } from '@/components/home/category-grid';
import { FeaturedProducts } from '@/components/home/featured-products';
import { FlashSaleBanner } from '@/components/home/flash-sale-banner';
import { HeroSlider } from '@/components/home/hero-slider';
import { PromoCards } from '@/components/home/promo-cards';
import { TrustStrip } from '@/components/home/trust-strip';
import { ProductCard } from '@/components/product/product-card';
import { SectionTitle } from '@/components/common/section-title';
import { apiGet } from '@/lib/api-server';
import type { BrandData, CategoryData, FlashSaleResponse, HeroSlideData, Paginated, ProductCardData, PublicSettings } from '@/lib/api-types';
import { HOME_PILL_SLUGS } from '@/lib/site';
import type { Locale } from '@fonehaus/shared';

export default async function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const l = locale as Locale;
  const t = await getTranslations('home');

  const [slides, homeCategories, tree, flash, featured, fresh, settings, brands] = await Promise.all([
    apiGet<HeroSlideData[]>('/hero-slides', { locale: l, revalidate: 30 }),
    apiGet<Array<Omit<CategoryData, 'children'>>>('/categories?home=true', { locale: l, revalidate: 60 }),
    apiGet<CategoryData[]>('/categories', { locale: l, revalidate: 60 }),
    apiGet<FlashSaleResponse>('/flash-sales/active', { locale: l, revalidate: 15 }),
    apiGet<Paginated<ProductCardData>>('/products?featured=true&limit=12&sort=popular', { locale: l, revalidate: 30 }),
    apiGet<Paginated<ProductCardData>>('/products?newArrival=true&limit=5&sort=newest', { locale: l, revalidate: 60 }),
    apiGet<PublicSettings>('/settings/public', { revalidate: 120 }),
    apiGet<BrandData[]>('/brands', { locale: l, revalidate: 120 }),
  ]);

  const pills = HOME_PILL_SLUGS.flatMap((slug) => {
    const found = tree?.find((c) => c.slug === slug);
    return found ? [{ slug: found.slug, name: found.name }] : [];
  });
  const apiDown = slides === null && tree === null && featured === null;

  return (
    <>
      {apiDown && <p className="container-shop py-10 text-center text-muted-foreground" role="alert">{t('apiDown')}</p>}
      <HeroSlider slides={slides ?? []} />
      <TrustStrip freeShippingFrom={settings?.['shipping.config']?.defaultFreeShippingThreshold} />
      <CategoryGrid categories={homeCategories ?? []} />
      <FeaturedProducts initial={featured?.items ?? []} pills={pills} />
      <PromoCards tree={tree ?? []} />
      <FlashSaleBanner data={flash} />
      {fresh && fresh.items.length > 0 && (
        <section className="container-shop pb-6">
          <SectionTitle className="mb-5">{t.rich('newTitle', { gold: (c) => <span className="text-gold-gradient">{c}</span> })}</SectionTitle>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {fresh.items.map((p) => <ProductCard key={p.id} product={p} />)}
          </div>
        </section>
      )}
      <BrandStrip brands={brands ?? []} />
    </>
  );
}
