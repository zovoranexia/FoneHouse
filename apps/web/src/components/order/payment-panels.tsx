'use client';

import { useQueryClient } from '@tanstack/react-query';
import { Check, Copy, ExternalLink, FileUp, Landmark, MapPin, Printer, Smartphone, Wallet } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/form';
import { Spinner } from '@/components/ui/misc';
import { api, errorMessage } from '@/lib/api-client';
import type { OrderViewData } from '@/lib/api-types';
import { cn, formatDate, formatMoney } from '@/lib/utils';

function CopyButton({ value }: { value: string }) {
  const t = useTranslations('order');
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        } catch {
          /* clipboard unavailable */
        }
      }}
      className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-primary hover:bg-muted dark:text-gold-light"
      aria-label={`${t('copy')} ${value}`}
    >
      {done ? <Check className="size-3.5" aria-hidden /> : <Copy className="size-3.5" aria-hidden />}
      {done ? t('copied') : t('copy')}
    </button>
  );
}

function Row({ label, value, mono, copy }: { label: string; value: string; mono?: boolean; copy?: boolean }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-0.5 py-2">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className={cn('flex items-center gap-1 text-sm font-semibold', mono && 'font-mono tracking-wide')}>
        {value}
        {copy && <CopyButton value={value} />}
      </dd>
    </div>
  );
}

const box = 'rounded-xl border border-border bg-card p-5';

/** Where to send the money (bank accounts, wallet merchant number + QR) — the part customers copy from. */
export function PaymentInstructions({ order }: { order: OrderViewData }) {
  const t = useTranslations('order');
  const locale = useLocale();
  const info = order.payment.instructions;
  if (!info) return null;
  const d = info.details;

  if (order.payment.method === 'BANK_TRANSFER') {
    return (
      <section className={box} aria-labelledby="bank-title">
        <h3 id="bank-title" className="mb-1 flex items-center gap-2 font-bold"><Landmark className="size-5 text-gold" aria-hidden />{t('bankTitle')}</h3>
        {info.instructions && <p className="mb-3 text-sm text-muted-foreground">{info.instructions}</p>}
        <div className="mb-3 rounded-lg bg-gold/10 p-3 text-sm">
          <Row label={t('amountToPay')} value={formatMoney(order.totals.total, locale)} />
          <p className="pb-1 text-xs text-muted-foreground">{t('useReference', { number: order.orderNumber })}</p>
        </div>
        <ul className="space-y-3">
          {d.accounts?.map((a, i) => (
            <li key={i} className="rounded-lg border border-border p-3">
              <dl className="divide-y divide-border">
                <Row label={t('bank')} value={a.bankName} />
                <Row label={t('accountName')} value={a.accountName} />
                <Row label={t('accountNumber')} value={a.accountNumber} mono copy />
              </dl>
            </li>
          ))}
        </ul>
      </section>
    );
  }

  if (order.payment.method === 'TPAY' || order.payment.method === 'MOSAN') {
    return (
      <section className={box} aria-labelledby="wallet-title">
        <h3 id="wallet-title" className="mb-1 flex items-center gap-2 font-bold"><Smartphone className="size-5 text-gold" aria-hidden />{t('walletTitle', { method: info.name })}</h3>
        {info.instructions && <p className="mb-3 text-sm text-muted-foreground">{info.instructions}</p>}
        <div className="grid gap-4 sm:grid-cols-[1fr_auto]">
          <dl className="divide-y divide-border">
            <Row label={t('amountToPay')} value={formatMoney(order.totals.total, locale)} />
            {d.merchantNumber && <Row label={t('merchantNumber')} value={d.merchantNumber} mono copy />}
            {d.merchantName && <Row label={t('merchantName')} value={d.merchantName} />}
          </dl>
          {d.qrImageUrl && (
            <figure className="mx-auto text-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={d.qrImageUrl} alt="QR" className="size-36 rounded-lg border border-border bg-white p-1" />
              <figcaption className="mt-1 text-xs text-muted-foreground">{t('scanQr')}</figcaption>
            </figure>
          )}
        </div>
      </section>
    );
  }
  return null;
}

