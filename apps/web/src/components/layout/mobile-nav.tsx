'use client';

import { ChevronDown, Heart, LogIn, Menu, Package, UserPlus, Zap } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Logo } from '@/components/common/logo';
import { Sheet, SheetClose, SheetContent, SheetTrigger } from '@/components/ui/sheet';
import { useAuth } from '@/hooks/use-auth';
import { Link } from '@/i18n/navigation';
import type { CategoryData } from '@/lib/api-types';
import { cn } from '@/lib/utils';
import { useUiStore } from '@/stores/ui-store';
import { LanguageSwitcher } from './language-switcher';
import { SearchBox } from './search-box';
import { ThemeToggle } from './theme-toggle';

/** Hamburger drawer for < lg screens: search, primary links, categories accordion, account and preferences. */
export function MobileNav({ categories }: { categories: CategoryData[] }) {
  const t = useTranslations('nav');
  const open = useUiStore((s) => s.mobileNavOpen);
  const setOpen = useUiStore((s) => s.setMobileNavOpen);
  const { user } = useAuth();
  const [expanded, setExpanded] = useState<string | null>(null);

  const item = 'flex items-center gap-3 rounded-lg px-3 py-3 text-[15px] font-medium hover:bg-muted';
  const links: Array<[string, string]> = [
    ['/', t('home')],
    ['/store', t('store')],
    ['/deals', t('deals')],
    ['/store?newArrival=true', t('newArrivals')],
    ['/brands', t('brands')],
    ['/store?category=accessories', t('accessories')],
    ['/rewards', t('rewards')],
    ['/support', t('support')],
    ['/contact', t('contact')],
    ['/track-order', t('trackOrder')],
  ];

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger className="inline-flex size-10 items-center justify-center rounded-lg hover:bg-muted lg:hidden" aria-label={t('menu')}>
        <Menu className="size-6" aria-hidden />
      </SheetTrigger>
      <SheetContent side="left" title={t('menu')} className="overflow-y-auto">
        <div className="flex items-center border-b border-border p-4 pr-12">
          <Logo />
        </div>
        <div className="space-y-1 p-3">
          <SearchBox onNavigate={() => setOpen(false)} />
          <div className="pt-2">
            {links.slice(0, 2).map(([href, label]) => (
              <SheetClose asChild key={href}>
                <Link href={href} className={item}>{label}</Link>
              </SheetClose>
            ))}

            <button type="button" className={cn(item, 'w-full justify-between')} onClick={() => setExpanded(expanded === 'cats' ? null : 'cats')} aria-expanded={expanded === 'cats'}>
              {t('categories')}
              <ChevronDown className={cn('size-4 transition-transform', expanded === 'cats' && 'rotate-180')} aria-hidden />
            </button>
            {expanded === 'cats' && (
              <div className="mb-1 ml-3 space-y-0.5 border-l border-border pl-3">
                {categories.map((c) => (
                  <div key={c.id}>
                    <SheetClose asChild>
                      <Link href={`/store?category=${c.slug}`} className="block rounded-lg px-3 py-2 text-sm font-semibold hover:bg-muted">{c.name}</Link>
                    </SheetClose>
                    {c.children.map((ch) => (
                      <SheetClose asChild key={ch.id}>
                        <Link href={`/store?category=${ch.slug}`} className="block rounded-lg px-3 py-1.5 pl-6 text-sm text-muted-foreground hover:bg-muted">{ch.name}</Link>
                      </SheetClose>
                    ))}
                  </div>
                ))}
              </div>
            )}

            {links.slice(2).map(([href, label]) => (
              <SheetClose asChild key={href}>
                <Link href={href} className={item}>{label}</Link>
              </SheetClose>
            ))}
            <SheetClose asChild>
              <Link href="/deals" className={cn(item, 'mt-2 border border-gold/50 bg-gold/10 font-bold')}>
                <Zap className="size-4 fill-gold text-gold" aria-hidden />
                {t('flashSale')}
              </Link>
            </SheetClose>
          </div>

          <div className="mt-3 border-t border-border pt-3">
            {user ? (
              <>
                <SheetClose asChild><Link href="/account/orders" className={item}><Package className="size-4" aria-hidden />{t('orders')}</Link></SheetClose>
                <SheetClose asChild><Link href="/account/wishlist" className={item}><Heart className="size-4" aria-hidden />{t('wishlist')}</Link></SheetClose>
                <SheetClose asChild><Link href="/account" className={item}>{t('myAccount')}</Link></SheetClose>
              </>
            ) : (
              <>
                <SheetClose asChild><Link href="/login" className={item}><LogIn className="size-4" aria-hidden />{t('login')}</Link></SheetClose>
                <SheetClose asChild><Link href="/register" className={item}><UserPlus className="size-4" aria-hidden />{t('register')}</Link></SheetClose>
              </>
            )}
          </div>

          <div className="flex items-center justify-between border-t border-border px-1 pt-3">
            <LanguageSwitcher />
            <span className="text-xs font-medium text-muted-foreground">$ USD</span>
            <ThemeToggle />
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
