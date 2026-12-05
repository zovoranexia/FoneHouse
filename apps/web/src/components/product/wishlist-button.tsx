'use client';

import { Heart } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { useAuth } from '@/hooks/use-auth';
import { useToggleWishlist, useWishlistIds } from '@/hooks/use-wishlist';
import { usePathname, useRouter } from '@/i18n/navigation';
import { cn } from '@/lib/utils';

/** Heart toggle. Guests are sent to sign in (the wishlist lives on the account). */
export function WishlistButton({ productId, className }: { productId: string; className?: string }) {
  const t = useTranslations('product');
  const { user } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const { data: ids } = useWishlistIds();
  const toggle = useToggleWishlist();
  const wished = !!ids?.includes(productId);

  return (
    <button
      type="button"
      aria-pressed={wished}
      aria-label={wished ? t('wishlistRemove') : t('wishlistAdd')}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!user) return router.push(`/login?next=${encodeURIComponent(pathname + window.location.search)}`);
        toggle.mutate({ productId, wished }, { onError: () => toast.error('Error') });
      }}
      className={cn('flex size-8 items-center justify-center rounded-full border border-border bg-card/90 text-muted-foreground backdrop-blur transition hover:border-gold hover:text-promo', wished && 'border-promo/40 text-promo', className)}
    >
      <Heart className={cn('size-4', wished && 'fill-current')} aria-hidden />
    </button>
  );
}
