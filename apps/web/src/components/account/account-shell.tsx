'use client';

import { Heart, LayoutDashboard, MapPin, Package, UserCog } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, type ReactNode } from 'react';
import { Skeleton } from '@/components/ui/misc';
import { useAuth } from '@/hooks/use-auth';
import { Link, usePathname, useRouter } from '@/i18n/navigation';
import { cn } from '@/lib/utils';

/** Wraps every /account page: sends signed-out visitors to the login page, shows the side navigation. */
export function AccountShell({ children }: { children: ReactNode }) {
  const t = useTranslations('account');
  const { user, ready } = useAuth();
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    if (ready && !user) router.replace(`/login?next=${encodeURIComponent(pathname)}`);
  }, [ready, user, pathname, router]);

  if (!ready || !user) return <div className="container-shop py-10"><Skeleton className="h-80" /></div>;

  const items = [
    ['/account', t('overview'), LayoutDashboard],
    ['/account/orders', t('orders'), Package],
    ['/account/addresses', t('addresses'), MapPin],
    ['/account/wishlist', t('wishlist'), Heart],
    ['/account/profile', t('profile'), UserCog],
  ] as const;

  return (
    <div className="container-shop py-8">
      <h1 className="mb-6 text-3xl font-extrabold tracking-tight">{t('hello', { name: user.firstName })}</h1>
      <div className="grid gap-8 lg:grid-cols-[230px_1fr]">
        <nav aria-label={t('title')} className="scrollbar-none -mx-4 flex gap-1 overflow-x-auto px-4 lg:mx-0 lg:flex-col lg:px-0">
          {items.map(([href, label, Icon]) => {
            const active = href === '/account' ? pathname === href : pathname.startsWith(href);
            return (
              <Link key={href} href={href} aria-current={active ? 'page' : undefined} className={cn('flex items-center gap-2.5 whitespace-nowrap rounded-lg px-3 py-2.5 text-sm font-medium transition hover:bg-muted', active && 'bg-gold/15 text-foreground ring-1 ring-gold/40')}>
                <Icon className="size-4 text-gold" aria-hidden />
                {label}
              </Link>
            );
          })}
        </nav>
        <div className="min-w-0">{children}</div>
      </div>
    </div>
  );
}
