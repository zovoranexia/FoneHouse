import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Prisma, type ActorType, type Order, type OrderItem, type OrderStatus, type PaymentMethod, type PaymentTransaction } from '@prisma/client';
import { DEFAULT_TIMEZONE, LOCALE_META, canTransitionOrder, isLocale } from '@fonehaus/shared';
import { StockService, type StockLine } from '../../catalog/stock.service';
import { PricingService } from '../../catalog/pricing.service';
import { AuditService } from '../../audit/audit.service';
import type { RequestContext } from '../../common/types';
import { AppConfig } from '../../config/app-config';
import { MailService } from '../../mail/mail.service';
import { PrismaService } from '../../prisma/prisma.service';
import { SettingsService } from '../../settings/settings.module';
import { CouponsService } from '../coupons/coupons.service';
import { formatUsd } from '../money';
import { PROOF_METHODS } from '../payments/payment-config.service';
import type { EmailKind } from '../../mail/email-templates';

export interface Actor {
  type: ActorType;
  id?: string | null;
}

export type OrderFull = Prisma.OrderGetPayload<{ include: { items: true; payments: true } }>;

const ORDER_INCLUDE = { items: true, payments: { orderBy: { createdAt: 'desc' as const } } } satisfies Prisma.OrderInclude;
const STAMP: Partial<Record<OrderStatus, keyof Prisma.OrderUpdateInput>> = {
  PAID: 'paidAt',
  SHIPPED: 'shippedAt',
  READY_FOR_PICKUP: 'readyForPickupAt',
  COMPLETED: 'completedAt',
  CANCELLED: 'cancelledAt',
};

export type FulfillmentTarget = 'PROCESSING' | 'SHIPPED' | 'READY_FOR_PICKUP' | 'COMPLETED';

/** Thrown inside a transaction to roll everything back while still reporting a typed reason to the caller. */
class RollbackSignal extends Error {
  constructor(readonly reason: 'OUT_OF_STOCK') {
    super(reason);
  }
}

/**
 * The order state machine. Every transition runs in one database transaction that first locks the order row
 * (SELECT … FOR UPDATE), so two staff members, a webhook and the expiry job can never act on the same order at
 * once. Stock, coupon and flash-sale counters move together with the status, and each change is written to
 * OrderStatusHistory (customer-visible timeline) — staff actions also go to the audit log.
 */
@Injectable()
export class OrderLifecycleService {
  private readonly logger = new Logger(OrderLifecycleService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly stock: StockService,
    private readonly pricing: PricingService,
    private readonly coupons: CouponsService,
    private readonly mail: MailService,
    private readonly audit: AuditService,
    private readonly settings: SettingsService,
    private readonly config: AppConfig,
  ) {}

  // ─── building blocks ─────────────────────────────────────────────────────

  async lock(tx: Prisma.TransactionClient, orderId: string): Promise<OrderFull> {
    await tx.$queryRaw`SELECT id FROM orders WHERE id = ${orderId}::uuid FOR UPDATE`;
    const order = await tx.order.findUnique({ where: { id: orderId }, include: ORDER_INCLUDE });
    if (!order) throw new NotFoundException('Order not found');
    return order;
  }

  private lines(order: { items: OrderItem[] }): StockLine[] {
    return order.items.filter((i) => i.variantId).map((i) => ({ variantId: i.variantId!, quantity: i.quantity }));
  }

  private async setStatus(tx: Prisma.TransactionClient, order: Order, to: OrderStatus, actor: Actor, note?: string, data: Prisma.OrderUpdateInput = {}, skipRuleCheck = false) {
    if (!skipRuleCheck && !canTransitionOrder(order.status, to)) {
      throw new ConflictException(`This order is ${order.status.replace(/_/g, ' ').toLowerCase()} and cannot move to ${to.replace(/_/g, ' ').toLowerCase()}`);
    }
    const stamp = STAMP[to];
    const updated = await tx.order.update({
      where: { id: order.id },
      data: { status: to, ...(stamp ? { [stamp]: new Date() } : {}), ...data },
      include: ORDER_INCLUDE,
    });
    await tx.orderStatusHistory.create({ data: { orderId: order.id, fromStatus: order.status, toStatus: to, note, actorType: actor.type, actorId: actor.id ?? null } });
    return updated;
  }

