'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Check, FileText, Truck, X } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Card, ConfirmDialog, ErrorNote, KeyValue, Modal, PageHeader, StatusPill, labelOf } from '@/components/admin/ui';
import { Button } from '@/components/ui/button';
import { Field, Input, Select, Textarea } from '@/components/ui/form';
import { Skeleton } from '@/components/ui/misc';
import { api, errorMessage } from '@/lib/api-client';
import { PAYMENT_METHOD_LABEL, fetchBlobUrl, money, when } from '@/lib/admin/utils';
import { useCan } from './shell';

interface Payment {
  id: string; method: string; status: string; amount: number; currency: string; customerReference: string | null; payerName: string | null;
  hasProof: boolean; proofMimeType: string | null; proofOriginalName: string | null; proofPath: string | null; submittedAt: string | null;
  providerOrderId: string | null; providerCaptureId: string | null; reviewedAt: string | null; rejectionReason: string | null; createdAt: string;
}
interface OrderDetail {
  id: string; orderNumber: string; status: string; createdAt: string; userId: string | null;
  customer: { name: string; email: string; phone: string; locale: string };
  fulfillmentMethod: 'DELIVERY' | 'OFFICE_PICKUP';
  shippingAddress: { recipientName: string; phone: string; municipality: string; administrativePost?: string; suco?: string; addressLine: string; landmark?: string } | null;
  paymentMethod: string;
  items: Array<{ id: string; name: string; variantName: string; sku: string; imageUrl: string | null; quantity: number; unitPrice: number; lineTotal: number }>;
  totals: { currency: string; subtotal: number; discount: number; shipping: number; tax: number; total: number; couponCode: string | null };
  customerNote: string | null; internalNote: string | null; expiresAt: string | null; paidAt: string | null; cancelReason: string | null;
  carrier: string | null; trackingNumber: string | null; placedFromIp: string | null;
  payments: Payment[];
  timeline: Array<{ from: string | null; to: string; at: string; note: string | null; actorType: string }>;
}

/** Receipts are private: fetch with the Bearer token and show through an object URL, never a public link. */
function ProofViewer({ orderId, payment }: { orderId: string; payment: Payment }) {
  const [state, setState] = useState<{ url: string; type: string } | { error: string } | null>(null);
  useEffect(() => {
    let revoked: string | null = null;
    let cancelled = false;
    fetchBlobUrl(`/admin/orders/${orderId}/payments/${payment.id}/proof`)
      .then((r) => (cancelled ? URL.revokeObjectURL(r.url) : ((revoked = r.url), setState(r))))
      .catch((e: Error) => !cancelled && setState({ error: e.message }));
    return () => {
      cancelled = true;
      if (revoked) URL.revokeObjectURL(revoked);
    };
  }, [orderId, payment.id]);

  if (!state) return <Skeleton className="h-64" />;
  if ('error' in state) return <ErrorNote error={new Error(state.error)} />;
  return state.type === 'application/pdf' ? (
    <a href={state.url} target="_blank" rel="noopener" className="inline-flex items-center gap-2 rounded-lg border border-border p-3 text-sm font-semibold hover:bg-muted"><FileText className="size-4" />Open PDF receipt</a>
  ) : (
    <a href={state.url} target="_blank" rel="noopener" title="Open full size">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={state.url} alt={`Payment receipt ${payment.proofOriginalName ?? ''}`} className="max-h-[28rem] w-auto max-w-full rounded-lg border border-border bg-muted object-contain" />
    </a>
  );
}

const NEXT_FULFILMENT: Record<string, string[]> = {
  PAID: ['PROCESSING'],
  PROCESSING: ['SHIPPED', 'READY_FOR_PICKUP'],
  SHIPPED: ['COMPLETED'],
  READY_FOR_PICKUP: ['COMPLETED'],
};

