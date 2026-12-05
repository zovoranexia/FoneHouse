'use client';

import { Minus, Plus, Truck, Zap } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';
import { Countdown } from '@/components/home/countdown';
import { Badge, Stars } from '@/components/ui/misc';
import { Button } from '@/components/ui/button';
import { useCartActions } from '@/hooks/use-cart';
import { useRouter } from '@/i18n/navigation';
import type { ProductDetailData, VariantData } from '@/lib/api-types';
import { cn, formatMoney } from '@/lib/utils';
import { toast } from 'sonner';
import { AddToCartButton, useCartErrorMessage } from './add-to-cart-button';
import { Price } from './price';
import { WishlistButton } from './wishlist-button';

/** Image gallery + purchase panel. The selected variant drives price, stock, quantity limit and the featured image. */
export function ProductDetail({ product, serverTime, freeShippingFrom }: { product: ProductDetailData; serverTime: string; freeShippingFrom?: number }) {
  const t = useTranslations('product');
  const c = useTranslations('common');
  const locale = useLocale();
  const router = useRouter();
  const { add } = useCartActions();
  const message = useCartErrorMessage();

  const initial = product.variants.find((v) => v.isDefault && v.inStock) ?? product.variants.find((v) => v.inStock) ?? product.variants[0];
  const [variant, setVariant] = useState<VariantData | undefined>(initial);
  const [qty, setQty] = useState(1);

  // Variant-specific photos come first when that variant is selected.
  const images = useMemo(() => {
    const own = product.images.filter((i) => i.variantId && i.variantId === variant?.id);
    const rest = product.images.filter((i) => !own.includes(i));
    return [...own, ...rest];
  }, [product.images, variant?.id]);
  const [imageIndex, setImageIndex] = useState(0);
  const image = images[Math.min(imageIndex, images.length - 1)];

  const max = Math.max(1, variant?.maxPurchasable ?? 1);
  const chooseVariant = (v: VariantData) => {
    setVariant(v);
    setQty((q) => Math.min(q, Math.max(1, v.maxPurchasable)));
    setImageIndex(0);
  };

  const buyNow = () => {
    if (!variant) return;
    add.mutate({ variantId: variant.id, quantity: qty }, { onSuccess: () => router.push('/checkout'), onError: (e) => toast.error(message(e)) });
  };

  const showVariants = product.variants.length > 1;
  const price = variant?.price ?? product.price;
  const compare = variant?.compareAtPrice ?? product.compareAtPrice;
  const percent = variant?.discountPercent ?? product.discountPercent;
  const flash = variant?.flashSale ?? product.flashSale;
  const inStock = variant ? variant.inStock : product.inStock;

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:gap-12">
      {/* Gallery */}
      <div className="lg:sticky lg:top-32 lg:self-start">
        <div className="relative overflow-hidden rounded-2xl border border-border bg-muted/50">
          {percent ? <Badge tone="promo" className="absolute left-3 top-3 z-10 px-3 py-1 text-xs">{c('off', { percent })}</Badge> : null}
          {image ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={image.url} alt={image.alt} className="aspect-square w-full object-contain p-4" fetchPriority="high" />
          ) : (
            <div className="aspect-square" />
          )}
        </div>
        {images.length > 1 && (
          <ul className="mt-3 flex gap-2 overflow-x-auto pb-1" aria-label={t('gallery')}>
            {images.map((img, i) => (
              <li key={img.id}>
                <button type="button" onClick={() => setImageIndex(i)} aria-label={t('showImage', { n: i + 1 })} aria-current={i === imageIndex} className={cn('size-16 shrink-0 overflow-hidden rounded-lg border-2 bg-muted/50 transition sm:size-20', i === imageIndex ? 'border-gold' : 'border-transparent hover:border-gold/50')}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={img.url} alt="" className="size-full object-cover" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Purchase panel */}
      <div>
        <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          {product.brand && <span className="font-semibold uppercase tracking-wider text-gold-deep dark:text-gold-light">{product.brand.name}</span>}
          {product.badges.isNew && <Badge tone="solid">{c('new')}</Badge>}
          {product.badges.isHot && <Badge tone="promo">{c('hot')}</Badge>}
        </div>
        <h1 className="mt-2 text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl">{product.name}</h1>
        {product.rating.count > 0 && (
          <a href="#reviews" className="mt-2 inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
            <Stars value={product.rating.average} size={16} label={t('ratingAria', { rating: product.rating.average.toFixed(1), count: product.rating.count })} />
            {product.rating.average.toFixed(1)} {t('reviewsCount', { count: product.rating.count })}
          </a>
        )}
        <p className="mt-4 text-muted-foreground">{product.shortDescription}</p>

        <div className="mt-5 flex flex-wrap items-end gap-3">
          <Price price={price} compareAt={compare} size="xl" />
          {percent ? <Badge tone="promo">{c('off', { percent })}</Badge> : null}
        </div>

        {flash && (
          <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-gold/40 bg-gold/10 px-4 py-3 text-sm">
            <Zap className="size-4 fill-gold text-gold" aria-hidden />
            <span className="font-semibold">{t('flashEndsIn')}</span>
            <Countdown tone="inline" endsAt={flash.endsAt} serverTime={serverTime} className="text-base text-primary dark:text-gold-light" />
          </div>
        )}

        {showVariants && (
          <fieldset className="mt-6">
            <legend className="mb-2 text-sm font-semibold">{t('option')}: <span className="font-normal text-muted-foreground">{variant?.name}</span></legend>
            <div className="flex flex-wrap gap-2">
              {product.variants.map((v) => {
                const selected = v.id === variant?.id;
                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => chooseVariant(v)}
                    aria-pressed={selected}
                    disabled={!v.inStock}
                    className={cn('inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium transition', selected ? 'border-gold bg-gold/15 ring-1 ring-gold' : 'border-input hover:border-gold/60', !v.inStock && 'cursor-not-allowed opacity-45 line-through')}
                  >
                    {v.attributes.colorHex && <span className="size-4 rounded-full border border-black/20" style={{ background: v.attributes.colorHex }} aria-hidden />}
                    {v.name || v.sku}
                  </button>
                );
              })}
            </div>
          </fieldset>
        )}

        <div className="mt-6 flex flex-wrap items-center gap-3">
          <div className="inline-flex items-center rounded-lg border border-input" role="group" aria-label={t('addToCart')}>
            <button type="button" onClick={() => setQty((q) => Math.max(1, q - 1))} disabled={qty <= 1} aria-label="−" className="flex size-11 items-center justify-center hover:bg-muted disabled:opacity-40"><Minus className="size-4" aria-hidden /></button>
            <output className="min-w-10 text-center text-base font-semibold tabular-nums" aria-live="polite">{qty}</output>
            <button type="button" onClick={() => setQty((q) => Math.min(max, q + 1))} disabled={qty >= max} aria-label="+" className="flex size-11 items-center justify-center hover:bg-muted disabled:opacity-40"><Plus className="size-4" aria-hidden /></button>
          </div>
          <div className="flex min-w-48 flex-1 gap-2">
            <AddToCartButton variantId={variant?.id ?? null} name={product.name} quantity={qty} disabled={!inStock} size="lg" />
            <WishlistButton productId={product.id} className="size-12 shrink-0" />
          </div>
        </div>
        <Button variant="outline" size="lg" className="mt-3 w-full" disabled={!inStock} loading={add.isPending} onClick={buyNow}>{t('buyNow')}</Button>

        <p className="mt-3 text-xs text-muted-foreground">
          {inStock ? (variant?.lowStock ? <span className="font-semibold text-warning">{c('lowStock', { count: variant.maxPurchasable })}</span> : <span className="font-semibold text-success">{c('inStock')}</span>) : <span className="font-semibold">{c('outOfStock')}</span>}
          {inStock && max < 20 && <> · {t('maxPerOrder', { max })}</>}
          {variant && <> · {t('sku')}: {variant.sku}</>}
        </p>

        <ul className="mt-6 space-y-2 rounded-xl border border-border bg-card p-4 text-sm">
          <li className="flex items-start gap-3"><Truck className="mt-0.5 size-4 shrink-0 text-gold" aria-hidden /><span>{t('deliveryNote', { amount: formatMoney(freeShippingFrom ?? 50, locale) })}. {t('pickupNote')}.</span></li>
        </ul>
      </div>
    </div>
  );
}