  /** The payment attempt that is currently waiting for money or a decision (at most one, enforced by a partial unique index). */
  openPayment(order: OrderFull): PaymentTransaction | undefined {
    return order.payments.find((p) => p.status === 'PENDING' || p.status === 'PROOF_SUBMITTED');
  }

  private async ensureOpenPayment(tx: Prisma.TransactionClient, order: OrderFull): Promise<PaymentTransaction> {
    return this.openPayment(order) ?? tx.paymentTransaction.create({ data: { orderId: order.id, method: order.paymentMethod, status: 'PENDING', amount: order.total, currency: order.currency } });
  }

  /** Reserved units leave the shelf, product sales counters go up, the payment and the order are marked paid. */
  private async settle(tx: Prisma.TransactionClient, order: OrderFull, payment: PaymentTransaction, actor: Actor, paymentData: Prisma.PaymentTransactionUncheckedUpdateInput, note: string) {
    await this.stock.commitSale(tx, this.lines(order), order.id, actor.id);
    const perProduct = new Map<string, number>();
    for (const i of order.items) if (i.productId) perProduct.set(i.productId, (perProduct.get(i.productId) ?? 0) + i.quantity);
    for (const [productId, qty] of perProduct) await tx.product.update({ where: { id: productId }, data: { soldCount: { increment: qty } }, select: { id: true } });

    await tx.paymentTransaction.update({
      where: { id: payment.id },
      data: { status: 'APPROVED', reviewedAt: new Date(), reviewedById: actor.type === 'STAFF' ? (actor.id ?? null) : null, rejectionReason: null, ...paymentData },
    });
    return this.setStatus(tx, order, 'PAID', actor, note);
  }

  // ─── customer submits proof (bank transfer / T-Pay / Mosan) ──────────────

  /** Returns the storage key of a replaced proof so the caller can delete the old file. */
  async submitProof(orderId: string, input: { customerReference: string; payerName?: string; file: { key: string; mimeType: string; originalName: string } }, actor: Actor): Promise<{ order: OrderFull; replacedKey: string | null }> {
    const result = await this.prisma.$transaction(async (tx) => {
      const order = await this.lock(tx, orderId);
      if (!PROOF_METHODS.includes(order.paymentMethod)) throw new BadRequestException('This order is not paid by bank transfer or mobile wallet');
      if (order.status !== 'AWAITING_PAYMENT' && order.status !== 'PAYMENT_UNDER_REVIEW') throw new ConflictException('This order no longer accepts payment details');

      const open = this.openPayment(order);
      const data = {
        customerReference: input.customerReference,
        payerName: input.payerName ?? null,
        proofUrl: input.file.key, // private storage key — only reachable through the staff proof endpoint
        proofMimeType: input.file.mimeType,
        proofOriginalName: input.file.originalName,
        submittedAt: new Date(),
        status: 'PROOF_SUBMITTED' as const,
        rejectionReason: null,
      };
      let replacedKey: string | null = null;
      if (open) {
        replacedKey = open.proofUrl;
        await tx.paymentTransaction.update({ where: { id: open.id }, data });
      } else {
        await tx.paymentTransaction.create({ data: { orderId, method: order.paymentMethod, amount: order.total, currency: order.currency, ...data } });
      }

      const updated = order.status === 'AWAITING_PAYMENT' ? await this.setStatus(tx, order, 'PAYMENT_UNDER_REVIEW', actor, 'Payment details submitted') : order;
      return { order: updated as OrderFull, replacedKey };
    });
    await this.notify(result.order, 'proofReceived');
    return result;
  }

