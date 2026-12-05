'use client';

import { AlertTriangle, Minus, Plus, Tag, Trash2, X } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { toast } from 'sonner';
import { useCartErrorMessage } from '@/components/product/add-to-cart-button';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/form';
import { Badge } from '@/components/ui/misc';
import { useCartActions } from '@/hooks/use-cart';
import { Link } from '@/i18n/navigation';
import type { CartData, CartLineData } from '@/lib/api-types';
import { cn, formatMoney } from '@/lib/utils';

/** One cart row with a quantity stepper. `onNavigate` lets the drawer close when a product link is followed. */
export function CartLine({ line, onNavigate, compact }: { line: CartLineData; onNavigate?: () => void; compact?: boolean }) {
  const t = useTranslations('cart');
  const locale = useLocale();
  const { setQuantity, remove } = useCartActions();
  const message = useCartErrorMessage();
  const busy = setQuantity.isPending || remove.isPending;
  const name = line.name ?? line.sku ?? '—';

  const change = (quantity: number) =>
    setQuantity.mutate({ variantId: line.variantId, quantity }, { onError: (e) => toast.error(message(e)) });

  const variant = line.variantName && line.variantName !== name ? line.variantName : null;
  return (
    <li className={cn(compact ? 'flex gap-3 py-4' : 'relative flex gap-4 rounded-2xl border border-border bg-card p-3 shadow-card transition-shadow hover:shadow-lg sm:gap-5 sm:p-4', line.unavailable && 'opacity-70')}>
      <Link href={line.productSlug ? `/product/${line.productSlug}` : '/store'} onClick={onNavigate} className={cn('shrink-0 overflow-hidden rounded-lg bg-muted', compact ? 'size-16' : 'size-24 rounded-xl sm:size-32')}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {line.imageUrl ? <img src={line.imageUrl} alt="" className="size-full object-cover" /> : null}
      </Link>
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <Link href={line.productSlug ? `/product/${line.productSlug}` : '/store'} onClick={onNavigate} className={cn('line-clamp-2 font-semibold hover:text-primary dark:hover:text-gold-light', compact ? 'text-sm' : 'text-sm sm:text-base')}>
              {name}
            </Link>
            {variant && <p className="text-xs text-muted-foreground">{variant}</p>}
          </div>
          <button type="button" onClick={() => remove.mutate(line.variantId)} disabled={busy} aria-label={t('remove', { name })} className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-promo">
            <Trash2 className="size-4" aria-hidden />
          </button>
        </div>

        {line.unavailable && <p className="mt-1 flex items-center gap-1 text-xs font-medium text-promo"><AlertTriangle className="size-3.5" aria-hidden />{t('unavailable')}</p>}
        {line.insufficientStock && <p className="mt-1 flex items-center gap-1 text-xs font-medium text-warning"><AlertTriangle className="size-3.5" aria-hidden />{t('insufficient', { count: line.maxPurchasable })}</p>}

        <div className={cn('flex items-center justify-between gap-2', compact ? 'mt-2' : 'mt-3 sm:mt-5')}>
          {!line.unavailable ? (
            <div className={cn('inline-flex items-center', compact ? 'rounded-lg border border-input' : 'rounded-full bg-muted p-0.5')}>
              <button type="button" disabled={busy || line.quantity <= 1} onClick={() => change(Math.max(1, Math.min(line.quantity - 1, line.maxPurchasable)))} aria-label={t('decrease', { name })} className={cn('flex size-8 items-center justify-center disabled:opacity-40', compact ? 'hover:bg-muted' : 'rounded-full hover:bg-card hover:shadow-sm')}>
                <Minus className="size-3.5" aria-hidden />
              </button>
              <span className="min-w-8 text-center text-sm font-semibold tabular-nums" aria-live="polite">{line.quantity}</span>
              <button type="button" disabled={busy || line.quantity >= line.maxPurchasable} onClick={() => change(line.quantity + 1)} aria-label={t('increase', { name })} className={cn('flex size-8 items-center justify-center disabled:opacity-40', compact ? 'hover:bg-muted' : 'rounded-full hover:bg-card hover:shadow-sm')}>
                <Plus className="size-3.5" aria-hidden />
              </button>
            </div>
          ) : <span />}
          <div className="text-right">
            <p className={cn('font-bold tabular-nums', compact ? 'text-sm' : 'text-base text-primary dark:text-gold-light sm:text-lg')}>{formatMoney(line.lineTotal, locale)}</p>
            {line.quantity > 1 && line.unitPrice != null && <p className="text-xs text-muted-foreground">{formatMoney(line.unitPrice, locale)} × {line.quantity}</p>}
            {line.flashSale && <Badge tone="promo" className="mt-0.5 text-[9px]">{t('flashPrice')}</Badge>}
          </div>
        </div>
      </div>
    </li>
  );
}

export function CouponForm({ cart }: { cart: CartData }) {
  const t = useTranslations('cart');
  const { applyCoupon, removeCoupon } = useCartActions();
  const message = useCartErrorMessage();
  const [code, setCode] = useState('');

  if (cart.coupon) {
    return (
      <div className="flex items-center justify-between gap-2 rounded-lg border border-success/40 bg-success/10 px-3 py-2 text-sm">
        <span className="flex items-center gap-2 font-medium text-success"><Tag className="size-4" aria-hidden />{t('couponApplied', { code: cart.coupon.code })}</span>
        <button type="button" onClick={() => removeCoupon.mutate()} aria-label={t('couponRemove')} className="rounded p-1 text-muted-foreground hover:text-foreground"><X className="size-4" aria-hidden /></button>
      </div>
    );
  }
  return (
    <form
      className="flex gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (!code.trim()) return;
        applyCoupon.mutate(code.trim(), { onSuccess: () => setCode(''), onError: (err) => toast.error(message(err)) });
      }}
    >
      <Input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder={t('couponPlaceholder')} aria-label={t('couponLabel')} maxLength={40} />
      <Button type="submit" variant="outline" loading={applyCoupon.isPending}>{t('couponApply')}</Button>
    </form>
  );
}

export function CartTotals({ cart, shipping }: { cart: CartData; shipping?: number | null }) {
  const c = useTranslations('common');
  const t = useTranslations('cart');
  const locale = useLocale();
  const row = 'flex items-center justify-between text-sm';
  return (
    <dl className="space-y-2">
      <div className={row}><dt className="text-muted-foreground">{c('subtotal')}</dt><dd className="font-medium tabular-nums">{formatMoney(cart.totals.subtotal, locale)}</dd></div>
      {cart.totals.discount > 0 && <div className={row}><dt className="text-muted-foreground">{c('discount')}{cart.totals.couponCode ? ` (${cart.totals.couponCode})` : ''}</dt><dd className="font-medium tabular-nums text-success">−{formatMoney(cart.totals.discount, locale)}</dd></div>}
      {shipping !== undefined && shipping !== null && <div className={row}><dt className="text-muted-foreground">{c('shipping')}</dt><dd className="font-medium tabular-nums">{shipping === 0 ? c('free') : formatMoney(shipping, locale)}</dd></div>}
      <div className="flex items-center justify-between border-t border-border pt-3">
        <dt className="font-semibold">{c('total')}</dt>
        <dd className="text-xl font-extrabold tabular-nums">{formatMoney(cart.totals.total + (shipping ?? 0), locale)}</dd>
      </div>
      {shipping === undefined && <p className="text-xs text-muted-foreground">{t('deliveryAtCheckout')}</p>}
    </dl>
  );
}
