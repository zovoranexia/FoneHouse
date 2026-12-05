'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, ArrowLeft, ArrowRight, Check, ClipboardCheck, CreditCard, MapPin, ShieldCheck, ShoppingBag, Store, Truck, UserRound, type LucideIcon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { CartLine, CouponForm } from '@/components/cart/cart-parts';
import { PaymentLogo } from '@/components/common/payment-logo';
import { Button } from '@/components/ui/button';
import { Field, Input, Select, Textarea } from '@/components/ui/form';
import { Skeleton } from '@/components/ui/misc';
import { useAuth } from '@/hooks/use-auth';
import { useCart } from '@/hooks/use-cart';
import { Link, useRouter } from '@/i18n/navigation';
import { ApiError, api } from '@/lib/api-client';
import type { AddressData, CartData, CheckoutOptions, CheckoutResponse, QuoteData } from '@/lib/api-types';
import { rememberOrderContact } from '@/lib/order-access';
import { cn, formatMoney } from '@/lib/utils';

const PHONE = /^\+?[0-9][0-9\s\-()]{5,19}$/;

const schema = z
  .object({
    name: z.string().trim().min(2, 'required').max(120),
    email: z.string().trim().email('invalidEmail').max(254),
    phone: z.string().trim().regex(PHONE, 'invalidPhone'),
    fulfillment: z.enum(['DELIVERY', 'OFFICE_PICKUP']),
    recipientName: z.string().trim().max(120).optional(),
    recipientPhone: z.string().trim().optional(),
    municipality: z.string().optional(),
    administrativePost: z.string().trim().max(80).optional(),
    suco: z.string().trim().max(80).optional(),
    addressLine: z.string().trim().max(200).optional(),
    landmark: z.string().trim().max(200).optional(),
    paymentMethod: z.string().min(1, 'required'),
    note: z.string().max(500).optional(),
  })
  .superRefine((v, ctx) => {
    if (v.fulfillment !== 'DELIVERY') return;
    const need = (key: 'recipientName' | 'municipality' | 'addressLine', ok: boolean) => !ok && ctx.addIssue({ code: 'custom', path: [key], message: 'required' });
    need('recipientName', (v.recipientName ?? '').length >= 2);
    need('municipality', !!v.municipality);
    need('addressLine', (v.addressLine ?? '').length >= 5);
    if (!PHONE.test(v.recipientPhone ?? '')) ctx.addIssue({ code: 'custom', path: ['recipientPhone'], message: 'invalidPhone' });
  });
type FormValues = z.infer<typeof schema>;

const STEP_FIELDS: Array<Array<keyof FormValues>> = [
  ['name', 'email', 'phone'],
  ['fulfillment', 'recipientName', 'recipientPhone', 'municipality', 'addressLine'],
  ['paymentMethod'],
  [],
];


function StepHead({ id, icon: Icon, title, children }: { id: string; icon: LucideIcon; title: string; children?: ReactNode }) {
  return (
    <div className="mb-6 flex items-center gap-4 border-b border-border pb-5">
      <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary dark:text-gold-light">
        <Icon className="size-6" aria-hidden />
      </span>
      <div className="min-w-0">
        <h2 id={id} className="text-xl font-extrabold tracking-tight sm:text-2xl">{title}</h2>
        {children && <p className="mt-0.5 text-sm text-muted-foreground">{children}</p>}
      </div>
    </div>
  );
}

function OptionCard({ selected, disabled, onSelect, icon: Icon, logo, title, text, extra }: { selected: boolean; disabled?: boolean; onSelect: () => void; icon?: typeof Truck; logo?: ReactNode; title: string; text?: string; extra?: string }) {
  return (
    <button type="button" role="radio" aria-checked={selected} disabled={disabled} onClick={onSelect} className={cn('group flex w-full items-center gap-4 rounded-2xl border p-4 text-left transition', selected ? 'border-primary bg-primary/[0.06] shadow-sm ring-2 ring-primary/25 dark:border-gold dark:ring-gold/30' : 'border-border bg-card hover:border-primary/40 hover:bg-primary/[0.03]', disabled && 'cursor-not-allowed opacity-50')}>
      {logo ?? (Icon && <span className={cn('flex size-11 shrink-0 items-center justify-center rounded-xl transition', selected ? 'bg-primary text-primary-foreground' : 'bg-primary/10 text-primary dark:text-gold-light')}><Icon className="size-5" aria-hidden /></span>)}
      <span className="min-w-0 flex-1">
        <span className="block font-bold">{title}</span>
        {text && <span className="mt-0.5 block text-sm text-muted-foreground">{text}</span>}
      </span>
      {extra && <span className="whitespace-nowrap rounded-full bg-success/10 px-2.5 py-1 text-xs font-bold text-success">{extra}</span>}
      <span className={cn('flex size-6 shrink-0 items-center justify-center rounded-full border-2 transition', selected ? 'border-primary bg-primary text-primary-foreground dark:border-gold dark:bg-gold' : 'border-input')}>{selected && <Check className="size-3.5" aria-hidden />}</span>
    </button>
  );
}