  // ─── finance review ──────────────────────────────────────────────────────

  async approvePayment(orderId: string, paymentId: string, actor: Actor, ctx: RequestContext): Promise<OrderFull> {
    const order = await this.prisma.$transaction(async (tx) => {
      const o = await this.lock(tx, orderId);
      const payment = o.payments.find((p) => p.id === paymentId);
      if (!payment) throw new NotFoundException('Payment not found on this order');
      if (payment.status !== 'PROOF_SUBMITTED') throw new ConflictException(`This payment is ${payment.status.toLowerCase().replace(/_/g, ' ')}, not waiting for review`);
      if (o.status !== 'PAYMENT_UNDER_REVIEW') throw new ConflictException('The order is not waiting for payment review');
      return this.settle(tx, o, payment, actor, {}, 'Payment verified');
    });
    await this.audit.record(ctx, { action: 'payment.approve', entityType: 'Order', entityId: orderId, summary: `Approved payment for ${order.orderNumber} (${formatUsd(order.total)}, ${order.paymentMethod})`, after: { paymentId, amount: Number(order.total) } });
    await this.notify(order, 'paymentApproved');
    return order;
  }

  async rejectPayment(orderId: string, paymentId: string, reason: string, actor: Actor, ctx: RequestContext): Promise<OrderFull> {
    const order = await this.prisma.$transaction(async (tx) => {
      const o = await this.lock(tx, orderId);
      const payment = o.payments.find((p) => p.id === paymentId);
      if (!payment) throw new NotFoundException('Payment not found on this order');
      if (payment.status !== 'PROOF_SUBMITTED' || o.status !== 'PAYMENT_UNDER_REVIEW') throw new ConflictException('This payment is not waiting for review');

      await tx.paymentTransaction.update({ where: { id: payment.id }, data: { status: 'REJECTED', reviewedAt: new Date(), reviewedById: actor.id, rejectionReason: reason } });
      // Give the customer at least a day to send a corrected receipt before the hold expires.
      const minimum = new Date(Date.now() + 24 * 3_600_000);
      const expiresAt = o.expiresAt && o.expiresAt > minimum ? o.expiresAt : minimum;
      return this.setStatus(tx, o, 'AWAITING_PAYMENT', actor, `Payment rejected: ${reason}`, { expiresAt });
    });
    await this.audit.record(ctx, { action: 'payment.reject', entityType: 'Order', entityId: orderId, summary: `Rejected payment for ${order.orderNumber}: ${reason}`, after: { paymentId, reason } });
    await this.notify(order, 'paymentRejected', { reason });
    return order;
  }

  /** Cash at Office: the cashier took the money — order becomes PAID and, being handed over at the counter, COMPLETED. */
  async markCashPaid(orderId: string, input: { receivedAmount?: number; note?: string }, actor: Actor, ctx: RequestContext): Promise<OrderFull> {
    const order = await this.prisma.$transaction(async (tx) => {
      const o = await this.lock(tx, orderId);
      if (o.paymentMethod !== 'CASH_AT_OFFICE') throw new BadRequestException('Only Cash at Office orders can be marked as paid this way');
      if (o.status !== 'AWAITING_PAYMENT') throw new ConflictException(`This order is ${o.status.replace(/_/g, ' ').toLowerCase()}, not waiting for cash payment`);
      if (input.receivedAmount !== undefined && Math.round(input.receivedAmount * 100) !== Math.round(Number(o.total) * 100)) {
        throw new BadRequestException(`Received amount ${formatUsd(input.receivedAmount)} does not match the order total ${formatUsd(o.total)}`);
      }
      const payment = await this.ensureOpenPayment(tx, o);
      const paid = await this.settle(tx, o, payment, actor, { customerReference: input.note ? `Cash: ${input.note}`.slice(0, 120) : 'Cash at office' }, 'Cash received at the office');
      return this.setStatus(tx, paid, 'COMPLETED', actor, 'Handed over at the office');
    });
    await this.audit.record(ctx, { action: 'payment.cash_received', entityType: 'Order', entityId: orderId, summary: `Cash payment recorded for ${order.orderNumber} (${formatUsd(order.total)})`, after: { amount: Number(order.total) } });
    await this.notify(order, 'orderCompleted');
    return order;
  }

