'use client';

import { ChevronDown, Zap } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { Link, usePathname } from '@/i18n/navigation';
import type { CategoryData } from '@/lib/api-types';
import { iconFor } from '@/lib/site';
import { cn } from '@/lib/utils';

type MenuId = 'categories' | 'support';

/** Sub-navigation bar: mega-menu for categories, support dropdown, highlighted FLASH SALE call-to-action. */
export function MainNav({ categories }: { categories: CategoryData[] }) {
  const t = useTranslations();
  const pathname = usePathname();
  const [open, setOpen] = useState<MenuId | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const root = useRef<HTMLElement>(null);

  // Hover opens with a short grace period so moving the pointer diagonally into the panel does not close it.
  const enter = (id: MenuId) => {
    clearTimeout(timer.current);
    setOpen(id);
  };
  const leave = () => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setOpen(null), 140);
  };
  useEffect(() => setOpen(null), [pathname]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(null);
    const onClick = (e: MouseEvent) => !root.current?.contains(e.target as Node) && setOpen(null);
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onClick);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onClick);
    };
  }, []);

  const is = (href: string) => (href === '/' ? pathname === '/' : pathname.startsWith(href));
  const link = (href: string, label: string, extra?: React.ReactNode) => (
    <Link
      href={href}
      aria-current={is(href) ? 'page' : undefined}
      className={cn('relative inline-flex h-12 items-center gap-1.5 px-3 text-[13px] font-medium text-muted-foreground transition-colors hover:text-foreground', is(href) && 'text-foreground after:absolute after:inset-x-3 after:bottom-0 after:h-0.5 after:bg-gold')}
    >
      {label}
      {extra}
    </Link>
  );

  const menuButton = (id: MenuId, label: string, active: boolean) => (
    <button
      type="button"
      aria-expanded={open === id}
      aria-haspopup="true"
      onClick={() => setOpen(open === id ? null : id)}
      className={cn('inline-flex h-12 items-center gap-1 px-3 text-[13px] font-medium text-muted-foreground transition-colors hover:text-foreground', (open === id || active) && 'text-foreground')}
    >
      {label}
      <ChevronDown className={cn('size-3.5 transition-transform', open === id && 'rotate-180')} aria-hidden />
    </button>
  );

  const supportLinks = [
    { href: '/support#faqs', label: t('footer.faqs') },
    { href: '/support#shipping', label: t('footer.shippingDelivery') },
    { href: '/support#returns', label: t('footer.returns') },
    { href: '/support#warranty', label: t('footer.warranty') },
  ];

  return (
    <nav ref={root} aria-label={t('nav.mainNav')} className="relative hidden border-t border-border bg-nav lg:block">
      <div className="container-shop flex items-center justify-between">
        <div className="flex items-center">
          {link('/', t('nav.home'))}
          {link('/store', t('nav.store'))}

          <div onMouseEnter={() => enter('categories')} onMouseLeave={leave} onFocus={() => enter('categories')}>
            {menuButton('categories', t('nav.categories'), pathname.startsWith('/store'))}
          </div>

          {link('/deals', t('nav.deals'), <span className="rounded bg-promo px-1.5 py-0.5 text-[9px] font-bold leading-none text-white">NEW</span>)}
          {link('/store?newArrival=true', t('nav.newArrivals'))}
          {link('/brands', t('nav.brands'))}
          {link('/store?category=accessories', t('nav.accessories'))}
          {link('/rewards', t('nav.rewards'), <span className="rounded bg-primary px-1.5 py-0.5 text-[9px] font-bold leading-none text-primary-foreground">NEW</span>)}

          <div className="relative" onMouseEnter={() => enter('support')} onMouseLeave={leave}>
            {menuButton('support', t('nav.support'), pathname.startsWith('/support'))}
            {open === 'support' && (
              <ul className="on-light absolute left-0 top-full z-50 min-w-56 rounded-b-xl border border-t-0 border-border bg-card p-2 shadow-xl">
                {supportLinks.map((s) => (
                  <li key={s.href}>
                    <Link href={s.href} className="block rounded-lg px-3 py-2 text-sm hover:bg-muted">
                      {s.label}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
          {link('/contact', t('nav.contact'))}
        </div>

        <Link href="/deals" className="inline-flex h-9 items-center gap-2 rounded-lg border border-transparent bg-primary px-4 text-xs font-extrabold tracking-wider text-primary-foreground transition hover:bg-primary-hover dark:hover:brightness-110">
          <Zap className="size-4 fill-current" aria-hidden />
          {t('nav.flashSale')}
        </Link>
      </div>

      {open === 'categories' && (
        <div className="on-light absolute inset-x-0 top-full z-50 border-y border-border bg-card shadow-2xl" onMouseEnter={() => enter('categories')} onMouseLeave={leave}>
          <div className="container-shop grid gap-x-8 gap-y-6 py-6 md:grid-cols-3 xl:grid-cols-4">
            {categories.map((cat) => {
              const Icon = iconFor(cat.iconKey);
              return (
                <div key={cat.id}>
                  <Link href={`/store?category=${cat.slug}`} className="mb-2 flex items-center gap-2 font-semibold hover:text-primary dark:hover:text-gold-light">
                    <Icon className="size-4 text-gold" aria-hidden />
                    {cat.name}
                  </Link>
                  <ul className="space-y-1 border-l border-border pl-4">
                    {cat.children.length === 0 && <li className="text-sm text-muted-foreground">{cat.description}</li>}
                    {cat.children.map((child) => (
                      <li key={child.id}>
                        <Link href={`/store?category=${child.slug}`} className="text-sm text-muted-foreground hover:text-foreground">
                          {child.name}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
          <div className="border-t border-border bg-muted/50">
            <div className="container-shop py-3 text-sm">
              <Link href="/store" className="font-semibold text-primary hover:underline dark:text-gold-light">
                {t('nav.viewAllCategories')} →
              </Link>
            </div>
          </div>
        </div>
      )}
    </nav>
  );
}
