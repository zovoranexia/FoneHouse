import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { ChevronRight } from 'lucide-react';
import { ProductCard } from '@/components/product/product-card';
import { ProductDetail } from '@/components/product/product-detail';
import { Reviews } from '@/components/product/reviews';
import { Link } from '@/i18n/navigation';
import { apiGet } from '@/lib/api-server';
import type { FlashSaleResponse, ProductDetailData, PublicSettings } from '@/lib/api-types';
import { SITE_URL } from '@/lib/utils';
import type { Locale } from '@fonehaus/shared';

type Props = { params: Promise<{ locale: string; slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, slug } = await params;
  const p = await apiGet<ProductDetailData>(`/products/${slug}`, { locale: locale as Locale, revalidate: 30 });
  if (!p) return {};
  const title = p.seo?.title || p.name;
  const description = p.seo?.description || p.shortDescription;
  const image = p.images[0]?.url;
  return { title, description, openGraph: { title, description, type: 'website', images: image ? [{ url: image.startsWith('http') ? image : `${SITE_URL}${image}` }] : undefined } };
}

export default async function ProductPage({ params }: Props) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const l = locale as Locale;
  const t = await getTranslations();

  const [product, flash, settings] = await Promise.all([
    apiGet<ProductDetailData>(`/products/${slug}`, { locale: l, revalidate: 15, strict: true }),
    apiGet<FlashSaleResponse>('/flash-sales/active', { locale: l, revalidate: 15 }),
    apiGet<PublicSettings>('/settings/public', { revalidate: 120 }),
  ]);
  if (!product) notFound();

  // Structured data so search engines can show price, availability and rating.
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.name,
    description: product.shortDescription,
    sku: product.variants[0]?.sku,
    brand: product.brand ? { '@type': 'Brand', name: product.brand.name } : undefined,
    image: product.images.map((i) => (i.url.startsWith('http') ? i.url : `${SITE_URL}${i.url}`)),
    ...(product.rating.count > 0 ? { aggregateRating: { '@type': 'AggregateRating', ratingValue: product.rating.average, reviewCount: product.rating.count } } : {}),
    offers: { '@type': 'Offer', priceCurrency: 'USD', price: product.price, availability: product.inStock ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock', url: `${SITE_URL}/product/${product.slug}` },
  };

  const anchor = 'rounded-full px-4 py-2 text-sm font-semibold text-muted-foreground transition hover:bg-primary/10 hover:text-primary dark:hover:text-gold-light';
  return (
    <div>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />

      <div className="bg-[linear-gradient(180deg,rgba(33,39,176,0.07),transparent)]">
        <div className="container-shop pb-10 pt-5 sm:pt-6">
          <nav aria-label="Breadcrumb" className="mb-5 flex flex-wrap items-center gap-1.5 text-sm text-muted-foreground">
            <Link href="/" className="hover:text-foreground">{t('nav.home')}</Link>
            <ChevronRight className="size-3.5" aria-hidden />
            <Link href="/store" className="hover:text-foreground">{t('nav.store')}</Link>
            <ChevronRight className="size-3.5" aria-hidden />
            <Link href={`/store?category=${product.category.slug}`} className="hover:text-foreground">{product.category.name}</Link>
            <ChevronRight className="size-3.5" aria-hidden />
            <span className="line-clamp-1 font-medium text-foreground" aria-current="page">{product.name}</span>
          </nav>

          <ProductDetail product={product} serverTime={flash?.serverTime ?? new Date().toISOString()} freeShippingFrom={settings?.['shipping.config']?.defaultFreeShippingThreshold} />
        </div>
      </div>

      <div className="container-shop pb-6">
        <nav aria-label={t('product.details')} className="z-20 -mt-2 lg:sticky lg:top-32 flex gap-1 overflow-x-auto rounded-full border border-border bg-card/95 p-1.5 shadow-card backdrop-blur sm:justify-center">
          <a href="#desc" className={anchor}>{t('product.description')}</a>
          {product.specs.length > 0 && <a href="#specs" className={anchor}>{t('product.specifications')}</a>}
          <a href="#reviews" className={anchor}>{t('product.reviews')}</a>
        </nav>

        <div className="mt-10 grid gap-12">
          <section id="desc" className="scroll-mt-40" aria-labelledby="desc-title">
            <h2 id="desc-title" className="mb-5 flex items-center gap-3 text-2xl font-extrabold"><span aria-hidden className="h-7 w-1.5 rounded-full bg-[linear-gradient(180deg,#4b53f0,#1d2399)]" />{t('product.description')}</h2>
            <div className="rounded-3xl border border-border bg-card p-6 shadow-card sm:p-8">
              <p className="max-w-3xl whitespace-pre-line leading-relaxed text-muted-foreground">{product.description}</p>
            </div>
          </section>

          {product.specs.length > 0 && (
            <section id="specs" className="scroll-mt-40" aria-labelledby="specs-title">
              <h2 id="specs-title" className="mb-5 flex items-center gap-3 text-2xl font-extrabold"><span aria-hidden className="h-7 w-1.5 rounded-full bg-[linear-gradient(180deg,#4b53f0,#1d2399)]" />{t('product.specifications')}</h2>
              <dl className="grid overflow-hidden rounded-3xl border border-border bg-card shadow-card md:grid-cols-2">
                {product.specs.map((s, i) => (
                  <div key={i} className="grid gap-1 border-b border-border px-5 py-4 text-sm last:border-b-0 sm:grid-cols-[150px_1fr] sm:gap-4 md:[&:nth-last-child(2):nth-child(odd)]:border-b-0 md:odd:border-r">
                    <dt className="font-semibold text-primary dark:text-gold-light">{s.label}</dt>
                    <dd className="text-foreground/80">{s.value}</dd>
                  </div>
                ))}
              </dl>
            </section>
          )}

          <Reviews slug={product.slug} />

          {product.related.length > 0 && (
            <section aria-labelledby="rel-title">
              <h2 id="rel-title" className="mb-5 flex items-center gap-3 text-2xl font-extrabold"><span aria-hidden className="h-7 w-1.5 rounded-full bg-[linear-gradient(180deg,#4b53f0,#1d2399)]" />{t('product.related')}</h2>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                {product.related.map((p) => <ProductCard key={p.id} product={p} />)}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
