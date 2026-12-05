'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Circle, FileText, Headset, PartyPopper, Truck, XCircle } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Countdown } from '@/components/home/countdown';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/misc';
import { Textarea } from '@/components/ui/form';
import { Sheet, SheetClose, SheetContent } from '@/components/ui/sheet';
import { useAuth } from '@/hooks/use-auth';
import { Link } from '@/i18n/navigation';
import { ApiError, api, errorMessage } from '@/lib/api-client';
import type { OrderStatusCode, OrderViewData } from '@/lib/api-types';
import { forgetOrderContact, recallOrderContact , ORDER_CONTACT_EVENT } from '@/lib/order-access';
import { cn, formatDate, formatMoney } from '@/lib/utils';
import { CashPanel, PayPalPanel, PaymentInstructions, ProofUpload } from './payment-panels';
import { TrackForm } from './track-form';

const TONE: Record<OrderStatusCode, 'gold' | 'success' | 'promo' | 'muted' | 'warning'> = {
  PENDING: 'muted',
  AWAITING_PAYMENT: 'warning',
  PAYMENT_UNDER_REVIEW: 'gold',
  PAID: 'success',
  PROCESSING: 'gold',
  SHIPPED: 'gold',
  READY_FOR_PICKUP: 'success',
  COMPLETED: 'success',
  CANCELLED: 'promo',
};

export function StatusBadge({ status }: { status: OrderStatusCode }) {
  const t = useTranslations('order.status');
  return <Badge tone={TONE[status]} className="px-3 py-1 text-xs">{t(status)}</Badge>;
}

function Timeline({ order }: { order: OrderViewData }) {
  const t = useTranslations('order');
  const locale = useLocale();
  return (
    <ol className="relative space-y-5 border-l border-border pl-6" aria-label={t('timeline')}>
      {[...order.timeline].reverse().map((step, i) => {
        const current = i === 0;
        const bad = step.status === 'CANCELLED';
        const Icon = bad ? XCircle : current ? Circle : CheckCircle2;
        return (
          <li key={`${step.status}-${step.at}`} className="relative">
            <span className={cn('absolute -left-[33px] flex size-5 items-center justify-center rounded-full bg-card', bad ? 'text-promo' : current ? 'text-gold' : 'text-success')}>
              <Icon className={cn('size-5', current && !bad && 'fill-gold/30')} aria-hidden />
            </span>
            <p className="text-sm font-semibold">{t(`status.${step.status}`)}</p>
            <p className="text-xs text-muted-foreground">{formatDate(step.at, locale, true)}</p>
            {step.note && <p className="mt-0.5 text-xs text-muted-foreground">{step.note}</p>}
          </li>
        );
      })}
    </ol>
  );
}

/**
 * The order page: status, what to do next (pay / upload receipt / collect), items, delivery, timeline.
 * Loads by order number plus the contact remembered from checkout/tracking, or by account when signed in.
 */
