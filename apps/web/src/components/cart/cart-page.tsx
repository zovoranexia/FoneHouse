'use client';

import { ArrowLeft, ArrowRight, ShieldCheck, ShoppingBag, Truck } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/misc';
import { useCart } from '@/hooks/use-cart';
import { Link } from '@/i18n/navigation';
import { formatMoney } from '@/lib/utils';
import { CartLine, CouponForm } from './cart-parts';

export function CartPage({ freeDeliveryFrom = 50 }: { freeDeliveryFrom?: number }) {
  const t = useTranslations('cart');
  const c = useTranslations('common');
  const co = useTranslations('checkout');
  const locale = useLocale();
  const { data: cart, isLoading } = useCart();

  if (isLoading || !cart) {
    return <div className="container-shop grid gap-8 py-10 lg:grid-cols-[1fr_380px]"><div className="space-y-4"><Skeleton className="h-32" /><Skeleton className="h-32" /></div><Skeleton className="h-80" /></div>;
  }
  if (cart.items.length === 0) {
    return (
      <div className="container-shop flex min-h-[55vh] items-center justify-center py-16">
        <div className="relative w-full max-w-lg overflow-hidden rounded-3xl border border-border bg-card px-6 py-14 text-center shadow-card">
          <span aria-hidden className="pointer-events-none absolute -right-16 -top-16 size-56 rounded-full bg-primary/10 blur-3xl" />
          <span aria-hidden className="pointer-events-none absolute -bottom-20 -left-16 size-56 rounded-full bg-[#6b73ff]/15 blur-3xl" />
          <span className="relative mx-auto flex size-28 items-center justify-center rounded-full bg-primary/5 ring-1 ring-primary/15">
            <span className="flex size-20 items-center justify-center rounded-full bg-primary/10 ring-1 ring-primary/20">
              <ShoppingBag className="size-9 text-primary dark:text-gold-light" aria-hidden />
            </span>
          </span>
          <h1 className="relative mt-6 text-3xl font-extrabold tracking-tight">{t('empty')}</h1>
          <p className="relative mx-auto mt-2 max-w-sm text-muted-foreground">{t('emptyText')}</p>
          <Button asChild size="lg" className="relative mt-7 h-12 px-8"><Link href="/store">{t('continueShopping')}<ArrowRight aria-hidden /></Link></Button>
        </div>
      </div>
    );
  }

  const blocked = cart.items.some((i) => i.unavailable || i.insufficientStock);
  const remaining = Math.max(0, freeDeliveryFrom - cart.totals.total);
  const progress = Math.min(100, Math.round((cart.totals.total / freeDeliveryFrom) * 100));
  const row = 'flex items-center justify-between text-sm';
  return (
    <>
      <section className="relative overflow-hidden bg-[linear-gradient(120deg,#080c3d,#1d2399)] text-white">
        <span aria-hidden className="pointer-events-none absolute -left-24 -top-24 size-72 rounded-full bg-white/10 blur-3xl" />
        <span aria-hidden className="pointer-events-none absolute -bottom-32 right-0 size-96 rounded-full bg-[#6b73ff]/30 blur-3xl" />
        <div className="container-shop relative flex flex-wrap items-end justify-between gap-3 pb-16 pt-8 sm:pb-20 sm:pt-10">
          <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">{t('title')}</h1>
          <p className="flex items-center gap-2 rounded-full bg-white/10 px-3.5 py-1.5 text-sm font-semibold ring-1 ring-white/20"><ShoppingBag className="size-4 text-[#aab0ff]" aria-hidden />{t('items', { count: cart.itemCount })}</p>
        </div>
      </section>

      <div className="container-shop relative z-10 -mt-8 pb-16 sm:-mt-10">
        <div className="grid items-start gap-6 lg:grid-cols-[1fr_380px] lg:gap-8">
          <div>
            <ul className="space-y-3">{cart.items.map((line) => <CartLine key={line.variantId} line={line} />)}</ul>
            <Button asChild variant="ghost" className="mt-4"><Link href="/store"><ArrowLeft aria-hidden />{t('continueShopping')}</Link></Button>
          </div>

          <aside className="overflow-hidden rounded-3xl border border-border bg-card shadow-card lg:sticky lg:top-32">
            <div className="bg-primary/[0.06] px-5 py-4">
              <p className="flex items-center gap-2.5 text-sm font-semibold">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary dark:text-gold-light"><Truck className="size-4" aria-hidden /></span>
                {remaining > 0 ? t('freeDeliveryProgress', { amount: formatMoney(remaining, locale) }) : t('freeDeliveryUnlocked')}
              </p>
              <div className="mt-3 h-2 overflow-hidden rounded-full bg-primary/10" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress}>
                <div className="h-full rounded-full bg-[linear-gradient(90deg,#4b53f0,#1d2399)] transition-all duration-500" style={{ width: `${progress}%` }} />
              </div>
            </div>
            <div className="space-y-4 p-5">
              <CouponForm cart={cart} />
              {cart.couponError && <p role="status" className="text-xs text-warning">{t('couponDropped', { reason: cart.couponError })}</p>}
              <dl className="space-y-2.5 border-t border-dashed border-border pt-4">
                <div className={row}><dt className="text-muted-foreground">{c('subtotal')}</dt><dd className="font-medium tabular-nums">{formatMoney(cart.totals.subtotal, locale)}</dd></div>
                {cart.totals.discount > 0 && <div className={row}><dt className="text-muted-foreground">{c('discount')}{cart.totals.couponCode ? ` (${cart.totals.couponCode})` : ''}</dt><dd className="font-medium tabular-nums text-success">−{formatMoney(cart.totals.discount, locale)}</dd></div>}
                <div className="!mt-4 flex items-center justify-between rounded-2xl bg-primary/10 px-4 py-3"><dt className="font-bold">{c('total')}</dt><dd className="text-2xl font-extrabold tabular-nums text-primary dark:text-gold-light">{formatMoney(cart.totals.total, locale)}</dd></div>
                <p className="text-xs text-muted-foreground">{t('deliveryAtCheckout')}</p>
              </dl>
              {blocked && <p role="alert" className="text-xs text-promo">{t('fixIssues')}</p>}
              {blocked ? <Button size="lg" className="h-12 w-full" disabled>{t('checkout')}</Button> : <Button asChild size="lg" className="h-12 w-full"><Link href="/checkout">{t('checkout')}<ArrowRight aria-hidden /></Link></Button>}
              <p className="flex items-center justify-center gap-2 text-xs text-muted-foreground"><ShieldCheck className="size-4 text-success" aria-hidden />{co('secure')}</p>
            </div>
          </aside>
        </div>
      </div>
    </>
  );
}
