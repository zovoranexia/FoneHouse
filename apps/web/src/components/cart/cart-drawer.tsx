'use client';

import { ShoppingBag } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent } from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/misc';
import { useCart } from '@/hooks/use-cart';
import { Link } from '@/i18n/navigation';
import { useUiStore } from '@/stores/ui-store';
import { CartLine, CartTotals, CouponForm } from './cart-parts';

/** Slide-over cart opened from the header and after "Add to Cart". */
export function CartDrawer() {
  const t = useTranslations('cart');
  const open = useUiStore((s) => s.cartOpen);
  const setOpen = useUiStore((s) => s.setCartOpen);
  const { data: cart, isLoading } = useCart();
  const empty = !cart || cart.items.length === 0;
  const blocked = !!cart?.items.some((i) => i.unavailable || i.insufficientStock);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetContent title={t('title')}>
        <div className="flex items-baseline gap-2 border-b border-border px-5 py-4 pr-14">
          <h2 className="text-lg font-bold">{t('title')}</h2>
          {cart && cart.itemCount > 0 && <span className="text-sm text-muted-foreground">{t('items', { count: cart.itemCount })}</span>}
        </div>

        {isLoading ? (
          <div className="space-y-4 p-5"><Skeleton className="h-20" /><Skeleton className="h-20" /></div>
        ) : empty ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
            <span className="flex size-16 items-center justify-center rounded-full bg-muted"><ShoppingBag className="size-8 text-muted-foreground" aria-hidden /></span>
            <p className="text-lg font-semibold">{t('empty')}</p>
            <p className="text-sm text-muted-foreground">{t('emptyText')}</p>
            <Button asChild onClick={() => setOpen(false)}><Link href="/store">{t('continueShopping')}</Link></Button>
          </div>
        ) : (
          <>
            <ul className="flex-1 divide-y divide-border overflow-y-auto px-5">
              {cart.items.map((line) => <CartLine key={line.variantId} line={line} compact onNavigate={() => setOpen(false)} />)}
            </ul>
            <div className="space-y-4 border-t border-border bg-card px-5 py-4">
              <CouponForm cart={cart} />
              <CartTotals cart={cart} />
              {blocked && <p role="alert" className="text-xs text-promo">{t('fixIssues')}</p>}
              <div className="grid grid-cols-2 gap-2">
                <Button asChild variant="outline" onClick={() => setOpen(false)}><Link href="/cart">{t('viewCart')}</Link></Button>
                {blocked ? <Button disabled>{t('checkout')}</Button> : <Button asChild onClick={() => setOpen(false)}><Link href="/checkout">{t('checkout')}</Link></Button>}
              </div>
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
