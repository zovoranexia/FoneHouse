import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { Prisma, type PaymentMethod } from '@prisma/client';
import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Principal } from '../../common/types';
import { AuditService } from '../../audit/audit.service';
import { PrismaService } from '../../prisma/prisma.service';
import { OrderAccessService } from '../orders/order-access.service';
import { OrderLifecycleService } from '../orders/order-lifecycle.service';
import { DETAIL_INCLUDE } from '../orders/order-view.service';
import { PaymentConfigService, WALLET_METHODS } from './payment-config.service';
import { PayPalService } from './paypal.service';

const WALLET_TOLERANCE_SECONDS = 300;

interface PayPalWebhookEvent {
  id: string;
  event_type: string;
  resource?: { id?: string; custom_id?: string; status?: string; amount?: { currency_code: string; value: string }; invoice_id?: string };
}

export interface WalletCallback {
  eventId: string;
  orderNumber: string;
  transactionId: string;
  amount: number | string;
  currency: string;
  status: 'SUCCESS' | 'FAILED';
}

/**
 * Gateway payments: PayPal (create → customer approves → capture, plus webhook as a safety net) and the T-Pay /
 * Mosan signed-callback contract. Order state is only ever changed through OrderLifecycleService.gatewayPaid(),
 * which is idempotent, so the browser capture call and the webhook can race without double-processing.
 */
