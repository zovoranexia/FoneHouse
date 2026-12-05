import { CheckCircle2, ImageOff, XCircle } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { Badge, Stars } from '@/components/ui/misc';
import { Link } from '@/i18n/navigation';
import type { ProductCardData } from '@/lib/api-types';
import { cn } from '@/lib/utils';
import { AddToCartButton } from './add-to-cart-button';
import { Price } from './price';
import { WishlistButton } from './wishlist-button';

export function ProductImage({ product, className }: { product: Pick<ProductCardData, 'image' | 'name'>; className?: string }) {
  if (!product.image) {
    return (
      <div className={cn('flex items-center justify-center bg-muted text-muted-foreground', className)}>
        <ImageOff className="size-8" aria-hidden />
      </div>
    );
  }
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={product.image.url} alt={product.image.alt || product.name} loading="lazy" decoding="async" className={cn('object-cover', className)} />;
}

export function StockLine({ inStock }: { inStock: boolean }) {
  const t = useTranslations('common');
  return inStock ? (
    <span className="inline-flex items-center gap-1 text-xs font-medium text-success">
      <CheckCircle2 className="size-3.5" aria-hidden />
      {t('inStock')}
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground">
      <XCircle className="size-3.5" aria-hidden />
      {t('outOfStock')}
    </span>
  );
}

function Ratings({ product }: { product: ProductCardData }) {
  const t = useTranslations('product');
  if (product.rating.count === 0 && product.rating.average === 0) return null;
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
      <Stars value={product.rating.average} label={t('ratingAria', { rating: product.rating.average.toFixed(1), count: product.rating.count })} />
      <span aria-hidden>({product.rating.count})</span>
    </span>
  );
}

function Badges({ product }: { product: ProductCardData }) {
  const t = useTranslations('common');
  return (
    <div className="absolute left-2 top-2 z-10 flex flex-col items-start gap-1">
      {product.discountPercent ? <Badge tone="promo">{t('off', { percent: product.discountPercent })}</Badge> : null}
      {product.badges.isNew && <Badge tone="solid">{t('new')}</Badge>}
      {product.badges.isHot && <Badge tone="promo">{t('hot')}</Badge>}
    </div>
  );
}

/** Compact grid card (the 5-column "Featured Products" row and the store listing). */
export function ProductCard({ product, className }: { product: ProductCardData; className?: string }) {
  return (
    <article className={cn('group relative flex flex-col overflow-hidden rounded-xl border border-border bg-card transition hover:border-gold/50 hover:shadow-card featured-card', className)}>
      <Badges product={product} />
      <WishlistButton productId={product.id} className="absolute right-2 top-2 z-10" />
      <Link href={`/product/${product.slug}`} className="block aspect-square overflow-hidden bg-muted/60">
        <ProductImage product={product} className="size-full transition duration-500 group-hover:scale-105" />
      </Link>
      <div className="flex flex-1 flex-col gap-1.5 p-3">
        <h3 className="line-clamp-2 min-h-10 text-sm font-semibold leading-5">
          <Link href={`/product/${product.slug}`} className="hover:text-primary dark:hover:text-gold-light">
            {product.name}
          </Link>
        </h3>
        <Ratings product={product} />
        <Price price={product.price} compareAt={product.compareAtPrice} size="md" />
        <StockLine inStock={product.inStock} />
        <div className="mt-auto pt-2">
          <AddToCartButton variantId={product.defaultVariantId} name={product.name} disabled={!product.inStock} size="sm" compact />
        </div>
      </div>
    </article>
  );
}

/** Large horizontal card (the two spotlight products on the home page). */
export function SpotlightCard({ product }: { product: ProductCardData }) {
  const t = useTranslations('common');
  return (
    <article className="featured-card relative grid gap-4 overflow-hidden rounded-2xl border border-border bg-card p-4 transition hover:border-gold/50 hover:shadow-card sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] sm:p-5">
      {product.discountPercent ? <Badge tone="promo" className="absolute left-4 top-4 z-10 px-3 py-1 text-xs">{t('off', { percent: product.discountPercent })}</Badge> : null}
      <WishlistButton productId={product.id} className="absolute right-3 top-3 z-10" />
      <Link href={`/product/${product.slug}`} className="relative flex aspect-square items-center justify-center" aria-hidden tabIndex={-1}>
        <span className="absolute inset-4 rounded-full bg-gold/15 dark:bg-gold/20" />
        <ProductImage product={product} className="relative size-full max-h-64 rounded-2xl object-contain p-3 drop-shadow-xl" />
      </Link>
      <div className="flex flex-col justify-center gap-2">
        <h3 className="text-lg font-bold leading-snug">
          <Link href={`/product/${product.slug}`} className="hover:text-primary dark:hover:text-gold-light">{product.name}</Link>
        </h3>
        <p className="line-clamp-3 text-sm text-muted-foreground">{product.shortDescription}</p>
        <Ratings product={product} />
        <Price price={product.price} compareAt={product.compareAtPrice} size="lg" />
        <StockLine inStock={product.inStock} />
        <AddToCartButton variantId={product.defaultVariantId} name={product.name} disabled={!product.inStock} size="lg" className="mt-2" />
      </div>
    </article>
  );
}
