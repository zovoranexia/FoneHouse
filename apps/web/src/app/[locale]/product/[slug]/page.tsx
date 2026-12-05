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

  return (
    <div className="container-shop py-6 sm:py-8">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />

      <nav aria-label="Breadcrumb" className="mb-5 flex flex-wrap items-center gap-1.5 text-sm text-muted-foreground">
        <Link href="/" className="hover:text-foreground">{t('nav.home')}</Link>
        <ChevronRight className="size-3.5" aria-hidden />
        <Link href="/store" className="hover:text-foreground">{t('nav.store')}</Link>
        <ChevronRight className="size-3.5" aria-hidden />
        <Link href={`/store?category=${product.category.slug}`} className="hover:text-foreground">{product.category.name}</Link>
        <ChevronRight className="size-3.5" aria-hidden />
        <span className="line-clamp-1 text-foreground" aria-current="page">{product.name}</span>
      </nav>

      <ProductDetail product={product} serverTime={flash?.serverTime ?? new Date().toISOString()} freeShippingFrom={settings?.['shipping.config']?.defaultFreeShippingThreshold} />

      <div className="mt-14 grid gap-12">
        <section aria-labelledby="desc-title">
          <h2 id="desc-title" className="mb-4 text-2xl font-extrabold">{t('product.description')}</h2>
          <p className="max-w-3xl whitespace-pre-line leading-relaxed text-muted-foreground">{product.description}</p>
        </section>

        {product.specs.length > 0 && (
          <section aria-labelledby="specs-title">
            <h2 id="specs-title" className="mb-4 text-2xl font-extrabold">{t('product.specifications')}</h2>
            <dl className="max-w-3xl divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
              {product.specs.map((s, i) => (
                <div key={i} className="grid gap-1 px-4 py-3 text-sm sm:grid-cols-[220px_1fr] sm:gap-4">
                  <dt className="font-semibold">{s.label}</dt>
                  <dd className="text-muted-foreground">{s.value}</dd>
                </div>
              ))}
            </dl>
          </section>
        )}

        <Reviews slug={product.slug} />

        {product.related.length > 0 && (
          <section aria-labelledby="rel-title">
            <h2 id="rel-title" className="mb-5 text-2xl font-extrabold">{t('product.related')}</h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {product.related.map((p) => <ProductCard key={p.id} product={p} />)}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