export function OrderView({ orderNumber, isNew }: { orderNumber: string; isNew?: boolean }) {
  const t = useTranslations('order');
  const c = useTranslations('common');
  const locale = useLocale();
  const { user, ready } = useAuth();
  const queryClient = useQueryClient();
  const [contact, setContact] = useState<string | null>(null);
  const [contactLoaded, setContactLoaded] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [reason, setReason] = useState('');
  const [cancelling, setCancelling] = useState(false);

  useEffect(() => {
    const read = () => {
      setContact(recallOrderContact(orderNumber));
      setContactLoaded(true);
    };
    read();
    window.addEventListener(ORDER_CONTACT_EVENT, read);
    return () => window.removeEventListener(ORDER_CONTACT_EVENT, read);
  }, [orderNumber]);

  const enabled = contactLoaded && ready && (!!contact || !!user);
  const query = useQuery({
    queryKey: ['order', orderNumber, contact, user?.id],
    queryFn: () => (contact ? api<OrderViewData>('/orders/track', { method: 'POST', body: { orderNumber, contact } }) : api<OrderViewData>(`/account/orders/${orderNumber}`)),
    enabled,
    retry: false,
    // While we wait on a human (payment review) or the customer (payment), keep the page fresh.
    refetchInterval: (q) => (q.state.data && ['AWAITING_PAYMENT', 'PAYMENT_UNDER_REVIEW', 'PROCESSING', 'SHIPPED'].includes(q.state.data.status) ? 20_000 : false),
  });
  const refresh = useCallback(() => void queryClient.invalidateQueries({ queryKey: ['order', orderNumber] }), [queryClient, orderNumber]);

  if (!contactLoaded || (enabled && query.isLoading) || (!ready && !contact)) return <div className="container-shop py-16"><div className="skeleton mx-auto h-64 max-w-3xl" /></div>;

  if (!enabled || query.isError) {
    const status = query.error instanceof ApiError ? query.error.status : 0;
    return (
      <div className="container-shop max-w-xl py-12">
        <TrackForm initialOrderNumber={orderNumber} error={query.isError ? (status === 429 ? t('tooMany') : t('notFound')) : null} />
      </div>
    );
  }

  const order = query.data!;
  const open = order.status === 'AWAITING_PAYMENT' || order.status === 'PAYMENT_UNDER_REVIEW';
  const done = order.status === 'COMPLETED';

  async function cancel() {
    setCancelling(true);
    try {
      await api(`/account/orders/${order.orderNumber}/cancel`, { method: 'POST', body: { reason: reason || undefined } });
      forgetOrderContact(order.orderNumber);
      setConfirmCancel(false);
      refresh();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setCancelling(false);
    }
  }

  return (
    <div className="container-shop max-w-5xl py-8">
      {isNew && (
        <div className="mb-6 rounded-2xl border border-gold/40 bg-gold/10 p-6 text-center">
          <PartyPopper className="mx-auto mb-2 size-10 text-gold" aria-hidden />
          <h1 className="text-2xl font-extrabold sm:text-3xl">{t('confirmedTitle', { name: order.customerFirstName })}</h1>
          <p className="mx-auto mt-2 max-w-xl text-sm text-muted-foreground">{t('confirmedText')}</p>
        </div>
      )}

      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-5">
        <div>
          <p className="text-xs uppercase tracking-wider text-muted-foreground">{t('orderNumber')}</p>
          <h2 className="font-mono text-2xl font-bold tracking-wider">{order.orderNumber}</h2>
          <p className="text-sm text-muted-foreground">{t('placedOn', { date: formatDate(order.placedAt, locale, true) })}</p>
        </div>
        <div className="text-right">
          <StatusBadge status={order.status} />
          <p className="mt-2 max-w-xs text-sm text-muted-foreground">{order.status === 'CANCELLED' && order.cancelReason ? order.cancelReason : order.status === 'PENDING' ? t('statusHint.AWAITING_PAYMENT') : t(`statusHint.${order.status}` as 'statusHint.PAID')}</p>
        </div>
      </div>

      {order.status === 'AWAITING_PAYMENT' && order.expiresAt && (
        <div className="mb-6 flex flex-wrap items-center gap-3 rounded-xl border border-warning/40 bg-warning/10 px-4 py-3 text-sm">
          <span className="font-semibold">{t('payBy', { date: formatDate(order.expiresAt, locale, true) })}</span>
          <Countdown tone="inline" endsAt={order.expiresAt} serverTime={new Date().toISOString()} className="text-warning" />
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <div className="space-y-6">
          {order.status === 'AWAITING_PAYMENT' && (
            <>
              {(order.payment.method === 'BANK_TRANSFER' || order.payment.method === 'TPAY' || order.payment.method === 'MOSAN') && <PaymentInstructions order={order} />}
              {order.payment.canPayWithPayPal && <PayPalPanel order={order} contact={contact} onDone={refresh} />}
              {order.payment.method === 'CASH_AT_OFFICE' && <CashPanel order={order} />}
            </>
          )}
          {order.payment.canUploadProof && <ProofUpload order={order} contact={contact} onDone={refresh} />}

          {order.pickup && order.status === 'READY_FOR_PICKUP' && <CashPanel order={order} />}

          <section className="rounded-xl border border-border bg-card p-5" aria-labelledby="items-title">
            <h3 id="items-title" className="mb-3 font-bold">{t('items')}</h3>
            <ul className="divide-y divide-border">
              {order.items.map((i, idx) => (
                <li key={idx} className="flex gap-3 py-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {i.imageUrl ? <img src={i.imageUrl} alt="" className="size-14 rounded-lg bg-muted object-cover" /> : <span className="size-14 rounded-lg bg-muted" />}
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-2 text-sm font-semibold">{i.name}</p>
                    {i.variantName && i.variantName !== i.name && <p className="text-xs text-muted-foreground">{i.variantName}</p>}
                    <p className="text-xs text-muted-foreground">{formatMoney(i.unitPrice, locale)} × {i.quantity}</p>
                  </div>
                  <p className="text-sm font-bold tabular-nums">{formatMoney(i.lineTotal, locale)}</p>
                </li>
              ))}
            </ul>
            <dl className="mt-3 space-y-1.5 border-t border-border pt-3 text-sm">
              <div className="flex justify-between"><dt className="text-muted-foreground">{c('subtotal')}</dt><dd className="tabular-nums">{formatMoney(order.totals.subtotal, locale)}</dd></div>
              {order.totals.discount > 0 && <div className="flex justify-between"><dt className="text-muted-foreground">{c('discount')}{order.totals.couponCode ? ` (${order.totals.couponCode})` : ''}</dt><dd className="tabular-nums text-success">−{formatMoney(order.totals.discount, locale)}</dd></div>}
              {order.fulfillmentMethod === 'DELIVERY' && <div className="flex justify-between"><dt className="text-muted-foreground">{c('shipping')}</dt><dd className="tabular-nums">{order.totals.shipping === 0 ? c('free') : formatMoney(order.totals.shipping, locale)}</dd></div>}
              <div className="flex justify-between border-t border-border pt-2 text-base font-extrabold"><dt>{c('total')}</dt><dd className="tabular-nums">{formatMoney(order.totals.total, locale)}</dd></div>
            </dl>
          </section>
        </div>

        <aside className="space-y-6">
          <section className="rounded-xl border border-border bg-card p-5 text-sm">
            <dl className="space-y-3">
              <div><dt className="text-xs uppercase tracking-wider text-muted-foreground">{t('paymentMethod')}</dt><dd className="font-semibold">{order.payment.methodName}</dd></div>
              {order.shipping && (
                <div>
                  <dt className="flex items-center gap-1.5 text-xs uppercase tracking-wider text-muted-foreground"><Truck className="size-3.5" aria-hidden />{t('deliveryTo')}</dt>
                  <dd className="font-semibold">{order.shipping.municipality}</dd>
                  {order.shipping.carrier && <dd className="text-muted-foreground">{t('carrier')}: {order.shipping.carrier}</dd>}
                  {order.shipping.trackingNumber && <dd className="text-muted-foreground">{t('trackingNumber')}: <span className="font-mono font-semibold text-foreground">{order.shipping.trackingNumber}</span></dd>}
                </div>
              )}
              {order.pickup && <div><dt className="text-xs uppercase tracking-wider text-muted-foreground">{t('pickupAt')}</dt><dd className="font-semibold">{order.pickup.office.name}</dd><dd className="text-muted-foreground">{order.pickup.office.addressLine}</dd></div>}
            </dl>
            {order.documents.receiptUrl && <Button asChild variant="outline" size="sm" className="mt-4 w-full"><a href={order.documents.receiptUrl} target="_blank" rel="noopener noreferrer"><FileText aria-hidden />{t('viewReceipt')}</a></Button>}
          </section>

          <section className="rounded-xl border border-border bg-card p-5">
            <h3 className="mb-4 font-bold">{t('timeline')}</h3>
            <Timeline order={order} />
          </section>

          <section className="rounded-xl border border-border bg-card p-5 text-sm">
            <p className="mb-3 text-muted-foreground">{t('needHelp')}</p>
            <Button asChild variant="outline" size="sm" className="w-full"><Link href="/contact"><Headset aria-hidden />{t('contactSupport')}</Link></Button>
            {order.canCancel && user && <Button variant="danger" size="sm" className="mt-2 w-full" onClick={() => setConfirmCancel(true)}>{t('cancelOrder')}</Button>}
          </section>
        </aside>
      </div>

      {!done && open && !user && isNew && <p className="mt-6 rounded-lg bg-muted p-3 text-center text-xs text-muted-foreground">{t('saveHint')}</p>}

      <Sheet open={confirmCancel} onOpenChange={setConfirmCancel}>
        <SheetContent side="bottom" title={t('cancelOrder')} className="mx-auto max-w-lg p-6">
          <h2 className="mb-2 text-lg font-bold">{t('cancelOrder')}</h2>
          <p className="mb-4 text-sm text-muted-foreground">{t('cancelConfirm')}</p>
          <label className="mb-1 block text-sm font-medium" htmlFor="cancel-reason">{t('cancelReason')} ({c('optional')})</label>
          <Textarea id="cancel-reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} />
          <div className="mt-4 flex gap-2">
            <SheetClose asChild><Button variant="outline" className="flex-1">{t('keepOrder')}</Button></SheetClose>
            <Button variant="promo" className="flex-1" loading={cancelling} onClick={cancel}>{t('confirmCancel')}</Button>
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
