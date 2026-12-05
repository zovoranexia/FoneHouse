import { Logo } from '@/components/common/logo';
import type { CategoryData } from '@/lib/api-types';
import { AccountMenu, CartButton, WishlistLink } from './header-actions';
import { MainNav } from './main-nav';
import { MobileNav } from './mobile-nav';
import { SearchBox } from './search-box';

/** Sticky white header: logo, live search, account / wishlist / cart, then the sub-navigation bar (desktop). */
export function Header({ categories }: { categories: CategoryData[] }) {
  return (
    <header className="sticky top-0 z-40 border-b border-border bg-header/95 backdrop-blur supports-[backdrop-filter]:bg-header/90">
      <div className="container-shop flex h-[68px] items-center gap-3 lg:h-[76px] lg:gap-6">
        <MobileNav categories={categories} />
        <Logo className="shrink-0" />
        <div className="mx-auto hidden w-full max-w-2xl flex-1 md:block">
          <SearchBox />
        </div>
        <div className="ml-auto flex items-center gap-0.5 md:ml-0">
          <AccountMenu />
          <WishlistLink />
          <CartButton />
        </div>
      </div>
      <div className="container-shop pb-3 md:hidden">
        <SearchBox />
      </div>
      <MainNav categories={categories} />
    </header>
  );
}