  // ─── gateway payments (PayPal, wallet webhooks) ──────────────────────────

  /**
   * A gateway reported a completed, verified payment. Idempotent: calling it again for an order that is already
   * paid does nothing. If the order had already been cancelled (the hold expired while the customer was paying) it
   * is revived when the stock can be re-reserved; otherwise the payment is flagged for a manual refund.
   */
  async gatewayPaid(orderId: string, details: { method: PaymentMethod; customerReference?: string; providerCaptureId?: string; providerPayload?: Prisma.InputJsonValue }): Promise<{ order: OrderFull; outcome: 'PAID' | 'ALREADY_PAID' | 'NEEDS_REFUND' }> {
    try {
      const done = await this.prisma.$transaction(async (tx) => {
        const o = await this.lock(tx, orderId);
        if (o.status !== 'AWAITING_PAYMENT' && o.status !== 'PAYMENT_UNDER_REVIEW' && o.status !== 'CANCELLED') return { order: o, outcome: 'ALREADY_PAID' as const };
        const actor: Actor = { type: 'SYSTEM' };

        let current = o;
        let revived = false;
        if (o.status === 'CANCELLED') {
          try {
            await this.stock.reserve(tx, this.lines(o), o.id, null);
          } catch (error) {
            if (error instanceof ConflictException) throw new RollbackSignal('OUT_OF_STOCK');
            throw error;
          }
          // The cancellation released these counters; take them back for the revived order.
          await this.reapplyFlashCounters(tx, o);
          // The cancellation also gave the coupon use back; without this, cancelling the revived order would release it a second time.
          if (o.couponId) await tx.coupon.update({ where: { id: o.couponId }, data: { usedCount: { increment: 1 } } });
          current = await this.setStatus(tx, o, 'AWAITING_PAYMENT', actor, 'Order revived: payment arrived after the hold expired', { cancelledAt: null, cancelReason: null }, true) as OrderFull;
          revived = true;
        }

        const payment = await this.ensureOpenPayment(tx, current);
        const settled = await this.settle(
          tx,
          current,
          payment,
          actor,
          { customerReference: details.customerReference, providerCaptureId: details.providerCaptureId, providerPayload: details.providerPayload, submittedAt: new Date() },
          revived ? 'Payment received (order revived)' : `Payment received via ${details.method}`,
        );
        return { order: settled as OrderFull, outcome: 'PAID' as const };
      });
      if (done.outcome === 'PAID') await this.notify(done.order, 'paymentApproved');
      return done;
    } catch (error) {
      if (!(error instanceof RollbackSignal)) throw error;
      // Money arrived for an order we can no longer fulfil. Record it loudly for finance.
      const order = await this.prisma.$transaction(async (tx) => {
        const o = await this.lock(tx, orderId);
        const payment = await this.ensureOpenPayment(tx, o);
        await tx.paymentTransaction.update({
          where: { id: payment.id },
          data: { status: 'FAILED', customerReference: details.customerReference, providerCaptureId: details.providerCaptureId, providerPayload: details.providerPayload, rejectionReason: 'Paid after the order was cancelled and the items are no longer in stock — refund required', submittedAt: new Date() },
        });
        return this.lock(tx, orderId);
      });
      this.logger.error(`ORPHANED PAYMENT for order ${order.orderNumber}: gateway ${details.method} confirmed payment but stock is gone — refund manually`);
      await this.audit.record({ actor: null, ip: null, userAgent: null }, { action: 'payment.orphaned', entityType: 'Order', entityId: orderId, summary: `Payment received for cancelled order ${order.orderNumber} that cannot be restored — refund required`, after: { method: details.method, captureId: details.providerCaptureId } });
      return { order, outcome: 'NEEDS_REFUND' };
    }
  }