export function CheckoutFlow() {
  const t = useTranslations('checkout');
  const c = useTranslations('common');
  const cartT = useTranslations('cart');
  const locale = useLocale();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const { data: cart, isPending: cartLoading } = useCart();
  const [step, setStep] = useState(0);
  const [banner, setBanner] = useState<{ title: string; text: string } | null>(null);
  const idempotency = useRef(typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);

  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    mode: 'onTouched',
    defaultValues: { name: '', email: '', phone: '', fulfillment: 'OFFICE_PICKUP', paymentMethod: '', note: '', recipientName: '', recipientPhone: '', municipality: '', administrativePost: '', suco: '', addressLine: '', landmark: '' },
  });
  const { register, watch, setValue, formState: { errors }, trigger, handleSubmit, getValues } = form;
  const fulfillment = watch('fulfillment');
  const municipality = watch('municipality');
  const paymentMethod = watch('paymentMethod');
  const err = (key: keyof FormValues) => {
    const m = errors[key]?.message;
    return m ? c(m as 'required') : undefined;
  };

  const { data: options } = useQuery({ queryKey: ['checkout-options', locale], queryFn: () => api<CheckoutOptions>('/checkout/options') });
  const { data: addresses } = useQuery({ queryKey: ['account', 'addresses'], queryFn: () => api<AddressData[]>('/account/addresses'), enabled: !!user });

  // Prefill from the account once, without overwriting what the shopper already typed.
  useEffect(() => {
    if (!user) return;
    if (!getValues('name')) setValue('name', `${user.firstName} ${user.lastName}`.trim());
    if (!getValues('email')) setValue('email', user.email);
    if (!getValues('phone') && user.phone) setValue('phone', user.phone);
  }, [user, getValues, setValue]);

  // Default delivery method / payment method once the options arrive.
  useEffect(() => {
    if (!options) return;
    if (fulfillment === 'DELIVERY' && !options.fulfillment.delivery) setValue('fulfillment', 'OFFICE_PICKUP');
    if (fulfillment === 'OFFICE_PICKUP' && !options.fulfillment.pickup && options.fulfillment.delivery) setValue('fulfillment', 'DELIVERY');
  }, [options, fulfillment, setValue]);

  const methods = useMemo(() => (options?.paymentMethods ?? []).filter((m) => fulfillment === 'OFFICE_PICKUP' || !m.pickupOnly), [options, fulfillment]);
  useEffect(() => {
    if (methods.length > 0 && !methods.some((m) => m.method === paymentMethod)) setValue('paymentMethod', methods[0]!.method);
  }, [methods, paymentMethod, setValue]);

  const zone = options?.shippingZones.find((z) => z.code === municipality);
  const ready = !!cart && cart.items.length > 0;
  const quote = useQuery({
    queryKey: ['quote', locale, fulfillment, municipality, cart?.totals.total, cart?.coupon?.code],
    queryFn: () => api<QuoteData>('/checkout/quote', { method: 'POST', body: { fulfillmentMethod: fulfillment, municipality: fulfillment === 'DELIVERY' ? municipality : undefined } }),
    enabled: ready && (fulfillment === 'OFFICE_PICKUP' || !!municipality),
    placeholderData: (prev) => prev,
  });

  const place = useMutation({
    mutationFn: (v: FormValues) =>
      api<CheckoutResponse>('/checkout', {
        method: 'POST',
        headers: { 'Idempotency-Key': idempotency.current },
        body: {
          customer: { name: v.name, email: v.email, phone: v.phone },
          fulfillmentMethod: v.fulfillment,
          shippingAddress:
            v.fulfillment === 'DELIVERY'
              ? { recipientName: v.recipientName, phone: v.recipientPhone, municipality: v.municipality, administrativePost: v.administrativePost || undefined, suco: v.suco || undefined, addressLine: v.addressLine, landmark: v.landmark || undefined }
              : undefined,
          paymentMethod: v.paymentMethod,
          customerNote: v.note || undefined,
          locale,
        },
      }),
    onSuccess: (res, v) => {
      rememberOrderContact(res.order.orderNumber, v.email);
      void queryClient.invalidateQueries({ queryKey: ['cart'] });
      router.replace(`/order/${res.order.orderNumber}?new=1`);
    },
    onError: (e) => {
      void queryClient.invalidateQueries({ queryKey: ['cart'] });
      if (e instanceof ApiError && e.code === 'OUT_OF_STOCK') setBanner({ title: t('outOfStockTitle'), text: t('outOfStockText') });
      else if (e instanceof ApiError && e.code === 'FLASH_SOLD_OUT') setBanner({ title: t('outOfStockTitle'), text: t('flashSoldOut') });
      else setBanner({ title: c('errorGeneric'), text: e instanceof ApiError ? e.message : '' });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
  });

  const next = async () => {
    if (await trigger(STEP_FIELDS[step])) {
      setStep((s) => Math.min(3, s + 1));
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };
  const goTo = (target: number) => target < step && setStep(target);

  const applySaved = (a: AddressData) => {
    setValue('recipientName', a.recipientName, { shouldValidate: true });
    setValue('recipientPhone', a.phone, { shouldValidate: true });
    setValue('municipality', a.municipality, { shouldValidate: true });
    setValue('administrativePost', a.administrativePost ?? '');
    setValue('suco', a.suco ?? '');
    setValue('addressLine', a.addressLine, { shouldValidate: true });
    setValue('landmark', a.landmark ?? '');
  };

  if (cartLoading || !options) return <div className="container-shop grid gap-8 py-10 lg:grid-cols-[1fr_400px]"><Skeleton className="h-96" /><Skeleton className="h-96" /></div>;
  if (!ready) {
    return (
      <div className="container-shop flex min-h-[50vh] flex-col items-center justify-center gap-4 py-16 text-center">
        <h1 className="text-3xl font-extrabold">{t('emptyTitle')}</h1>
        <Button asChild size="lg"><Link href="/store">{cartT('continueShopping')}</Link></Button>
      </div>
    );
  }

  const steps = [t('stepContact'), t('stepDelivery'), t('stepPayment'), t('stepReview')];
  const selectedMethod = methods.find((m) => m.method === paymentMethod);
  const shipping = fulfillment === 'DELIVERY' ? (quote.data?.shipping ?? null) : 0;
  const total = quote.data?.total ?? cart!.totals.total;
  const v = getValues();
  const row = 'flex items-center justify-between text-sm';

  return (
    <>
      <section className="relative overflow-hidden bg-[linear-gradient(120deg,#080c3d,#1d2399)] text-white">
        <span aria-hidden className="pointer-events-none absolute -left-24 -top-24 size-72 rounded-full bg-white/10 blur-3xl" />
        <span aria-hidden className="pointer-events-none absolute -bottom-32 right-0 size-96 rounded-full bg-[#6b73ff]/30 blur-3xl" />
        <div className="container-shop relative pb-16 pt-8 sm:pb-20 sm:pt-10">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">{t('title')}</h1>
            <p className="flex items-center gap-2 rounded-full bg-white/10 px-3.5 py-1.5 text-xs font-semibold ring-1 ring-white/20"><ShieldCheck className="size-4 text-emerald-300" aria-hidden />{t('secure')}</p>
          </div>
          <ol className="mt-7 flex items-center" aria-label={t('title')}>
            {steps.map((label, i) => (
              <li key={label} className={cn('flex items-center', i < steps.length - 1 && 'flex-1')}>
                <button type="button" onClick={() => goTo(i)} disabled={i >= step} aria-current={i === step ? 'step' : undefined} className="flex items-center gap-2.5 disabled:cursor-default">
                  <span className={cn('flex size-9 shrink-0 items-center justify-center rounded-full text-sm font-bold transition', i === step ? 'bg-white text-[#1d2399] shadow-lg ring-4 ring-white/25' : i < step ? 'bg-[#6b73ff] text-white' : 'bg-white/10 text-white/70 ring-1 ring-inset ring-white/25')}>{i < step ? <Check className="size-4" aria-hidden /> : i + 1}</span>
                  <span className={cn('whitespace-nowrap text-sm font-semibold', i === step ? 'block text-white' : 'hidden sm:block', i < step ? 'text-white/85' : i > step && 'text-white/55')}>{label}</span>
                </button>
                {i < steps.length - 1 && <span className={cn('mx-3 h-0.5 min-w-3 flex-1 rounded-full sm:mx-4', i < step ? 'bg-[#8f97ff]' : 'bg-white/20')} aria-hidden />}
              </li>
            ))}
          </ol>
        </div>
      </section>

      <div className="container-shop relative z-10 -mt-8 pb-16 sm:-mt-10">
      {banner && (
        <div role="alert" className="mb-6 flex items-start gap-3 rounded-xl border border-promo/40 bg-promo/10 p-4">
          <AlertTriangle className="mt-0.5 size-5 shrink-0 text-promo" aria-hidden />
          <div className="flex-1"><p className="font-semibold text-promo">{banner.title}</p><p className="text-sm">{banner.text}</p></div>
          <Button asChild size="sm" variant="outline"><Link href="/cart">{t('editCart')}</Link></Button>
        </div>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-[1fr_400px] lg:gap-8">
        {/* The coupon box in the summary is its own <form>, so the summary sits beside this form, not inside it. */}
        <form onSubmit={handleSubmit((values) => place.mutate(values))} noValidate className="rounded-3xl border border-border bg-card p-5 shadow-card sm:p-8">
          {/* 1 · Contact */}
          {step === 0 && (
            <section aria-labelledby="s0">
              <StepHead id="s0" icon={UserRound} title={t('contactTitle')}>{user ? t('signedInAs', { email: user.email }) : <>{t('guestNote')} {t('haveAccount')} <Link href="/login?next=/checkout" className="font-semibold text-primary hover:underline dark:text-gold-light">{t('signIn')}</Link></>}</StepHead>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label={t('fullName')} htmlFor="name" error={err('name')} className="sm:col-span-2"><Input id="name" autoComplete="name" aria-invalid={!!errors.name} {...register('name')} /></Field>
                <Field label={t('email')} htmlFor="email" error={err('email')} hint={t('emailHint')}><Input id="email" type="email" autoComplete="email" aria-invalid={!!errors.email} {...register('email')} /></Field>
                <Field label={t('phone')} htmlFor="phone" error={err('phone')}><Input id="phone" type="tel" autoComplete="tel" placeholder="+670 7700 0000" aria-invalid={!!errors.phone} {...register('phone')} /></Field>
              </div>
            </section>
          )}

          {/* 2 · Delivery */}
          {step === 1 && (
            <section aria-labelledby="s1">
              <StepHead id="s1" icon={Truck} title={t('deliveryTitle')} />
              <div role="radiogroup" aria-labelledby="s1" className="grid gap-3">
                {options.fulfillment.pickup && <OptionCard selected={fulfillment === 'OFFICE_PICKUP'} onSelect={() => setValue('fulfillment', 'OFFICE_PICKUP')} icon={Store} title={t('pickupOption')} text={t('pickupHint')} extra={c('free')} />}
                {options.fulfillment.delivery && <OptionCard selected={fulfillment === 'DELIVERY'} onSelect={() => setValue('fulfillment', 'DELIVERY')} icon={Truck} title={t('deliveryOption')} text={t('deliveryHint')} />}
              </div>

              {fulfillment === 'OFFICE_PICKUP' && options.office.name && (
                <div className="mt-5 flex items-start gap-3 rounded-2xl bg-primary/[0.06] p-4 text-sm ring-1 ring-inset ring-primary/15"><MapPin className="mt-0.5 size-5 shrink-0 text-primary dark:text-gold-light" aria-hidden /><div><p className="font-semibold">{t('pickupLocation')}</p><p>{options.office.name}</p><p className="text-muted-foreground">{options.office.addressLine}</p></div></div>
              )}

              {fulfillment === 'DELIVERY' && (
                <div className="mt-6">
                  {user && addresses && addresses.length > 0 && (
                    <div className="mb-5">
                      <p className="mb-2 text-sm font-semibold">{t('savedAddresses')}</p>
                      <div className="flex flex-wrap gap-2">
                        {addresses.map((a) => <button key={a.id} type="button" onClick={() => applySaved(a)} className="rounded-lg border border-input px-3 py-2 text-left text-sm hover:border-gold"><span className="block font-semibold">{a.label || a.recipientName}</span><span className="block text-xs text-muted-foreground">{a.addressLine}</span></button>)}
                      </div>
                    </div>
                  )}
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label={t('recipientName')} htmlFor="rn" error={err('recipientName')}><Input id="rn" autoComplete="shipping name" aria-invalid={!!errors.recipientName} {...register('recipientName')} /></Field>
                    <Field label={t('recipientPhone')} htmlFor="rp" error={err('recipientPhone')}><Input id="rp" type="tel" autoComplete="shipping tel" aria-invalid={!!errors.recipientPhone} {...register('recipientPhone')} /></Field>
                    <button type="button" className="text-left text-xs font-medium text-primary hover:underline dark:text-gold-light sm:col-span-2" onClick={() => { setValue('recipientName', getValues('name'), { shouldValidate: true }); setValue('recipientPhone', getValues('phone'), { shouldValidate: true }); }}>{t('useContact')}</button>
                    <Field label={t('municipality')} htmlFor="mun" error={err('municipality')} className="sm:col-span-2">
                      <Select id="mun" aria-invalid={!!errors.municipality} {...register('municipality')}>
                        <option value="">{t('selectMunicipality')}</option>
                        {options.shippingZones.map((z) => <option key={z.code} value={z.code}>{z.name} — {formatMoney(z.rate, locale)}{z.freeShippingThreshold ? ` (${t('freeOver', { amount: formatMoney(z.freeShippingThreshold, locale) })})` : ''}</option>)}
                      </Select>
                      {zone && <p className="mt-1 text-xs text-muted-foreground">{t('estimate', { min: zone.estimatedDaysMin, max: zone.estimatedDaysMax })}</p>}
                    </Field>
                    <Field label={t('administrativePost')} htmlFor="ap"><Input id="ap" {...register('administrativePost')} /></Field>
                    <Field label={t('suco')} htmlFor="suco"><Input id="suco" {...register('suco')} /></Field>
                    <Field label={t('addressLine')} htmlFor="al" error={err('addressLine')} className="sm:col-span-2"><Input id="al" autoComplete="shipping street-address" aria-invalid={!!errors.addressLine} {...register('addressLine')} /></Field>
                    <Field label={t('landmark')} htmlFor="lm" className="sm:col-span-2"><Input id="lm" {...register('landmark')} /></Field>
                  </div>
                </div>
              )}
            </section>
          )}

          {/* 3 · Payment */}
          {step === 2 && (
            <section aria-labelledby="s2">
              <StepHead id="s2" icon={CreditCard} title={t('paymentTitle')} />
              {methods.length === 0 ? <p role="alert" className="rounded-lg border border-promo/40 bg-promo/10 p-4 text-sm text-promo">{t('noMethods')}</p> : (
                <div role="radiogroup" aria-labelledby="s2" className="grid gap-3">
                  {options.paymentMethods.map((m) => {
                    const blocked = fulfillment === 'DELIVERY' && m.pickupOnly;
                    return <OptionCard key={m.method} selected={paymentMethod === m.method} disabled={blocked} onSelect={() => setValue('paymentMethod', m.method)} logo={<PaymentLogo method={m.method} label={m.name} iconOnly className="h-11 min-w-11 rounded-xl px-2" />} title={m.name} text={blocked ? t('pickupOnly') : m.instructions} />;
                  })}
                </div>
              )}
              <p className="mt-4 text-sm text-muted-foreground">{t('afterPlacing')}</p>
              {errors.paymentMethod && <p role="alert" className="mt-2 text-sm text-promo">{c('required')}</p>}
            </section>
          )}

          {/* 4 · Review */}
          {step === 3 && (
            <section aria-labelledby="s3">
              <StepHead id="s3" icon={ClipboardCheck} title={t('reviewTitle')} />
              <dl className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-muted/30">
                {[
                  [0, t('contactTitle'), `${v.name} · ${v.email} · ${v.phone}`],
                  [1, t('deliveryTitle'), fulfillment === 'DELIVERY' ? `${v.recipientName} · ${v.addressLine}, ${zone?.name ?? ''}` : `${t('pickupOption')} — ${options.office.name ?? ''}`],
                  [2, t('paymentTitle'), selectedMethod?.name ?? ''],
                ].map(([i, label, value]) => (
                  <div key={String(i)} className="flex items-start justify-between gap-4 p-4 text-sm">
                    <div><dt className="text-xs uppercase tracking-wider text-muted-foreground">{label}</dt><dd className="mt-0.5 font-medium">{value}</dd></div>
                    <button type="button" onClick={() => setStep(Number(i))} className="text-xs font-semibold text-primary hover:underline dark:text-gold-light">{c('edit')}</button>
                  </div>
                ))}
              </dl>
              <Field label={t('orderNote')} htmlFor="note" className="mt-5"><Textarea id="note" placeholder={t('orderNotePlaceholder')} maxLength={500} {...register('note')} /></Field>
              <p className="mt-4 text-xs text-muted-foreground">{t.rich('terms', { terms: (x) => <Link href="/support#terms" className="underline">{x}</Link>, privacy: (x) => <Link href="/support#privacy" className="underline">{x}</Link> })}</p>
            </section>
          )}

          {/* Keys on the two buttons below: "Continue" must be unmounted, not morphed into the submit button mid-click (that would submit the form). */}
          <div className="mt-8 flex items-center justify-between gap-3 border-t border-border pt-6">
            {step > 0 ? <Button type="button" variant="ghost" onClick={() => setStep((s) => s - 1)}><ArrowLeft aria-hidden />{t('back')}</Button> : <span />}
            {step < 3 ? <Button key="next" type="button" size="lg" className="h-12 min-w-40 px-8" onClick={next} disabled={step === 2 && methods.length === 0}>{t('next')}<ArrowRight aria-hidden /></Button> : <Button key="submit" type="submit" size="lg" loading={place.isPending} className="h-12 min-w-52 px-8">{place.isPending ? t('placing') : t('placeOrder')}</Button>}
          </div>
        </form>

        {/* Summary */}
        <aside className="overflow-hidden rounded-3xl border border-border bg-card shadow-card lg:sticky lg:top-32" aria-label={t('summary')}>
          <div className="flex items-center justify-between bg-[linear-gradient(120deg,#080c3d,#1d2399)] px-5 py-4 text-white">
            <h2 className="flex items-center gap-2.5 font-bold"><ShoppingBag className="size-5 text-[#aab0ff]" aria-hidden />{t('summary')}</h2>
            <Link href="/cart" className="text-xs font-semibold text-white/80 underline-offset-2 hover:text-white hover:underline">{t('editCart')}</Link>
          </div>
          <div className="space-y-4 p-5">
            <ul className="max-h-72 divide-y divide-border overflow-y-auto">{cart!.items.map((line) => <CartLine key={line.variantId} line={line} compact />)}</ul>
            <CouponForm cart={cart as CartData} />
            <dl className="space-y-2.5 border-t border-dashed border-border pt-4">
              <div className={row}><dt className="text-muted-foreground">{c('subtotal')}</dt><dd className="font-medium tabular-nums">{formatMoney(cart!.totals.subtotal, locale)}</dd></div>
              {cart!.totals.discount > 0 && <div className={row}><dt className="text-muted-foreground">{c('discount')} ({cart!.totals.couponCode})</dt><dd className="font-medium tabular-nums text-success">−{formatMoney(cart!.totals.discount, locale)}</dd></div>}
              <div className={row}><dt className="text-muted-foreground">{t('deliveryFee')}</dt><dd className="font-medium tabular-nums">{fulfillment === 'OFFICE_PICKUP' ? <span className="text-success">{c('free')}</span> : shipping === null ? <span className="text-xs text-muted-foreground">{t('chooseMunicipalityFirst')}</span> : shipping === 0 ? <span className="text-success">{c('free')}</span> : formatMoney(shipping, locale)}</dd></div>
              <div className="!mt-4 flex items-center justify-between rounded-2xl bg-primary/10 px-4 py-3"><dt className="font-bold">{c('total')}</dt><dd className="text-2xl font-extrabold tabular-nums text-primary dark:text-gold-light">{formatMoney(total, locale)}</dd></div>
            </dl>
            <ul className="flex flex-wrap items-center justify-center gap-1.5 border-t border-border pt-4" aria-label={t('paymentTitle')}>
              {options.paymentMethods.map((m) => <li key={m.method}><PaymentLogo method={m.method} label={m.name} iconOnly className="h-8 min-w-8 px-1.5" /></li>)}
            </ul>
          </div>
        </aside>
      </div>
      </div>
    </>
  );
}