/** Receipt upload for bank transfer / T-Pay / Mosan. Shows the rejection reason when finance sent a receipt back. */
export function ProofUpload({ order, contact, onDone }: { order: OrderViewData; contact: string | null; onDone: () => void }) {
  const t = useTranslations('order');
  const c = useTranslations('common');
  const [reference, setReference] = useState('');
  const [payer, setPayer] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const review = order.status === 'PAYMENT_UNDER_REVIEW';
  const [replacing, setReplacing] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (reference.trim().length < 3) return setError(c('required'));
    if (!file) return setError(t('chooseFile'));
    if (file.size > 8 * 1024 * 1024) return setError('≤ 8 MB');
    setBusy(true);
    try {
      const form = new FormData();
      form.set('reference', reference.trim());
      if (payer.trim()) form.set('payerName', payer.trim());
      if (contact) form.set('contact', contact);
      form.set('file', file);
      await api(`/orders/${order.orderNumber}/payment-proof`, { method: 'POST', form });
      toast.success(t('receiptSent'));
      setReplacing(false);
      setFile(null);
      onDone();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  if (review && !replacing) {
    return (
      <section className={cn(box, 'border-success/40 bg-success/5')} role="status">
        <p className="flex items-center gap-2 font-semibold text-success"><Check className="size-5" aria-hidden />{t('receiptSent')}</p>
        <Button variant="link" className="mt-2" onClick={() => setReplacing(true)}>{t('replaceReceipt')}</Button>
      </section>
    );
  }
  return (
    <section className={box} aria-labelledby="proof-title">
      <h3 id="proof-title" className="mb-1 flex items-center gap-2 font-bold"><FileUp className="size-5 text-gold" aria-hidden />{t('uploadTitle')}</h3>
      <p className="mb-4 text-sm text-muted-foreground">{t('uploadIntro')}</p>
      {order.payment.rejectionReason && <p role="alert" className="mb-4 rounded-lg border border-promo/40 bg-promo/10 p-3 text-sm text-promo">{t('receiptRejected', { reason: order.payment.rejectionReason })}</p>}
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field label={t('reference')} htmlFor="proof-ref"><Input id="proof-ref" value={reference} onChange={(e) => setReference(e.target.value)} maxLength={80} required /></Field>
        <Field label={t('payerName')} htmlFor="proof-payer"><Input id="proof-payer" value={payer} onChange={(e) => setPayer(e.target.value)} maxLength={120} /></Field>
        <Field label={t('receiptFile')} htmlFor="proof-file" hint={t('receiptHint')}>
          <input ref={fileRef} id="proof-file" type="file" accept="image/jpeg,image/png,image/webp,image/gif,application/pdf" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="block w-full cursor-pointer rounded-lg border border-input bg-card text-sm file:mr-3 file:cursor-pointer file:border-0 file:bg-muted file:px-4 file:py-2.5 file:text-sm file:font-semibold hover:file:bg-border" />
        </Field>
        {error && <p role="alert" className="text-sm text-promo">{error}</p>}
        <div className="flex gap-2">
          <Button type="submit" loading={busy}>{t('submitReceipt')}</Button>
          {replacing && <Button type="button" variant="ghost" onClick={() => setReplacing(false)}>{c('cancel')}</Button>}
        </div>
      </form>
    </section>
  );
}

declare global {
  interface Window {
    paypal?: {
      Buttons: (config: Record<string, unknown>) => { render: (el: HTMLElement) => Promise<void>; close?: () => void };
    };
  }
}

/** PayPal Smart Buttons: create the order on our server, let the customer approve in PayPal, then capture on our server. */
export function PayPalPanel({ order, contact, onDone }: { order: OrderViewData; contact: string | null; onDone: () => void }) {
  const t = useTranslations('order');
  const mount = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const clientId = order.payment.instructions?.details.clientId;
  const queryClient = useQueryClient();
  const orderNumber = order.orderNumber;

  useEffect(() => {
    if (!clientId) return setState('error');
    let closed = false;
    let buttons: { close?: () => void } | undefined;
    const id = 'paypal-sdk';

    const render = () => {
      if (closed || !window.paypal || !mount.current) return;
      const instance = window.paypal.Buttons({
        style: { layout: 'vertical', shape: 'rect', label: 'pay' },
        createOrder: async () => (await api<{ paypalOrderId: string }>('/payments/paypal/create', { method: 'POST', body: { orderNumber, contact: contact ?? undefined } })).paypalOrderId,
        onApprove: async (data: { orderID: string }) => {
          try {
            const res = await api<{ status: 'PAID' | 'PENDING' | 'NEEDS_REFUND' }>('/payments/paypal/capture', { method: 'POST', body: { orderNumber, contact: contact ?? undefined, paypalOrderId: data.orderID } });
            if (res.status === 'NEEDS_REFUND') toast.error(t('paypalRefund'), { duration: 12000 });
            else if (res.status === 'PENDING') toast.info(t('paypalPending'));
            else toast.success(t('status.PAID'));
          } catch (e) {
            toast.error(errorMessage(e) || t('paypalFailed'));
          }
          void queryClient.invalidateQueries({ queryKey: ['order', orderNumber] });
          onDone();
        },
        onError: () => toast.error(t('paypalFailed')),
      });
      buttons = instance;
      void instance.render(mount.current).then(() => !closed && setState('ready')).catch(() => !closed && setState('error'));
    };

    if (window.paypal) render();
    else {
      let script = document.getElementById(id) as HTMLScriptElement | null;
      if (!script) {
        script = document.createElement('script');
        script.id = id;
        script.src = `https://www.paypal.com/sdk/js?client-id=${encodeURIComponent(clientId)}&currency=USD&intent=capture&components=buttons`;
        script.async = true;
        document.head.appendChild(script);
      }
      script.addEventListener('load', render);
      script.addEventListener('error', () => !closed && setState('error'));
    }
    return () => {
      closed = true;
      buttons?.close?.();
    };
  }, [clientId, orderNumber, contact, onDone, queryClient, t]);

  return (
    <section className={box} aria-labelledby="paypal-title">
      <h3 id="paypal-title" className="mb-1 flex items-center gap-2 font-bold"><Wallet className="size-5 text-gold" aria-hidden />{t('paypalTitle')}</h3>
      {order.payment.instructions?.instructions && <p className="mb-3 text-sm text-muted-foreground">{order.payment.instructions.instructions}</p>}
      {state === 'loading' && <p className="flex items-center gap-2 text-sm text-muted-foreground"><Spinner />{t('paypalLoading')}</p>}
      {state === 'error' && <p role="alert" className="rounded-lg border border-promo/40 bg-promo/10 p-3 text-sm text-promo">{t('paypalUnavailable')}</p>}
      <div ref={mount} className={cn('mt-2 max-w-md', state === 'error' && 'hidden')} />
    </section>
  );
}

/** Cash at office: deadline, address, hours and the printable slip. */
export function CashPanel({ order }: { order: OrderViewData }) {
  const t = useTranslations('order');
  const locale = useLocale();
  const office = order.pickup?.office ?? order.payment.instructions?.details.office;
  return (
    <section className={box} aria-labelledby="cash-title">
      <h3 id="cash-title" className="mb-1 flex items-center gap-2 font-bold"><MapPin className="size-5 text-gold" aria-hidden />{t('cashTitle')}</h3>
      <p className="mb-3 text-sm text-muted-foreground">{t('cashText')}</p>
      {order.expiresAt && <p className="mb-3 rounded-lg bg-gold/10 p-3 text-sm font-semibold">{t('payBy', { date: formatDate(order.expiresAt, locale, true) })}</p>}
      <dl className="divide-y divide-border">
        <Row label={t('amountToPay')} value={formatMoney(order.totals.total, locale)} />
        {office?.name && <Row label={t('officeAddress')} value={[office.name, office.addressLine].filter(Boolean).join(' — ')} />}
        {office?.openingHours && <Row label={t('openingHours')} value={office.openingHours} />}
      </dl>
      <div className="mt-4 flex flex-wrap gap-2">
        {order.documents.slipUrl && <Button asChild><a href={order.documents.slipUrl} target="_blank" rel="noopener noreferrer"><Printer aria-hidden />{t('printSlip')}</a></Button>}
        {office?.mapUrl && <Button asChild variant="outline"><a href={office.mapUrl} target="_blank" rel="noopener noreferrer"><ExternalLink aria-hidden />{t('directions')}</a></Button>}
      </div>
    </section>
  );
}
