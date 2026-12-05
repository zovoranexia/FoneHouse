'use client';

import { Heart, LogOut, MapPin, Package, ShoppingCart, User, UserCircle } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { Dropdown, DropdownContent, DropdownItem, DropdownLabel, DropdownSeparator, DropdownTrigger } from '@/components/ui/dropdown';
import { useAuth } from '@/hooks/use-auth';
import { useCart } from '@/hooks/use-cart';
import { useWishlistIds } from '@/hooks/use-wishlist';
import { Link, useRouter } from '@/i18n/navigation';
import { formatMoney } from '@/lib/utils';
import { useUiStore } from '@/stores/ui-store';

export function AccountMenu() {
  const t = useTranslations('nav');
  const { user, logout } = useAuth();
  const router = useRouter();

  if (!user) {
    return (
      <Link href="/login" className="hidden items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-muted lg:flex">
        <User className="size-6" aria-hidden />
        <span className="text-left leading-tight">
          <span className="block text-sm font-medium">{t('login')}</span>
          <span className="block text-[11px] text-muted-foreground">{t('myAccount')}</span>
        </span>
      </Link>
    );
  }
  return (
    <Dropdown>
      <DropdownTrigger className="hidden items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-muted lg:flex" aria-label={t('myAccount')}>
        <UserCircle className="size-6 text-gold" aria-hidden />
        <span className="max-w-28 text-left leading-tight">
          <span className="block truncate text-sm font-medium">{user.firstName}</span>
          <span className="block text-[11px] text-muted-foreground">{t('myAccount')}</span>
        </span>
      </DropdownTrigger>
      <DropdownContent>
        <DropdownLabel>{t('signedInAs')}</DropdownLabel>
        <p className="truncate px-3 pb-2 text-sm font-medium">{user.email}</p>
        <DropdownSeparator />
        <DropdownItem asChild>
          <Link href="/account/orders"><Package className="size-4" aria-hidden />{t('orders')}</Link>
        </DropdownItem>
        <DropdownItem asChild>
          <Link href="/account/wishlist"><Heart className="size-4" aria-hidden />{t('wishlist')}</Link>
        </DropdownItem>
        <DropdownItem asChild>
          <Link href="/account/addresses"><MapPin className="size-4" aria-hidden />{t('addresses')}</Link>
        </DropdownItem>
        <DropdownItem asChild>
          <Link href="/account/profile"><User className="size-4" aria-hidden />{t('profile')}</Link>
        </DropdownItem>
        {user.isStaff && (
          <DropdownItem asChild>
            <a href="/admin">Admin</a>
          </DropdownItem>
        )}
        <DropdownSeparator />
        <DropdownItem
          onSelect={async () => {
            await logout();
            router.push('/');
          }}
        >
          <LogOut className="size-4" aria-hidden />
          {t('logout')}
        </DropdownItem>
      </DropdownContent>
    </Dropdown>
  );
}

export function WishlistLink() {
  const t = useTranslations('nav');
  const { user } = useAuth();
  const { data: ids } = useWishlistIds();
  const count = ids?.length ?? 0;
  return (
    <Link href={user ? '/account/wishlist' : '/login?next=/account/wishlist'} className="relative hidden items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-muted md:flex" aria-label={t('wishlistCount', { count })}>
      <span className="relative">
        <Heart className="size-6" aria-hidden />
        {count > 0 && <span className="absolute -right-1.5 -top-1.5 flex size-4 items-center justify-center rounded-full bg-promo text-[10px] font-bold text-white">{count}</span>}
      </span>
      <span className="hidden text-left leading-tight xl:block">
        <span className="block text-sm font-medium">{t('wishlist')}</span>
        <span className="block text-[11px] text-muted-foreground">{count}</span>
      </span>
    </Link>
  );
}

export function CartButton() {
  const t = useTranslations('nav');
  const locale = useLocale();
  const { data: cart } = useCart();
  const setOpen = useUiStore((s) => s.setCartOpen);
  const count = cart?.itemCount ?? 0;
  return (
    <button type="button" onClick={() => setOpen(true)} className="relative flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-muted" aria-label={t('cartCount', { count })}>
      <span className="relative">
        <ShoppingCart className="size-6" aria-hidden />
        <span key={count} className="absolute -right-2 -top-2 flex size-5 items-center justify-center rounded-full bg-gold-gradient text-[11px] font-bold text-white animate-[pop_.3s_ease-out]">
          {count}
        </span>
      </span>
      <span className="hidden text-left leading-tight sm:block">
        <span className="block text-sm font-medium">{t('cart')}</span>
        <span className="block text-[11px] text-muted-foreground">{formatMoney(cart?.totals.subtotal ?? 0, locale)}</span>
      </span>
    </button>
  );
}
