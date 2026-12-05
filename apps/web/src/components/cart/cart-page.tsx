'use client';

import { ShoppingBag, Truck } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/misc';
import { useCart } from '@/hooks/use-cart';
import { Link } from '@/i18n/navigation';
import { formatMoney } from '@/lib/utils';
import { CartLine, CartTotals, CouponForm } from './cart-parts';

export function CartPage({ freeDeliveryFrom = 50 }: { freeDeliveryFrom?: number }) {
  const t = useTranslations('cart');
  const locale = useLocale();
  const { data: cart, isLoading } = useCart();

  if (isLoading || !cart) {
    return <div className="container-shop grid gap-8 py-10 lg:grid-cols-[1fr_360px]"><div className="space-y-4"><Skeleton className="h-28" /><Skeleton className="h-28" /></div><Skeleton className="h-72" /></div>;
  }
  if (cart.items.length === 0) {
    return (
      <div className="container-shop flex min-h-[50vh] flex-col items-center justify-center gap-4 py-16 text-center">
        <span className="flex size-20 items-center justify-center rounded-full bg-muted"><ShoppingBag className="size-10 text-muted-foreground" aria-hidden /></span>
        <h1 className="text-3xl font-extrabold">{t('empty')}</h1>
        <p className="text-muted-foreground">{t('emptyText')}</p>
        <Button asChild size="lg"><Link href="/store">{t('continueShopping')}</Link></Button>
      </div>
    );
  }

  const blocked = cart.items.some((i) => i.unavailable || i.insufficientStock);
  const remaining = Math.max(0, freeDeliveryFrom - cart.totals.total);
  return (
    <div className="container-shop py-8">
      <h1 className="mb-6 flex items-baseline gap-3 text-3xl font-extrabold tracking-tight">{t('title')} <span className="text-base font-normal text-muted-foreground">{t('items', { count: cart.itemCount })}</span></h1>
      <div className="grid items-start gap-8 lg:grid-cols-[1fr_380px]">
        <div className="rounded-2xl border border-border bg-card px-5">
          <ul className="divide-y divide-border">{cart.items.map((line) => <CartLine key={line.variantId} line={line} />)}</ul>
        </div>

        <aside className="space-y-4 rounded-2xl border border-border bg-card p-5 lg:sticky lg:top-32">
          <div className="flex items-center gap-2 rounded-lg bg-gold/10 px-3 py-2 text-xs font-medium">
            <Truck className="size-4 shrink-0 text-gold" aria-hidden />
            {remaining > 0 ? t('freeDeliveryProgress', { amount: formatMoney(remaining, locale) }) : t('freeDeliveryUnlocked')}
          </div>
          <CouponForm cart={cart} />
          {cart.couponError && <p role="status" className="text-xs text-warning">{t('couponDropped', { reason: cart.couponError })}</p>}
          <CartTotals cart={cart} />
          {blocked && <p role="alert" className="text-xs text-promo">{t('fixIssues')}</p>}
          {blocked ? <Button size="lg" className="w-full" disabled>{t('checkout')}</Button> : <Button asChild size="lg" className="w-full"><Link href="/checkout">{t('checkout')}</Link></Button>}
          <Button asChild variant="ghost" className="w-full"><Link href="/store">{t('continueShopping')}</Link></Button>
        </aside>
      </div>
    </div>
  );
}