@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly access: OrderAccessService,
    private readonly lifecycle: OrderLifecycleService,
    private readonly paymentConfig: PaymentConfigService,
    private readonly paypal: PayPalService,
    private readonly audit: AuditService,
  ) {}

  // ─── PayPal: customer flow ───────────────────────────────────────────────

  /** Step 1 — open (or re-open) the PayPal order for one of ours. Returns what the PayPal buttons need. */
  async paypalCreate(orderNumber: string, contact: string | undefined, principal: Principal | undefined) {
    const order = await this.access.find(orderNumber, contact, principal);
    if (order.paymentMethod !== 'PAYPAL') throw new BadRequestException('This order is not paid with PayPal');
    if (order.status !== 'AWAITING_PAYMENT') throw new ConflictException('This order is not waiting for payment');
    const row = await this.paymentConfig.usableRow('PAYPAL');
    const creds = this.paypal.credentials(row);

    let payment = order.payments.find((p) => p.status === 'PENDING');
    if (!payment) payment = await this.prisma.paymentTransaction.create({ data: { orderId: order.id, method: 'PAYPAL', status: 'PENDING', amount: order.total, currency: order.currency } });

    if (!payment.providerOrderId) {
      const attempt = String(order.payments.length);
      const providerOrderId = await this.paypal.createOrder(creds, order, attempt);
      payment = await this.prisma.paymentTransaction.update({ where: { id: payment.id }, data: { providerOrderId } });
    }
    return { paypalOrderId: payment.providerOrderId!, clientId: creds.clientId, environment: creds.environment, currency: order.currency, amount: Number(order.total) };
  }

  /** Step 2 — after the customer approved in PayPal, capture the money and mark the order paid. */
  async paypalCapture(orderNumber: string, contact: string | undefined, principal: Principal | undefined, paypalOrderId: string) {
    const order = await this.access.find(orderNumber, contact, principal);
    if (order.paymentMethod !== 'PAYPAL') throw new BadRequestException('This order is not paid with PayPal');

    const payment = order.payments.find((p) => p.providerOrderId === paypalOrderId);
    if (!payment) throw new BadRequestException('That PayPal payment does not belong to this order');
    if (payment.status === 'APPROVED') return { status: 'PAID' as const, orderNumber: order.orderNumber };
    if (payment.status === 'REFUNDED') throw new ConflictException('This payment has been refunded and cannot be captured again');
    if (order.status !== 'AWAITING_PAYMENT' && order.status !== 'CANCELLED') throw new ConflictException('This order is not waiting for payment');

    const row = await this.paymentConfig.usableRow('PAYPAL');
    const creds = this.paypal.credentials(row);
    const result = await this.paypal.captureOrder(creds, paypalOrderId, order.orderNumber);
    const capture = result.capture;

    if (!capture || result.status === 'FAILED') {
      await this.prisma.paymentTransaction.update({ where: { id: payment.id }, data: { status: 'FAILED', providerPayload: result.raw as Prisma.InputJsonValue, rejectionReason: 'PayPal could not capture the payment' } });
      throw new BadRequestException('PayPal could not complete the payment. You have not been charged — please try again or choose another method.');
    }
    if (capture.status !== 'COMPLETED') {
      // e.g. PENDING (eCheck / review): money is not final. The PAYMENT.CAPTURE.COMPLETED webhook finishes the job.
      await this.prisma.paymentTransaction.update({ where: { id: payment.id }, data: { providerCaptureId: capture.id, providerPayload: result.raw as Prisma.InputJsonValue } });
      return { status: 'PENDING' as const, orderNumber: order.orderNumber };
    }

    await this.assertCaptureMatches(order, capture);
    const outcome = await this.lifecycle.gatewayPaid(order.id, { method: 'PAYPAL', providerCaptureId: capture.id, providerPayload: result.raw as Prisma.InputJsonValue, customerReference: `PayPal ${capture.id}` });
    return { status: outcome.outcome === 'NEEDS_REFUND' ? ('NEEDS_REFUND' as const) : ('PAID' as const), orderNumber: order.orderNumber };
  }

  /** Never trust "COMPLETED" alone: the captured amount, currency and order link must match what we asked for. */
  private async assertCaptureMatches(order: { id: string; orderNumber: string; total: Prisma.Decimal; currency: string }, capture: { id: string; amount?: { currency_code: string; value: string }; customId?: string }) {
    const amountOk = capture.amount && capture.amount.currency_code === order.currency && Math.round(Number(capture.amount.value) * 100) === Math.round(Number(order.total) * 100);
    const linkOk = !capture.customId || capture.customId === order.id;
    if (amountOk && linkOk) return;
    this.logger.error(`PayPal capture ${capture.id} does not match order ${order.orderNumber}: ${JSON.stringify({ capture: capture.amount, expected: `${order.total} ${order.currency}`, customId: capture.customId })}`);
    await this.audit.record({ actor: null, ip: null, userAgent: null }, { action: 'payment.mismatch', entityType: 'Order', entityId: order.id, summary: `PayPal capture ${capture.id} does not match order ${order.orderNumber} — NOT marked paid, review manually`, after: { capture: capture.amount, customId: capture.customId } });
    throw new ConflictException('The captured payment does not match this order. Our team has been alerted — please contact support with your order number.');
  }

  // ─── PayPal: webhook ─────────────────────────────────────────────────────

  async paypalWebhook(headers: Record<string, string | string[] | undefined>, rawBody: Buffer | undefined): Promise<{ received: true; result: string }> {
    if (!rawBody) throw new BadRequestException('Empty body');
    let event: PayPalWebhookEvent;
    try {
      event = JSON.parse(rawBody.toString('utf8')) as PayPalWebhookEvent;
    } catch {
      throw new BadRequestException('Invalid JSON');
    }
    if (!event?.id || !event.event_type) throw new BadRequestException('Not a PayPal event');

    const row = await this.paymentConfig.row('PAYPAL');
    if (!(await this.paypal.verifyWebhook(this.paypal.credentials(row), headers, event))) {
      throw new UnauthorizedException('Webhook signature could not be verified');
    }

    return this.processOnce('PAYPAL', event.id, event.event_type, event, async () => {
      const r = event.resource ?? {};
      switch (event.event_type) {
        case 'PAYMENT.CAPTURE.COMPLETED': {
          const order = await this.findOrderForCapture(r.custom_id, r.invoice_id);
          if (!order) return 'no matching order';
          if (order.paymentMethod !== 'PAYPAL') return 'order is not a PayPal order';
          await this.assertCaptureMatches(order, { id: r.id ?? '', amount: r.amount, customId: r.custom_id });
          const out = await this.lifecycle.gatewayPaid(order.id, { method: 'PAYPAL', providerCaptureId: r.id, providerPayload: event as unknown as Prisma.InputJsonValue, customerReference: `PayPal ${r.id}` });
          return `order ${order.orderNumber}: ${out.outcome}`;
        }
        case 'PAYMENT.CAPTURE.DENIED':
        case 'PAYMENT.CAPTURE.DECLINED': {
          const order = await this.findOrderForCapture(r.custom_id, r.invoice_id);
          if (order) await this.prisma.paymentTransaction.updateMany({ where: { orderId: order.id, method: 'PAYPAL', status: 'PENDING' }, data: { status: 'FAILED', rejectionReason: 'PayPal declined the payment', providerPayload: event as unknown as Prisma.InputJsonValue } });
          return 'capture declined';
        }
        case 'PAYMENT.CAPTURE.REFUNDED':
        case 'PAYMENT.CAPTURE.REVERSED': {
          // Money went back to the customer outside our system: record it; staff decide what happens to the order.
          const tx = r.id ? await this.prisma.paymentTransaction.findUnique({ where: { providerCaptureId: r.id }, select: { id: true, orderId: true } }) : null;
          if (tx) {
            await this.prisma.paymentTransaction.update({ where: { id: tx.id }, data: { status: 'REFUNDED' } });
            await this.audit.record({ actor: null, ip: null, userAgent: null }, { action: 'payment.refunded_externally', entityType: 'Order', entityId: tx.orderId, summary: `PayPal reported ${event.event_type} for capture ${r.id}`, after: { captureId: r.id } });
          }
          return 'refund recorded';
        }
        default:
          return 'ignored';
      }
    });
  }

  private findOrderForCapture(customId: string | undefined, invoiceId: string | undefined) {
    if (customId && /^[0-9a-f-]{36}$/i.test(customId)) return this.prisma.order.findUnique({ where: { id: customId } });
    if (invoiceId) return this.prisma.order.findUnique({ where: { orderNumber: invoiceId } });
    return Promise.resolve(null);
  }

  // ─── T-Pay / Mosan: signed callback ──────────────────────────────────────

  /**
   * Generic merchant callback for the wallets' API mode. The provider (or a bridge in front of it) POSTs JSON with
   *   X-FoneHaus-Timestamp: <unix seconds>
   *   X-FoneHaus-Signature: hex( HMAC-SHA256( webhookSecret, "<timestamp>.<raw body>" ) )
   * Body: { eventId, orderNumber, transactionId, amount, currency, status: "SUCCESS" | "FAILED" }.
   * This is OUR contract — adapt the mapping once the providers' official merchant API specs are available.
   */
  async walletWebhook(provider: 'TPAY' | 'MOSAN', headers: Record<string, string | string[] | undefined>, rawBody: Buffer | undefined) {
    if (!rawBody) throw new BadRequestException('Empty body');
    const row = await this.paymentConfig.row(provider);
    if (!row.isEnabled || row.integrationMode !== 'API') throw new ForbiddenException('Callbacks are not enabled for this payment method');
    const secret = this.paymentConfig.secretsOf(row).webhookSecret;
    if (!secret) throw new ForbiddenException('No webhook secret configured');

    const header = (n: string) => (Array.isArray(headers[n]) ? (headers[n] as string[])[0] : (headers[n] as string | undefined));
    const timestamp = header('x-fonehaus-timestamp');
    const signature = header('x-fonehaus-signature');
    if (!timestamp || !signature || !/^\d{9,12}$/.test(timestamp) || Math.abs(Date.now() / 1000 - Number(timestamp)) > WALLET_TOLERANCE_SECONDS) {
      throw new UnauthorizedException('Missing, malformed or stale signature timestamp');
    }
    const expected = createHmac('sha256', secret).update(`${timestamp}.`).update(rawBody).digest('hex');
    const a = Buffer.from(signature.toLowerCase());
    const b = Buffer.from(expected);
    if (a.length !== b.length || !timingSafeEqual(a, b)) throw new UnauthorizedException('Invalid signature');

    let body: WalletCallback;
    try {
      body = JSON.parse(rawBody.toString('utf8')) as WalletCallback;
    } catch {
      throw new BadRequestException('Invalid JSON');
    }
    if (!body.eventId || !body.orderNumber || !body.transactionId || (body.status !== 'SUCCESS' && body.status !== 'FAILED')) throw new BadRequestException('Missing fields');

    return this.processOnce(provider, String(body.eventId), `wallet.${body.status.toLowerCase()}`, body, async () => {
      const order = await this.prisma.order.findUnique({ where: { orderNumber: body.orderNumber }, include: DETAIL_INCLUDE });
      if (!order || order.paymentMethod !== provider) return 'no matching order';

      if (body.status === 'FAILED') {
        await this.prisma.paymentTransaction.updateMany({ where: { orderId: order.id, status: 'PENDING' }, data: { status: 'FAILED', customerReference: body.transactionId, rejectionReason: 'The wallet reported a failed payment' } });
        return 'failed recorded';
      }
      const amountOk = Math.round(Number(body.amount) * 100) === Math.round(Number(order.total) * 100) && String(body.currency).toUpperCase() === order.currency;
      if (!amountOk) {
        await this.audit.record({ actor: null, ip: null, userAgent: null }, { action: 'payment.mismatch', entityType: 'Order', entityId: order.id, summary: `${provider} callback amount ${body.amount} ${body.currency} ≠ order total ${order.total} ${order.currency} — NOT marked paid`, after: { transactionId: body.transactionId } });
        throw new ConflictException('Amount does not match the order');
      }
      const out = await this.lifecycle.gatewayPaid(order.id, { method: provider, customerReference: body.transactionId, providerPayload: body as unknown as Prisma.InputJsonValue });
      return `order ${order.orderNumber}: ${out.outcome}`;
    });
  }

  // ─── shared: webhook de-duplication ──────────────────────────────────────

  /** Process a webhook event at most once to completion; re-deliveries of finished events are acknowledged and skipped. */
  private async processOnce(provider: PaymentMethod, eventId: string, eventType: string, payload: unknown, handler: () => Promise<string>) {
    try {
      await this.prisma.paymentWebhookEvent.create({ data: { provider, eventId, eventType, payload: payload as Prisma.InputJsonValue } });
    } catch (error) {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')) throw error;
      const existing = await this.prisma.paymentWebhookEvent.findUnique({ where: { provider_eventId: { provider, eventId } } });
      if (existing?.processedAt) return { received: true as const, result: 'duplicate' };
      // A previous attempt failed half-way: fall through and retry it.
    }
    try {
      const result = await handler();
      await this.prisma.paymentWebhookEvent.update({ where: { provider_eventId: { provider, eventId } }, data: { processedAt: new Date(), error: null } });
      return { received: true as const, result };
    } catch (error) {
      await this.prisma.paymentWebhookEvent.update({ where: { provider_eventId: { provider, eventId } }, data: { error: String((error as Error).message).slice(0, 500) } });
      throw error; // non-2xx makes the provider retry later
    }
  }
}

export { WALLET_METHODS };