  private async reapplyFlashCounters(tx: Prisma.TransactionClient, order: OrderFull): Promise<void> {
    for (const i of order.items) {
      if (!i.flashSaleId || !i.productId) continue;
      await tx.flashSaleProduct.updateMany({ where: { flashSaleId: i.flashSaleId, productId: i.productId }, data: { soldCount: { increment: i.quantity } } });
    }
  }

  // ─── fulfilment ──────────────────────────────────────────────────────────

  async fulfil(orderId: string, to: FulfillmentTarget, input: { carrier?: string; trackingNumber?: string; note?: string }, actor: Actor, ctx: RequestContext): Promise<OrderFull> {
    const order = await this.prisma.$transaction(async (tx) => {
      const o = await this.lock(tx, orderId);
      if (to === 'SHIPPED' && o.fulfillmentMethod !== 'DELIVERY') throw new BadRequestException('Only delivery orders can be shipped — use READY_FOR_PICKUP for pickup orders');
      if (to === 'READY_FOR_PICKUP' && o.fulfillmentMethod !== 'OFFICE_PICKUP') throw new BadRequestException('Only pickup orders can be marked ready for pickup — use SHIPPED for delivery orders');
      if (to === 'COMPLETED' && o.status === 'PAID') throw new BadRequestException('Start processing the order first');
      const data: Prisma.OrderUpdateInput = {};
      if (to === 'SHIPPED') {
        data.carrier = input.carrier ?? null;
        data.trackingNumber = input.trackingNumber ?? null;
      }
      if (to === 'READY_FOR_PICKUP') data.expiresAt = null; // paid already; nothing left to expire
      return this.setStatus(tx, o, to, actor, input.note, data);
    });
    await this.audit.record(ctx, { action: `order.${to.toLowerCase()}`, entityType: 'Order', entityId: orderId, summary: `${order.orderNumber} → ${to}`, after: { carrier: input.carrier, trackingNumber: input.trackingNumber } });
    const kind: Partial<Record<FulfillmentTarget, EmailKind>> = { SHIPPED: 'orderShipped', READY_FOR_PICKUP: 'readyForPickup', COMPLETED: 'orderCompleted' };
    const mailKind = kind[to];
    if (mailKind) await this.notify(order, mailKind, { carrier: input.carrier ?? '—', trackingNumber: input.trackingNumber ?? '—' });
    return order;
  }

  // ─── cancellation & expiry ───────────────────────────────────────────────

