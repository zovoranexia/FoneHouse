'use client';

import { hasPermission, type PermissionKey } from '@fonehaus/shared';
import {
  BarChart3, Boxes, CreditCard, Gauge, Image as ImageIcon, LogOut, Mail, Megaphone, Menu, MessageSquare, Moon, Package, ScrollText, Settings, ShieldCheck,
  ShoppingBag, Sun, Tag, Tags, Truck, Users, Zap, type LucideIcon,
} from 'lucide-react';
import { useTheme } from 'next-themes';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { BackToTop } from '@/components/layout/back-to-top';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetTrigger } from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/misc';
import { useAuth } from '@/hooks/use-auth';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/stores/auth-store';

interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  need: PermissionKey | PermissionKey[];
}

export const ADMIN_NAV: Array<{ group: string; items: NavItem[] }> = [
  { group: 'Overview', items: [{ href: '/admin', label: 'Dashboard', icon: Gauge, need: 'dashboard:view' }, { href: '/admin/reports', label: 'Reports', icon: BarChart3, need: 'reports:view' }] },
  {
    group: 'Sales',
    items: [
      { href: '/admin/orders', label: 'Orders', icon: ShoppingBag, need: 'orders:read' },
      { href: '/admin/payments', label: 'Payment review', icon: CreditCard, need: ['orders:read', 'orders:view_payment_proof'] },
    ],
  },
  {
    group: 'Catalog',
    items: [
      { href: '/admin/products', label: 'Products', icon: Package, need: 'products:read' },
      { href: '/admin/categories', label: 'Categories', icon: Tags, need: 'categories:read' },
      { href: '/admin/brands', label: 'Brands', icon: Tag, need: 'brands:read' },
      { href: '/admin/inventory', label: 'Inventory', icon: Boxes, need: 'inventory:read' },
      { href: '/admin/reviews', label: 'Reviews', icon: MessageSquare, need: 'reviews:read' },
    ],
  },
  {
    group: 'Marketing',
    items: [
      { href: '/admin/hero', label: 'Hero slider', icon: ImageIcon, need: 'hero_slides:read' },
      { href: '/admin/flash-sales', label: 'Flash sales', icon: Zap, need: 'flash_sales:read' },
      { href: '/admin/coupons', label: 'Coupons', icon: Tag, need: 'coupons:read' },
      { href: '/admin/announcements', label: 'Announcements', icon: Megaphone, need: 'announcements:read' },
      { href: '/admin/newsletter', label: 'Newsletter', icon: Mail, need: 'newsletter:read' },
    ],
  },
  {
    group: 'Access',
    items: [
      { href: '/admin/users', label: 'Users', icon: Users, need: 'users:read' },
      { href: '/admin/roles', label: 'Roles & permissions', icon: ShieldCheck, need: 'roles:read' },
      { href: '/admin/audit-logs', label: 'Audit log', icon: ScrollText, need: 'audit_logs:read' },
    ],
  },
  {
    group: 'Settings',
    items: [
      { href: '/admin/settings', label: 'Store settings', icon: Settings, need: 'settings:read' },
      { href: '/admin/settings/payments', label: 'Payment methods', icon: CreditCard, need: 'settings:manage_payments' },
      { href: '/admin/settings/shipping', label: 'Shipping zones', icon: Truck, need: 'settings:read' },
    ],
  },
];

/** The signed-in staff member's permission check. Hide controls with it; the API enforces the same keys regardless. */
export function useCan() {
  const permissions = useAuthStore((s) => s.user?.permissions);
  return (need: PermissionKey | readonly PermissionKey[]) => !!permissions && hasPermission(permissions, need);
}

function isActive(pathname: string, href: string, all: string[]): boolean {
  if (href === '/admin') return pathname === '/admin';
  // The longest matching nav href wins, so /admin/settings does not light up on /admin/settings/payments.
  const best = all.filter((h) => h !== '/admin' && (pathname === h || pathname.startsWith(`${h}/`))).sort((a, b) => b.length - a.length)[0];
  return best === href;
}

function Logo() {
  return (
    <span className="flex items-center gap-3">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/brand/fonehaus-logo.png" alt="FoneHaus" width={36} height={36} className="h-9 w-auto rounded-md" />
      <span className="text-xs font-bold tracking-[0.18em] text-muted-foreground">BACKOFFICE</span>
    </span>
  );
}

