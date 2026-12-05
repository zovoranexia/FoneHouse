'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Heart, MapPin, Package, Pencil, Plus, Trash2 } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';
import { StatusBadge } from '@/components/order/order-view';
import { ProductCard } from '@/components/product/product-card';
import { Button } from '@/components/ui/button';
import { Field, Input, Select } from '@/components/ui/form';
import { Badge, Skeleton } from '@/components/ui/misc';
import { useAuth } from '@/hooks/use-auth';
import { Link, usePathname, useRouter } from '@/i18n/navigation';
import { api, errorMessage } from '@/lib/api-client';
import type { AddressData, CheckoutOptions, OrderViewData, Paginated, ProductCardData, UserData } from '@/lib/api-types';
import { useAuthStore } from '@/stores/auth-store';
import { formatDate, formatMoney } from '@/lib/utils';
import { LOCALES, LOCALE_META, TL_MUNICIPALITIES } from '@fonehaus/shared';

const card = 'rounded-xl border border-border bg-card p-5';

function OrderRow({ order }: { order: OrderViewData }) {
  const t = useTranslations('account');
  const locale = useLocale();
  return (
    <li>
      <Link href={`/order/${order.orderNumber}`} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-4 transition hover:border-gold">
        <div>
          <p className="font-mono text-sm font-bold tracking-wide">{order.orderNumber}</p>
          <p className="text-xs text-muted-foreground">{formatDate(order.placedAt, locale)} · {t('itemsCount', { count: order.items.reduce((n, i) => n + i.quantity, 0) })}</p>
        </div>
        <div className="flex items-center gap-4">
          <StatusBadge status={order.status} />
          <span className="font-bold tabular-nums">{formatMoney(order.totals.total, locale)}</span>
        </div>
      </Link>
    </li>
  );
}

export function Overview() {
  const t = useTranslations('account');
  const { data, isLoading } = useQuery({ queryKey: ['account', 'orders', 1, 3], queryFn: () => api<Paginated<OrderViewData>>('/account/orders?limit=3') });
  const { data: wish } = useQuery({ queryKey: ['wishlist-ids-count'], queryFn: () => api<string[]>('/account/wishlist/ids') });
  const tiles = [
    ['/account/orders', Package, t('orders'), data?.meta.total ?? '—'],
    ['/account/wishlist', Heart, t('wishlist'), wish?.length ?? '—'],
    ['/account/addresses', MapPin, t('addresses'), '→'],
  ] as const;
  return (
    <div className="space-y-8">
      <ul className="grid gap-4 sm:grid-cols-3">
        {tiles.map(([href, Icon, label, value]) => (
          <li key={href}><Link href={href} className={`${card} flex items-center gap-4 transition hover:border-gold`}><Icon className="size-8 text-gold" strokeWidth={1.5} aria-hidden /><span><span className="block text-2xl font-extrabold">{value}</span><span className="text-sm text-muted-foreground">{label}</span></span></Link></li>
        ))}
      </ul>
      <section>
        <h2 className="mb-3 text-xl font-bold">{t('recentOrders')}</h2>
        {isLoading ? <Skeleton className="h-20" /> : data && data.items.length > 0 ? <ul className="space-y-3">{data.items.map((o) => <OrderRow key={o.orderNumber} order={o} />)}</ul> : <p className="text-sm text-muted-foreground">{t('noOrdersText')}</p>}
      </section>
    </div>
  );
}

export function OrdersList() {
  const t = useTranslations('account');
  const cartT = useTranslations('cart');
  const [page, setPage] = useState(1);
  const { data, isLoading } = useQuery({ queryKey: ['account', 'orders', page], queryFn: () => api<Paginated<OrderViewData>>(`/account/orders?page=${page}&limit=10`), placeholderData: (p) => p });
  return (
    <section>
      <h2 className="mb-4 text-2xl font-bold">{t('ordersTitle')}</h2>
      {isLoading ? <Skeleton className="h-40" /> : !data || data.items.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border p-10 text-center"><Package className="mx-auto mb-3 size-10 text-muted-foreground" aria-hidden /><p className="font-semibold">{t('noOrders')}</p><p className="mb-4 text-sm text-muted-foreground">{t('noOrdersText')}</p><Button asChild><Link href="/store">{cartT('continueShopping')}</Link></Button></div>
      ) : (
        <>
          <ul className="space-y-3">{data.items.map((o) => <OrderRow key={o.orderNumber} order={o} />)}</ul>
          {data.meta.totalPages > 1 && (
            <div className="mt-6 flex items-center justify-center gap-3">
              <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>‹</Button>
              <span className="text-sm text-muted-foreground">{page} / {data.meta.totalPages}</span>
              <Button variant="outline" size="sm" disabled={page >= data.meta.totalPages} onClick={() => setPage((p) => p + 1)}>›</Button>
            </div>
          )}
        </>
      )}
    </section>
  );
}