  /** Cancel an order and undo everything it held: reserved/sold stock, coupon use, flash-sale quota. */
  async cancel(orderId: string, reason: string, actor: Actor, ctx?: RequestContext, guard?: { onlyFrom: OrderStatus[]; onlyIfExpired?: boolean }): Promise<OrderFull> {
    const order = await this.prisma.$transaction(async (tx) => {
      const o = await this.lock(tx, orderId);
      // The caller decided on an earlier, unlocked read. Re-check now that the row is locked: a payment, a proof upload or a
      // rejection (which extends the hold) may have landed in between.
      if (guard && (!guard.onlyFrom.includes(o.status) || (guard.onlyIfExpired && !(o.expiresAt && o.expiresAt <= new Date())))) {
        throw new ConflictException('The order changed in the meantime');
      }
      if (!canTransitionOrder(o.status, 'CANCELLED')) throw new ConflictException(`A ${o.status.replace(/_/g, ' ').toLowerCase()} order cannot be cancelled`);

      const wasPaid = o.status === 'PAID' || o.status === 'PROCESSING';
      if (wasPaid) await this.stock.restock(tx, this.lines(o), o.id, actor.id, `Order cancelled: ${reason}`);
      else await this.stock.release(tx, this.lines(o), o.id, `Order cancelled: ${reason}`);

      for (const i of o.items) {
        if (i.flashSaleId && i.productId) await tx.flashSaleProduct.updateMany({ where: { flashSaleId: i.flashSaleId, productId: i.productId, soldCount: { gte: i.quantity } }, data: { soldCount: { decrement: i.quantity } } });
      }
      if (wasPaid) {
        const perProduct = new Map<string, number>();
        for (const i of o.items) if (i.productId) perProduct.set(i.productId, (perProduct.get(i.productId) ?? 0) + i.quantity);
        for (const [productId, qty] of perProduct) await tx.product.updateMany({ where: { id: productId, soldCount: { gte: qty } }, data: { soldCount: { decrement: qty } } });
      }
      if (o.couponId) await this.coupons.release(tx, o.couponId);

      for (const p of o.payments) {
        if (p.status === 'PENDING' || p.status === 'PROOF_SUBMITTED') await tx.paymentTransaction.update({ where: { id: p.id }, data: { status: 'CANCELLED' } });
        // Money was taken: record that it must go back. The refund itself happens outside the system.
        else if (p.status === 'APPROVED') await tx.paymentTransaction.update({ where: { id: p.id }, data: { status: 'REFUNDED' } });
      }
      return this.setStatus(tx, o, 'CANCELLED', actor, reason, { cancelReason: reason });
    });
    await this.pricing.invalidate();
    if (ctx) await this.audit.record(ctx, { action: 'order.cancel', entityType: 'Order', entityId: orderId, summary: `Cancelled ${order.orderNumber}: ${reason}`, after: { reason, refundRequired: order.payments.some((p) => p.status === 'REFUNDED') } });
    await this.notify(order, 'orderCancelled', { reason });
    return order;
  }

  /** Cancel unpaid orders whose hold has run out. Called every minute by the expiry job. */
  async expireUnpaid(limit = 50): Promise<number> {
    const due = await this.prisma.order.findMany({ where: { status: { in: ['PENDING', 'AWAITING_PAYMENT'] }, expiresAt: { lt: new Date() } }, select: { id: true }, take: limit, orderBy: { expiresAt: 'asc' } });
    let cancelled = 0;
    for (const { id } of due) {
      try {
        await this.cancel(id, 'The payment window expired', { type: 'SYSTEM' }, undefined, { onlyFrom: ['PENDING', 'AWAITING_PAYMENT'], onlyIfExpired: true });
        cancelled++;
      } catch (error) {
        // Someone paid or cancelled it in the meantime — fine.
        if (!(error instanceof ConflictException)) this.logger.error(`Could not expire order ${id}: ${(error as Error).message}`);
      }
    }
    return cancelled;
  }

  // ─── notifications ───────────────────────────────────────────────────────

  async notify(order: Pick<Order, 'orderNumber' | 'customerEmail' | 'customerName' | 'locale' | 'total' | 'expiresAt'>, kind: EmailKind, extra: { reason?: string; carrier?: string; trackingNumber?: string } = {}): Promise<void> {
    try {
      const office = await this.settings.getValue<{ addressLine?: string; name?: string }>('store.office', {});
      const locale = isLocale(order.locale) ? order.locale : 'en';
      const when = order.expiresAt ? new Intl.DateTimeFormat(LOCALE_META[locale].intl, { dateStyle: 'medium', timeStyle: 'short', timeZone: DEFAULT_TIMEZONE }).format(order.expiresAt) : '';
      this.mail.queue(order.customerEmail, kind, order.locale, {
        name: order.customerName.split(' ')[0] ?? order.customerName,
        orderNumber: order.orderNumber,
        total: formatUsd(order.total),
        trackUrl: `${this.config.webUrl}/track-order?order=${encodeURIComponent(order.orderNumber)}`,
        expiresAt: when,
        office: [office.name, office.addressLine].filter(Boolean).join(', '),
        ...extra,
      });
    } catch (error) {
      this.logger.warn(`Notification ${kind} for ${order.orderNumber} skipped: ${(error as Error).message}`);
    }
  }
}
