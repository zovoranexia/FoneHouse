'use client';

import { Check, ShoppingCart } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { useCartActions } from '@/hooks/use-cart';
import { ApiError } from '@/lib/api-client';
import { cn } from '@/lib/utils';
import { useUiStore } from '@/stores/ui-store';

/** Turn a cart API failure into a message the shopper can act on. */
export function useCartErrorMessage() {
  const t = useTranslations();
  return (error: unknown): string => {
    if (error instanceof ApiError) {
      if (error.code === 'QUANTITY_LIMIT') return t('product.maxPerOrder', { max: Number(error.body.max ?? 0) });
      if (error.code === 'OUT_OF_STOCK') return t('common.outOfStock');
      if (error.status === 404) return t('cart.unavailable');
      return error.message;
    }
    return t('common.errorGeneric');
  };
}

interface Props {
  variantId: string | null;
  name: string;
  quantity?: number;
  disabled?: boolean;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
  openDrawer?: boolean;
  /** Show only the icon + short label (compact grid cards). */
  compact?: boolean;
}

export function AddToCartButton({ variantId, name, quantity = 1, disabled, size = 'md', className, openDrawer = true, compact }: Props) {
  const t = useTranslations('product');
  const c = useTranslations('common');
  const { add } = useCartActions();
  const setCartOpen = useUiStore((s) => s.setCartOpen);
  const message = useCartErrorMessage();
  const [done, setDone] = useState(false);

  const unavailable = disabled || !variantId;
  return (
    <Button
      type="button"
      size={size}
      className={cn('w-full', className)}
      disabled={unavailable}
      loading={add.isPending}
      onClick={() => {
        if (!variantId) return;
        add.mutate(
          { variantId, quantity },
          {
            onSuccess: () => {
              setDone(true);
              setTimeout(() => setDone(false), 1600);
              if (openDrawer) setCartOpen(true);
              else toast.success(t('added'), { description: name });
            },
            onError: (e) => toast.error(message(e)),
          },
        );
      }}
    >
      {unavailable ? (
        c('outOfStock')
      ) : done ? (
        <>
          <Check aria-hidden />
          {t('added')}
        </>
      ) : (
        <>
          <ShoppingCart aria-hidden />
          <span className={compact ? 'truncate' : undefined}>{t('addToCart')}</span>
        </>
      )}
    </Button>
  );
}
