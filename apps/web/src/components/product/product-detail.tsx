'use client';

import { BadgeCheck, ChevronLeft, ChevronRight, Minus, Plus, ShieldCheck, Truck, Wallet, Zap } from 'lucide-react';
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
  const current = Math.min(imageIndex, Math.max(0, images.length - 1));
  const image = images[current];
  const step = (d: number) => setImageIndex((current + d + images.length) % images.length);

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
  const saving = compare != null && price != null && compare > price ? compare - price : 0;

  const trust = [
    { Icon: Truck, title: t('delivery'), text: `${t('deliveryNote', { amount: formatMoney(freeShippingFrom ?? 50, locale) })}. ${t('pickupNote')}.` },
    { Icon: BadgeCheck, title: t('genuine'), text: t('genuineText') },
    { Icon: ShieldCheck, title: t('warrantyShort'), text: t('warrantyText') },
    { Icon: Wallet, title: t('securePay'), text: t('securePayText') },
  ];

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.08fr)_minmax(0,1fr)] lg:gap-10">
      {/* Gallery */}
      <div className="lg:sticky lg:top-32">
        <div className="group relative overflow-hidden rounded-3xl border border-border bg-[radial-gradient(circle_at_50%_38%,#ffffff_0%,#eef0ff_62%,#dfe3ff_100%)] shadow-card dark:bg-[radial-gradient(circle_at_50%_38%,#1c2150_0%,#12163a_70%,#0c1030_100%)]">
          <span aria-hidden className="pointer-events-none absolute -right-20 -top-20 size-64 rounded-full bg-primary/10 blur-3xl" />
          <span aria-hidden className="pointer-events-none absolute -bottom-24 -left-16 size-64 rounded-full bg-[#6b73ff]/15 blur-3xl" />
          {percent ? <Badge tone="promo" className="absolute left-4 top-4 z-10 px-3 py-1 text-xs shadow-sm">{c('off', { percent })}</Badge> : null}
          {product.badges.isNew && !percent && <Badge tone="solid" className="absolute left-4 top-4 z-10 px-3 py-1 text-xs shadow-sm">{c('new')}</Badge>}
          {image ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={image.url} alt={image.alt} className="relative aspect-square w-full object-contain" fetchPriority="high" />
          ) : (
            <div className="aspect-square" />
          )}
          {images.length > 1 && (
            <>
              <button type="button" onClick={() => step(-1)} aria-label={t('previousImage')} className="absolute left-3 top-1/2 flex size-10 -translate-y-1/2 items-center justify-center rounded-full border border-border bg-card/90 text-foreground shadow-sm backdrop-blur transition hover:bg-card hover:text-primary lg:opacity-0 lg:group-hover:opacity-100 lg:focus-visible:opacity-100">
                <ChevronLeft className="size-5" aria-hidden />
              </button>
              <button type="button" onClick={() => step(1)} aria-label={t('nextImage')} className="absolute right-3 top-1/2 flex size-10 -translate-y-1/2 items-center justify-center rounded-full border border-border bg-card/90 text-foreground shadow-sm backdrop-blur transition hover:bg-card hover:text-primary lg:opacity-0 lg:group-hover:opacity-100 lg:focus-visible:opacity-100">
                <ChevronRight className="size-5" aria-hidden />
              </button>
              <p className="absolute bottom-3 right-4 rounded-full bg-black/45 px-2.5 py-0.5 text-xs font-semibold tabular-nums text-white backdrop-blur" aria-hidden>{current + 1} / {images.length}</p>
            </>
          )}
        </div>
        {images.length > 1 && (
          <ul className="mt-3 flex gap-2.5 overflow-x-auto pb-1" aria-label={t('gallery')}>
            {images.map((img, i) => (
              <li key={img.id}>
                <button type="button" onClick={() => setImageIndex(i)} aria-label={t('showImage', { n: i + 1 })} aria-current={i === current} className={cn('size-16 shrink-0 overflow-hidden rounded-xl border-2 bg-card shadow-sm transition sm:size-20', i === current ? 'border-primary ring-2 ring-primary/20' : 'border-border opacity-75 hover:border-primary/50 hover:opacity-100')}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={img.url} alt="" className="size-full object-cover" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Purchase panel */}
      <div className="rounded-3xl border border-border bg-card p-5 shadow-card sm:p-7">
        <div className="flex flex-wrap items-center gap-2">
          {product.brand && <span className="rounded-full bg-primary/10 px-3 py-1 text-xs font-bold uppercase tracking-wider text-primary dark:text-gold-light">{product.brand.name}</span>}
          {product.badges.isNew && <Badge tone="solid">{c('new')}</Badge>}
          {product.badges.isHot && <Badge tone="promo">{c('hot')}</Badge>}
        </div>
        <h1 className="mt-3 text-3xl font-extrabold leading-tight tracking-tight sm:text-[2.1rem]">{product.name}</h1>
        {product.rating.count > 0 && (
          <a href="#reviews" className="mt-2 inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
            <Stars value={product.rating.average} size={16} label={t('ratingAria', { rating: product.rating.average.toFixed(1), count: product.rating.count })} />
            <span className="font-semibold text-foreground">{product.rating.average.toFixed(1)}</span> {t('reviewsCount', { count: product.rating.count })}
          </a>
        )}
        <p className="mt-3 leading-relaxed text-muted-foreground">{product.shortDescription}</p>

        {/* Price block */}
        <div className="mt-5 overflow-hidden rounded-2xl bg-primary/[0.06] ring-1 ring-primary/10">
          <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2 px-5 py-4">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <span className="text-4xl font-extrabold tabular-nums tracking-tight text-primary dark:text-gold-light">{formatMoney(price, locale)}</span>
              {saving > 0 && <s className="text-base tabular-nums text-muted-foreground" aria-hidden>{formatMoney(compare, locale)}</s>}
              {saving > 0 && <span className="sr-only">{formatMoney(compare, locale)}</span>}
            </div>
            {percent ? <Badge tone="promo" className="px-3 py-1 text-xs">{c('off', { percent })}</Badge> : null}
          </div>
          {saving > 0 && <p className="border-t border-primary/10 bg-success/10 px-5 py-2 text-sm font-semibold text-success">{t('youSave', { amount: formatMoney(saving, locale) })}</p>}
          {flash && (
            <div className="flex flex-wrap items-center gap-3 border-t border-primary/10 bg-[linear-gradient(120deg,#080c3d,#1d2399)] px-5 py-3 text-sm text-white">
              <Zap className="size-4 fill-[#aab0ff] text-[#aab0ff]" aria-hidden />
              <span className="font-semibold">{t('flashEndsIn')}</span>
              <Countdown tone="inline" endsAt={flash.endsAt} serverTime={serverTime} className="text-base text-white" />
            </div>
          )}
        </div>

        {showVariants && (
          <fieldset className="mt-6">
            <legend className="mb-2.5 text-sm font-semibold">{t('option')}: <span className="font-normal text-muted-foreground">{variant?.name}</span></legend>
            <div className="flex flex-wrap gap-2.5">
              {product.variants.map((v) => {
                const selected = v.id === variant?.id;
                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => chooseVariant(v)}
                    aria-pressed={selected}
                    disabled={!v.inStock}
                    className={cn('inline-flex items-center gap-2 rounded-xl border-2 px-4 py-2.5 text-sm font-semibold transition', selected ? 'border-primary bg-primary/10 text-primary shadow-sm dark:text-gold-light' : 'border-border hover:border-primary/50', !v.inStock && 'cursor-not-allowed opacity-45 line-through')}
                  >
                    {v.attributes.colorHex && <span className="size-4 rounded-full border border-black/20" style={{ background: v.attributes.colorHex }} aria-hidden />}
                    {v.name || v.sku}
                  </button>
                );
              })}
            </div>
          </fieldset>
        )}

        {/* Buy box */}
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <div className="inline-flex items-center rounded-xl border-2 border-border bg-background" role="group" aria-label={t('quantity')}>
            <button type="button" onClick={() => setQty((q) => Math.max(1, q - 1))} disabled={qty <= 1} aria-label="−" className="flex size-12 items-center justify-center rounded-l-xl hover:bg-muted disabled:opacity-40"><Minus className="size-4" aria-hidden /></button>
            <output className="min-w-10 text-center text-base font-bold tabular-nums" aria-live="polite">{qty}</output>
            <button type="button" onClick={() => setQty((q) => Math.min(max, q + 1))} disabled={qty >= max} aria-label="+" className="flex size-12 items-center justify-center rounded-r-xl hover:bg-muted disabled:opacity-40"><Plus className="size-4" aria-hidden /></button>
          </div>
          <div className="flex min-w-48 flex-1 gap-2.5">
            <AddToCartButton variantId={variant?.id ?? null} name={product.name} quantity={qty} disabled={!inStock} size="lg" className="h-12" />
            <WishlistButton productId={product.id} className="size-12 shrink-0 rounded-xl border-2" />
          </div>
        </div>
        <Button variant="outline" size="lg" className="mt-3 h-12 w-full border-2 border-primary text-primary hover:bg-primary hover:text-primary-foreground dark:text-gold-light" disabled={!inStock} loading={add.isPending} onClick={buyNow}>{t('buyNow')}</Button>

        <p className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
          {inStock ? (
            variant?.lowStock ? (
              <span className="inline-flex items-center gap-1.5 font-semibold text-warning"><span className="size-2 rounded-full bg-warning" aria-hidden />{c('lowStock', { count: variant.maxPurchasable })}</span>
            ) : (
              <span className="inline-flex items-center gap-1.5 font-semibold text-success"><span className="size-2 rounded-full bg-success" aria-hidden />{c('inStock')}</span>
            )
          ) : (
            <span className="font-semibold">{c('outOfStock')}</span>
          )}
          {inStock && max < 20 && <span>· {t('maxPerOrder', { max })}</span>}
          {variant && <span>· {t('sku')}: {variant.sku}</span>}
        </p>

        {/* Trust points */}
        <ul className="mt-6 grid gap-3 border-t border-dashed border-border pt-6 sm:grid-cols-2">
          {trust.map(({ Icon, title, text }) => (
            <li key={title} className="flex items-start gap-3 rounded-2xl bg-muted/50 p-3.5">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary dark:text-gold-light"><Icon className="size-[18px]" aria-hidden /></span>
              <span className="min-w-0 text-sm">
                <span className="block font-semibold leading-tight">{title}</span>
                <span className="mt-0.5 block text-xs leading-snug text-muted-foreground">{text}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