export function OrderDetailView({ id }: { id: string }) {
  const can = useCan();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['admin', 'order', id], queryFn: () => api<OrderDetail>(`/admin/orders/${id}`) });
  const [dialog, setDialog] = useState<null | { kind: 'reject' | 'cancel' | 'cash' | 'fulfil'; payment?: Payment }>(null);
  const [text, setText] = useState('');
  const [fStatus, setFStatus] = useState('');
  const [carrier, setCarrier] = useState('');
  const [tracking, setTracking] = useState('');
  const [note, setNote] = useState<string | null>(null);
  // Each dialog starts empty: a half-typed rejection reason must not turn up in the cancel dialog.
  useEffect(() => setText(''), [dialog?.kind]);

  const done = (o: OrderDetail, msg: string) => {
    qc.setQueryData(['admin', 'order', id], o);
    void qc.invalidateQueries({ queryKey: ['admin', 'orders'] });
    void qc.invalidateQueries({ queryKey: ['admin', 'dashboard'] });
    toast.success(msg);
    setDialog(null);
    setText('');
  };
  const act = useMutation({
    mutationFn: ({ path, body }: { path: string; body?: unknown; msg: string }) => api<OrderDetail>(`/admin/orders/${id}/${path}`, { method: 'POST', body: body ?? {} }),
    onSuccess: (o, v) => done(o, v.msg),
    onError: (e) => toast.error(errorMessage(e)),
  });
  const saveNote = useMutation({
    mutationFn: (internalNote: string) => api<OrderDetail>(`/admin/orders/${id}`, { method: 'PATCH', body: { internalNote: internalNote.trim() || null } }),
    onSuccess: (o) => { qc.setQueryData(['admin', 'order', id], o); setNote(null); toast.success('Note saved'); },
    onError: (e) => toast.error(errorMessage(e)),
  });

  if (q.isError) return <><Link href="/admin/orders" className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" />Orders</Link><ErrorNote error={q.error} retry={() => void q.refetch()} /></>;
  const o = q.data;
  if (!o) return <Skeleton className="h-[32rem]" />;

  const reviewable = o.payments.find((p) => p.status === 'PROOF_SUBMITTED');
  const nextSteps = (NEXT_FULFILMENT[o.status] ?? []).filter((s) => (s === 'SHIPPED' ? o.fulfillmentMethod === 'DELIVERY' : s === 'READY_FOR_PICKUP' ? o.fulfillmentMethod === 'OFFICE_PICKUP' : true));
  const canCancel = ['PENDING', 'AWAITING_PAYMENT', 'PAYMENT_UNDER_REVIEW', 'PAID', 'PROCESSING'].includes(o.status);
  const cashDue = o.paymentMethod === 'CASH_AT_OFFICE' && o.status === 'AWAITING_PAYMENT';

  return (
    <>
      <Link href="/admin/orders" className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" />Orders</Link>
      <PageHeader
        title={o.orderNumber}
        description={`Placed ${when(o.createdAt)}${o.expiresAt && ['PENDING', 'AWAITING_PAYMENT'].includes(o.status) ? ` · expires ${when(o.expiresAt)}` : ''}`}
        actions={<>
          <StatusPill value={o.status} />
          {nextSteps.length > 0 && can('orders:update_fulfillment') && <Button onClick={() => { setFStatus(nextSteps[0]!); setDialog({ kind: 'fulfil' }); }}><Truck />Update fulfilment</Button>}
          {cashDue && can('orders:mark_cash_paid') && <Button onClick={() => setDialog({ kind: 'cash' })}>Mark cash received</Button>}
          {canCancel && can('orders:cancel') && <Button variant="danger" onClick={() => setDialog({ kind: 'cancel' })}>Cancel order</Button>}
        </>}
      />

      {reviewable && can('orders:view_payment_proof') && (
        <Card title="Payment proof — decision needed" className="mb-6 border-gold/50">
          <div className="grid gap-6 md:grid-cols-[1fr_320px]">
            <ProofViewer orderId={o.id} payment={reviewable} />
            <div className="space-y-4">
              <KeyValue rows={[
                ['Method', PAYMENT_METHOD_LABEL[reviewable.method] ?? reviewable.method],
                ['Order total', money(o.totals.total, o.totals.currency)],
                ['Payer', reviewable.payerName],
                ['Reference', reviewable.customerReference],
                ['Submitted', when(reviewable.submittedAt)],
              ]} />
              <p className="rounded-lg bg-muted p-3 text-xs text-muted-foreground">Check the amount, the date and the receiving account against your bank or wallet statement before approving.</p>
              <div className="flex gap-2">
                {can('orders:approve_payment') && <Button className="flex-1" onClick={() => act.mutate({ path: `payments/${reviewable.id}/approve`, msg: 'Payment approved' })} loading={act.isPending}><Check />Approve</Button>}
                {can('orders:reject_payment') && <Button className="flex-1" variant="danger" onClick={() => setDialog({ kind: 'reject', payment: reviewable })}><X />Reject</Button>}
              </div>
            </div>
          </div>
        </Card>
      )}

      <div className="grid gap-6 xl:grid-cols-[2fr_1fr]">
        <div className="space-y-6">
          <Card title="Items" padded={false}>
            <ul className="divide-y divide-border">
              {o.items.map((i) => (
                <li key={i.id} className="flex items-center gap-4 p-4">
                  {i.imageUrl ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={i.imageUrl} alt="" className="size-14 shrink-0 rounded-lg border border-border bg-muted object-cover" /> : <div className="size-14 shrink-0 rounded-lg bg-muted" />}
                  <div className="min-w-0 flex-1"><p className="truncate font-medium">{i.name}</p><p className="text-xs text-muted-foreground">{i.variantName ? `${i.variantName} · ` : ''}{i.sku}</p></div>
                  <p className="text-sm text-muted-foreground">{money(i.unitPrice, o.totals.currency)} × {i.quantity}</p>
                  <p className="w-24 text-right font-semibold tabular-nums">{money(i.lineTotal, o.totals.currency)}</p>
                </li>
              ))}
            </ul>
            <dl className="ml-auto max-w-xs space-y-1.5 border-t border-border p-4 text-sm">
              {([['Subtotal', o.totals.subtotal], [`Discount${o.totals.couponCode ? ` (${o.totals.couponCode})` : ''}`, o.totals.discount ? -o.totals.discount : 0], ['Shipping', o.totals.shipping], ['Tax', o.totals.tax]] as const).map(([k, v]) => (
                <div key={k} className="flex justify-between"><dt className="text-muted-foreground">{k}</dt><dd className="tabular-nums">{money(v, o.totals.currency)}</dd></div>
              ))}
              <div className="flex justify-between border-t border-border pt-2 text-base font-extrabold"><dt>Total</dt><dd className="tabular-nums">{money(o.totals.total, o.totals.currency)}</dd></div>
            </dl>
          </Card>

          <Card title="Payments" padded={false}>
            <ul className="divide-y divide-border">
              {o.payments.map((p) => (
                <li key={p.id} className="space-y-1 p-4 text-sm">
                  <div className="flex flex-wrap items-center gap-2"><span className="font-semibold">{PAYMENT_METHOD_LABEL[p.method] ?? p.method}</span><StatusPill value={p.status} /><span className="ml-auto tabular-nums">{money(p.amount, p.currency)}</span></div>
                  <p className="text-muted-foreground">
                    {[p.payerName && `Payer: ${p.payerName}`, p.customerReference && `Ref: ${p.customerReference}`, p.providerCaptureId && `Capture: ${p.providerCaptureId}`, p.submittedAt && `Submitted ${when(p.submittedAt)}`, p.reviewedAt && `Reviewed ${when(p.reviewedAt)}`].filter(Boolean).join(' · ') || 'No details submitted yet'}
                  </p>
                  {p.rejectionReason && <p className="text-promo">Rejected: {p.rejectionReason}</p>}
                </li>
              ))}
              {o.payments.length === 0 && <li className="p-4 text-sm text-muted-foreground">No payment attempts yet.</li>}
            </ul>
          </Card>

          <Card title="Timeline">
            <ol className="relative space-y-4 border-l border-border pl-5">
              {[...o.timeline].reverse().map((t, i) => (
                <li key={i} className="text-sm">
                  <span className="absolute -left-[5px] mt-1.5 size-2.5 rounded-full bg-gold" aria-hidden />
                  <p className="font-semibold">{labelOf(t.to)}</p>
                  <p className="text-xs text-muted-foreground">{when(t.at)} · {labelOf(t.actorType)}</p>
                  {t.note && <p className="mt-0.5 text-muted-foreground">{t.note}</p>}
                </li>
              ))}
            </ol>
          </Card>
        </div>

        <div className="space-y-6">
          <Card title="Customer">
            <KeyValue rows={[['Name', o.customer.name], ['Email', <a key="e" className="underline" href={`mailto:${o.customer.email}`}>{o.customer.email}</a>], ['Phone', o.customer.phone], ['Language', o.customer.locale.toUpperCase()], ['Account', o.userId ? 'Registered' : 'Guest checkout'], ['IP', o.placedFromIp]]} />
            {o.customerNote && <p className="mt-4 rounded-lg bg-muted p-3 text-sm"><span className="font-semibold">Customer note: </span>{o.customerNote}</p>}
          </Card>
          <Card title={o.fulfillmentMethod === 'DELIVERY' ? 'Delivery' : 'Office pickup'}>
            {o.shippingAddress ? (
              <address className="text-sm not-italic leading-relaxed">
                <p className="font-semibold">{o.shippingAddress.recipientName}</p>
                <p>{o.shippingAddress.phone}</p>
                <p>{o.shippingAddress.addressLine}</p>
                <p>{[o.shippingAddress.suco, o.shippingAddress.administrativePost, o.shippingAddress.municipality].filter(Boolean).join(', ')}</p>
                {o.shippingAddress.landmark && <p className="text-muted-foreground">Landmark: {o.shippingAddress.landmark}</p>}
              </address>
            ) : <p className="text-sm text-muted-foreground">Customer collects at the FoneHaus office.</p>}
            {(o.carrier || o.trackingNumber) && <p className="mt-3 text-sm"><span className="text-muted-foreground">Shipped with </span>{o.carrier} {o.trackingNumber && <span className="font-mono">{o.trackingNumber}</span>}</p>}
            {o.cancelReason && <p className="mt-3 text-sm text-promo">Cancelled: {o.cancelReason}</p>}
          </Card>
          <Card title="Internal note">
            <Textarea aria-label="Internal note" rows={4} placeholder="Visible to staff only" value={note ?? o.internalNote ?? ''} onChange={(e) => setNote(e.target.value)} disabled={!can('orders:update_status')} />
            {note !== null && note !== (o.internalNote ?? '') && <Button className="mt-2" size="sm" onClick={() => saveNote.mutate(note)} loading={saveNote.isPending}>Save note</Button>}
          </Card>
        </div>
      </div>

      <ConfirmDialog open={dialog?.kind === 'reject'} onOpenChange={(v) => !v && setDialog(null)} title="Reject this payment" description="The customer is e-mailed the reason and can upload a new receipt." confirmLabel="Reject payment" danger busy={act.isPending}
        onConfirm={() => text.trim().length >= 3 ? act.mutate({ path: `payments/${dialog?.payment?.id}/reject`, body: { reason: text.trim() }, msg: 'Payment rejected' }) : toast.error('Give a reason of at least 3 characters')}>
        <Field label="Reason shown to the customer" htmlFor="reason"><Textarea id="reason" value={text} onChange={(e) => setText(e.target.value)} maxLength={300} rows={3} placeholder="e.g. The amount on the receipt is lower than the order total" /></Field>
      </ConfirmDialog>

      <ConfirmDialog open={dialog?.kind === 'cancel'} onOpenChange={(v) => !v && setDialog(null)} title="Cancel this order" description="Reserved stock is released and the customer is notified. This cannot be undone." confirmLabel="Cancel order" danger busy={act.isPending}
        onConfirm={() => text.trim().length >= 3 ? act.mutate({ path: 'cancel', body: { reason: text.trim() }, msg: 'Order cancelled' }) : toast.error('Give a reason of at least 3 characters')}>
        <Field label="Reason" htmlFor="cancel-reason"><Textarea id="cancel-reason" value={text} onChange={(e) => setText(e.target.value)} maxLength={300} rows={3} /></Field>
      </ConfirmDialog>

      <ConfirmDialog open={dialog?.kind === 'cash'} onOpenChange={(v) => !v && setDialog(null)} title="Cash received at the office" description={`Confirm you received ${money(o.totals.total, o.totals.currency)} in cash. The order is then completed.`} confirmLabel="Mark as paid" busy={act.isPending}
        onConfirm={() => act.mutate({ path: 'cash-payment', body: { receivedAmount: o.totals.total, note: text.trim() || undefined }, msg: 'Cash payment recorded' })}>
        <Field label="Note (optional)" htmlFor="cash-note"><Input id="cash-note" value={text} onChange={(e) => setText(e.target.value)} maxLength={100} /></Field>
      </ConfirmDialog>

      <Modal open={dialog?.kind === 'fulfil'} onOpenChange={(v) => !v && setDialog(null)} title="Update fulfilment" description="The customer is e-mailed about the new status.">
        <div className="space-y-4">
          <Field label="New status" htmlFor="f-status"><Select id="f-status" value={fStatus} onChange={(e) => setFStatus(e.target.value)}>{nextSteps.map((s) => <option key={s} value={s}>{labelOf(s)}</option>)}</Select></Field>
          {fStatus === 'SHIPPED' && <div className="grid gap-3 sm:grid-cols-2"><Field label="Carrier" htmlFor="carrier"><Input id="carrier" value={carrier} onChange={(e) => setCarrier(e.target.value)} maxLength={80} /></Field><Field label="Tracking number" htmlFor="tracking"><Input id="tracking" value={tracking} onChange={(e) => setTracking(e.target.value)} maxLength={80} /></Field></div>}
          <Field label="Message to the customer (optional)" htmlFor="f-note"><Textarea id="f-note" rows={2} value={text} onChange={(e) => setText(e.target.value)} maxLength={300} /></Field>
          <div className="flex justify-end gap-2"><Button variant="ghost" onClick={() => setDialog(null)}>Cancel</Button><Button loading={act.isPending} onClick={() => act.mutate({ path: 'fulfillment', body: { status: fStatus, ...(fStatus === 'SHIPPED' ? { carrier: carrier.trim() || undefined, trackingNumber: tracking.trim() || undefined } : {}), note: text.trim() || undefined }, msg: `Order marked ${labelOf(fStatus).toLowerCase()}` })}>Save</Button></div>
        </div>
      </Modal>
    </>
  );
}