const addressSchema = z.object({
  label: z.string().trim().max(40).optional(),
  recipientName: z.string().trim().min(2, 'required').max(120),
  phone: z.string().trim().regex(/^\+?[0-9][0-9\s\-()]{5,19}$/, 'invalidPhone'),
  municipality: z.string().min(1, 'required'),
  administrativePost: z.string().trim().max(80).optional(),
  suco: z.string().trim().max(80).optional(),
  addressLine: z.string().trim().min(5, 'required').max(200),
  landmark: z.string().trim().max(200).optional(),
});

function AddressForm({ initial, onDone }: { initial?: AddressData; onDone: () => void }) {
  const t = useTranslations('account');
  const k = useTranslations('checkout');
  const c = useTranslations('common');
  const queryClient = useQueryClient();
  const { register, handleSubmit, formState: { errors } } = useForm({
    resolver: zodResolver(addressSchema),
    defaultValues: { label: initial?.label ?? '', recipientName: initial?.recipientName ?? '', phone: initial?.phone ?? '', municipality: initial?.municipality ?? '', administrativePost: initial?.administrativePost ?? '', suco: initial?.suco ?? '', addressLine: initial?.addressLine ?? '', landmark: initial?.landmark ?? '' },
  });
  const save = useMutation({
    mutationFn: (v: z.infer<typeof addressSchema>) => api(initial ? `/account/addresses/${initial.id}` : '/account/addresses', { method: initial ? 'PATCH' : 'POST', body: Object.fromEntries(Object.entries(v).filter(([, x]) => x !== '' && x !== undefined)) }),
    onSuccess: () => {
      toast.success(t('saved'));
      void queryClient.invalidateQueries({ queryKey: ['account', 'addresses'] });
      onDone();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const m = (e?: { message?: string }) => (e?.message ? c(e.message as 'required') : undefined);
  return (
    <form noValidate onSubmit={handleSubmit((v) => save.mutate(v))} className={`${card} grid gap-4 sm:grid-cols-2`}>
      <Field label={t('label')} htmlFor="a-label" className="sm:col-span-2"><Input id="a-label" {...register('label')} /></Field>
      <Field label={k('recipientName')} htmlFor="a-name" error={m(errors.recipientName)}><Input id="a-name" {...register('recipientName')} /></Field>
      <Field label={k('recipientPhone')} htmlFor="a-phone" error={m(errors.phone)}><Input id="a-phone" type="tel" {...register('phone')} /></Field>
      <Field label={k('municipality')} htmlFor="a-mun" error={m(errors.municipality)} className="sm:col-span-2">
        <Select id="a-mun" {...register('municipality')}><option value="">{k('selectMunicipality')}</option>{TL_MUNICIPALITIES.map((mu) => <option key={mu.code} value={mu.code}>{mu.name}</option>)}</Select>
      </Field>
      <Field label={k('administrativePost')} htmlFor="a-post"><Input id="a-post" {...register('administrativePost')} /></Field>
      <Field label={k('suco')} htmlFor="a-suco"><Input id="a-suco" {...register('suco')} /></Field>
      <Field label={k('addressLine')} htmlFor="a-line" error={m(errors.addressLine)} className="sm:col-span-2"><Input id="a-line" {...register('addressLine')} /></Field>
      <Field label={k('landmark')} htmlFor="a-lm" className="sm:col-span-2"><Input id="a-lm" {...register('landmark')} /></Field>
      <div className="flex gap-2 sm:col-span-2"><Button type="submit" loading={save.isPending}>{c('save')}</Button><Button type="button" variant="ghost" onClick={onDone}>{c('cancel')}</Button></div>
    </form>
  );
}

export function Addresses() {
  const t = useTranslations('account');
  const c = useTranslations('common');
  const queryClient = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ['account', 'addresses'], queryFn: () => api<AddressData[]>('/account/addresses') });
  const { data: options } = useQuery({ queryKey: ['checkout-options-zones'], queryFn: () => api<CheckoutOptions>('/checkout/options'), staleTime: 300_000 });
  const [editing, setEditing] = useState<AddressData | 'new' | null>(null);
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['account', 'addresses'] });
  const makeDefault = useMutation({ mutationFn: (id: string) => api(`/account/addresses/${id}`, { method: 'PATCH', body: { isDefault: true } }), onSuccess: refresh });
  const remove = useMutation({ mutationFn: (id: string) => api(`/account/addresses/${id}`, { method: 'DELETE' }), onSuccess: refresh });
  const zoneName = (code: string) => options?.shippingZones.find((z) => z.code === code)?.name ?? TL_MUNICIPALITIES.find((m) => m.code === code)?.name ?? code;

  return (
    <section>
      <div className="mb-4 flex items-center justify-between"><h2 className="text-2xl font-bold">{t('addressesTitle')}</h2>{!editing && <Button size="sm" onClick={() => setEditing('new')}><Plus aria-hidden />{t('addAddress')}</Button>}</div>
      {editing && <div className="mb-6"><AddressForm initial={editing === 'new' ? undefined : editing} onDone={() => setEditing(null)} /></div>}
      {isLoading ? <Skeleton className="h-32" /> : !data || data.length === 0 ? <p className="text-sm text-muted-foreground">{t('noAddresses')}</p> : (
        <ul className="grid gap-4 sm:grid-cols-2">
          {data.map((a) => (
            <li key={a.id} className={card}>
              <div className="mb-2 flex items-center gap-2"><span className="font-bold">{a.label || a.recipientName}</span>{a.isDefault && <Badge tone="gold">{t('defaultAddress')}</Badge>}</div>
              <p className="text-sm">{a.recipientName} · {a.phone}</p>
              <p className="text-sm text-muted-foreground">{a.addressLine}{a.suco ? `, ${a.suco}` : ''}{a.administrativePost ? `, ${a.administrativePost}` : ''}</p>
              <p className="text-sm text-muted-foreground">{zoneName(a.municipality)}</p>
              <div className="mt-3 flex flex-wrap gap-1">
                <Button variant="ghost" size="sm" onClick={() => setEditing(a)}><Pencil aria-hidden />{t('editAddress')}</Button>
                {!a.isDefault && <Button variant="ghost" size="sm" onClick={() => makeDefault.mutate(a.id)}>{t('makeDefault')}</Button>}
                <Button variant="ghost" size="sm" className="text-promo" onClick={() => window.confirm(t('confirmDelete')) && remove.mutate(a.id)}><Trash2 aria-hidden />{c('delete')}</Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function WishlistPage() {
  const t = useTranslations('account');
  const cartT = useTranslations('cart');
  const { data, isLoading } = useQuery({ queryKey: ['account', 'wishlist'], queryFn: () => api<ProductCardData[]>('/account/wishlist') });
  return (
    <section>
      <h2 className="mb-4 text-2xl font-bold">{t('wishlistTitle')}</h2>
      {isLoading ? <Skeleton className="h-64" /> : !data || data.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border p-10 text-center"><Heart className="mx-auto mb-3 size-10 text-muted-foreground" aria-hidden /><p className="font-semibold">{t('wishlistEmpty')}</p><p className="mb-4 text-sm text-muted-foreground">{t('wishlistEmptyText')}</p><Button asChild><Link href="/store">{cartT('continueShopping')}</Link></Button></div>
      ) : (
        <ul className="grid grid-cols-2 gap-3 md:grid-cols-3">{data.map((p) => <li key={p.id} className="contents"><ProductCard product={p} /></li>)}</ul>
      )}
    </section>
  );
}

export function ProfilePage() {
  const t = useTranslations('account');
  const a = useTranslations('auth');
  const c = useTranslations('common');
  const { user } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const [pwError, setPwError] = useState<string | null>(null);

  const profile = useForm({ resolver: zodResolver(z.object({ firstName: z.string().trim().min(1, 'required'), lastName: z.string().trim().min(1, 'required'), phone: z.string().trim().regex(/^(\+?[0-9][0-9\s\-()]{5,19})?$/, 'invalidPhone').optional(), locale: z.string() })), defaultValues: { firstName: user?.firstName ?? '', lastName: user?.lastName ?? '', phone: user?.phone ?? '', locale: user?.locale ?? 'en' } });
  const password = useForm({ resolver: zodResolver(z.object({ currentPassword: z.string().min(1, 'required'), newPassword: z.string().min(10, 'passwordRule').regex(/^(?=.*[A-Za-z])(?=.*\d).+$/, 'passwordRule') })) });
  const m = (e?: { message?: string }) => (e?.message ? c(e.message as 'required') : undefined);

  if (!user) return null;
  return (
    <div className="space-y-8">
      <section className={card}>
        <h2 className="mb-4 text-xl font-bold">{t('personal')}</h2>
        <form noValidate className="grid gap-4 sm:grid-cols-2" onSubmit={profile.handleSubmit(async (v) => {
          try {
            const updated = await api<UserData>('/auth/me', { method: 'PATCH', body: { ...v, phone: v.phone || undefined } });
            useAuthStore.getState().setUser(updated);
            toast.success(t('profileUpdated'));
            if (updated.locale !== user.locale && updated.locale) router.replace(pathname, { locale: updated.locale });
          } catch (e) { toast.error(errorMessage(e)); }
        })}>
          <Field label={a('firstName')} htmlFor="p-fn" error={m(profile.formState.errors.firstName)}><Input id="p-fn" {...profile.register('firstName')} /></Field>
          <Field label={a('lastName')} htmlFor="p-ln" error={m(profile.formState.errors.lastName)}><Input id="p-ln" {...profile.register('lastName')} /></Field>
          <Field label={a('phone')} htmlFor="p-ph" error={m(profile.formState.errors.phone)}><Input id="p-ph" type="tel" {...profile.register('phone')} /></Field>
          <Field label={t('language')} htmlFor="p-lang"><Select id="p-lang" {...profile.register('locale')}>{LOCALES.map((l) => <option key={l} value={l}>{LOCALE_META[l].nativeName}</option>)}</Select></Field>
          <div className="sm:col-span-2"><Button type="submit" loading={profile.formState.isSubmitting}>{t('updateProfile')}</Button></div>
        </form>
      </section>

      <section className={card}>
        <h2 className="mb-4 text-xl font-bold">{t('security')}</h2>
        <form noValidate className="grid max-w-md gap-4" onSubmit={password.handleSubmit(async (v) => {
          setPwError(null);
          try {
            const res = await api<{ accessToken: string; user: UserData }>('/auth/change-password', { method: 'POST', body: v });
            useAuthStore.getState().setSession(res.accessToken, res.user);
            password.reset();
            toast.success(t('passwordChanged'));
          } catch (e) { setPwError(errorMessage(e)); }
        })}>
          <Field label={t('currentPassword')} htmlFor="p-cur" error={m(password.formState.errors.currentPassword)}><Input id="p-cur" type="password" autoComplete="current-password" {...password.register('currentPassword')} /></Field>
          <Field label={a('newPassword')} htmlFor="p-new" error={m(password.formState.errors.newPassword)} hint={c('passwordRule')}><Input id="p-new" type="password" autoComplete="new-password" {...password.register('newPassword')} /></Field>
          {pwError && <p role="alert" className="text-sm text-promo">{pwError}</p>}
          <div><Button type="submit" loading={password.formState.isSubmitting}>{t('changePassword')}</Button></div>
        </form>
        <hr className="my-5 border-border" />
        <Button variant="outline" onClick={async () => { await api('/auth/logout-all', { method: 'POST' }); useAuthStore.getState().clear(); router.push('/'); }}>{t('signOutEverywhere')}</Button>
      </section>
    </div>
  );
}