function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const can = useCan();
  const pathname = usePathname();
  const groups = ADMIN_NAV.map((g) => ({ ...g, items: g.items.filter((i) => can(i.need)) })).filter((g) => g.items.length > 0);
  const hrefs = groups.flatMap((g) => g.items.map((i) => i.href));
  return (
    <nav aria-label="Admin" className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
      {groups.map((g) => (
        <div key={g.group}>
          <p className="mb-1.5 px-3 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">{g.group}</p>
          <ul className="space-y-0.5">
            {g.items.map((i) => {
              const active = isActive(pathname, i.href, hrefs);
              return (
                <li key={i.href}>
                  <Link
                    href={i.href}
                    onClick={onNavigate}
                    aria-current={active ? 'page' : undefined}
                    className={cn('flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition hover:bg-muted', active && 'bg-gold/15 text-foreground ring-1 ring-gold/40')}
                  >
                    <i.icon className="size-4 shrink-0 text-gold" aria-hidden />
                    {i.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

function ThemeSwitch() {
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const dark = mounted && resolvedTheme === 'dark';
  return (
    <Button variant="ghost" size="icon-sm" aria-label={dark ? 'Switch to light theme' : 'Switch to dark theme'} onClick={() => setTheme(dark ? 'light' : 'dark')}>
      {dark ? <Sun /> : <Moon />}
    </Button>
  );
}

/** Wraps every /admin page: staff-only guard, sidebar filtered by permission, top bar. */
export function AdminShell({ children }: { children: ReactNode }) {
  const { user, ready, logout } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const can = useCan();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (ready && !user) router.replace(`/admin/login?next=${encodeURIComponent(pathname)}`);
  }, [ready, user, pathname, router]);

  // Land on the first page this role may see when it has no dashboard.
  useEffect(() => {
    if (!user?.isStaff || pathname !== '/admin' || can('dashboard:view')) return;
    const first = ADMIN_NAV.flatMap((g) => g.items).find((i) => can(i.need));
    if (first) router.replace(first.href);
  }, [user, pathname, can, router]);

  if (!ready || !user) return <div className="p-8"><Skeleton className="h-96" /></div>;

  if (!user.isStaff) {
    return (
      <div className="mx-auto max-w-md px-4 py-24 text-center">
        <ShieldCheck className="mx-auto size-10 text-promo" aria-hidden />
        <h1 className="mt-4 text-xl font-bold">No access to the backoffice</h1>
        <p className="mt-2 text-sm text-muted-foreground">This account ({user.email}) is a customer account. Ask a store administrator to give you a staff role.</p>
        <Button className="mt-6" variant="outline" onClick={() => void logout().then(() => router.replace('/admin/login'))}>
          Sign out
        </Button>
      </div>
    );
  }

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[260px_1fr]">
      <aside className="sticky top-0 hidden h-dvh flex-col border-r border-border bg-card lg:flex">
        <div className="flex h-16 items-center border-b border-border px-5">
          <Link href="/admin" aria-label="FoneHaus backoffice home">
            <Logo />
          </Link>
        </div>
        <Sidebar />
      </aside>

      <div className="flex min-w-0 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-border bg-background/90 px-4 backdrop-blur lg:px-8">
          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon-sm" className="lg:hidden" aria-label="Open menu">
                <Menu />
              </Button>
            </SheetTrigger>
            <SheetContent side="left" title="Admin menu" className="!max-w-[280px]">
              <div className="flex h-16 items-center border-b border-border px-5">
                <Logo />
              </div>
              <Sidebar onNavigate={() => setOpen(false)} />
            </SheetContent>
          </Sheet>
          <span className="rounded-full border border-gold/40 bg-gold/10 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-gold-deep dark:text-gold-light">Backoffice</span>
          <div className="ml-auto flex items-center gap-2">
            <Link href="/" target="_blank" rel="noopener" className="hidden text-sm text-muted-foreground hover:text-foreground sm:inline">
              View store ↗
            </Link>
            <ThemeSwitch />
            <div className="hidden text-right leading-tight sm:block">
              <p className="text-sm font-semibold">{user.firstName} {user.lastName}</p>
              <p className="text-xs text-muted-foreground">{user.roleName}</p>
            </div>
            <Button variant="ghost" size="icon-sm" aria-label="Sign out" onClick={() => void logout().then(() => router.replace('/admin/login'))}>
              <LogOut />
            </Button>
          </div>
        </header>
        <main id="main" className="min-w-0 flex-1 p-4 lg:p-8">{children}</main>
        <BackToTop label="Back to top" />
      </div>
    </div>
  );
}
