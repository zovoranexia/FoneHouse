import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { Locale } from '@fonehaus/shared';
import { AuditService } from '../../audit/audit.service';
import type { Paginated, Principal, RequestContext } from '../../common/types';
import { paginated } from '../../common/utils';
import { PrismaService } from '../../prisma/prisma.service';
import { StorageService } from '../../uploads/storage.service';
import { DocumentsService } from './documents.service';
import { OrderAccessService } from './order-access.service';
import { OrderLifecycleService } from './order-lifecycle.service';
import { DETAIL_INCLUDE, OrderViewService } from './order-view.service';
import type { AdminOrderListQuery, CustomerOrderListQuery } from './orders.dto';

@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: OrderAccessService,
    private readonly lifecycle: OrderLifecycleService,
    private readonly view: OrderViewService,
    private readonly storage: StorageService,
    private readonly documents: DocumentsService,
    private readonly audit: AuditService,
  ) {}

  // ─── customer ────────────────────────────────────────────────────────────

  async track(orderNumber: string, contact: string | undefined, principal: Principal | undefined, locale: Locale) {
    return this.view.customer(await this.access.find(orderNumber, contact, principal), locale);
  }

  /**
   * Receive a payment receipt (image/PDF) plus the customer's transfer/transaction reference.
   * The file is stored privately and judged by its content, never by the file name the browser sent.
   */
  async submitProof(
    orderNumber: string,
    input: { contact?: string; reference: string; payerName?: string },
    file: Express.Multer.File | undefined,
    principal: Principal | undefined,
    locale: Locale,
  ) {
    if (!file) throw new BadRequestException('Attach your payment receipt (JPEG, PNG, WebP or PDF) in the "file" field');
    const order = await this.access.find(orderNumber, input.contact, principal);

    // Fail early, before writing anything, if the order cannot take a receipt.
    if (order.status !== 'AWAITING_PAYMENT' && order.status !== 'PAYMENT_UNDER_REVIEW') throw new BadRequestException('This order is not waiting for payment');

    const stored = await this.storage.save(file.buffer, { folder: 'payment-proof', visibility: 'private', allow: 'image-or-pdf', originalName: file.originalname });
    try {
      const { order: updated, replacedKey } = await this.lifecycle.submitProof(
        order.id,
        { customerReference: input.reference, payerName: input.payerName, file: { key: stored.key, mimeType: stored.mimeType, originalName: stored.originalName } },
        { type: principal && order.userId === principal.id ? 'CUSTOMER' : 'SYSTEM', id: principal?.id },
      );
      if (replacedKey) await this.storage.deletePrivate(replacedKey);
      const detail = await this.prisma.order.findUniqueOrThrow({ where: { id: updated.id }, include: DETAIL_INCLUDE });
      return this.view.customer(detail, locale);
    } catch (error) {
      await this.storage.deletePrivate(stored.key); // do not leave an orphaned file behind
      throw error;
    }
  }

  async accountList(userId: string, query: CustomerOrderListQuery, locale: Locale): Promise<Paginated<unknown>> {
    const where: Prisma.OrderWhereInput = { userId, status: query.status };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.order.findMany({ where, include: DETAIL_INCLUDE, orderBy: { createdAt: 'desc' }, skip: query.skip, take: query.limit }),
      this.prisma.order.count({ where }),
    ]);
    const items = await Promise.all(rows.map((o) => this.view.customer(o, locale)));
    return paginated(items, total, query.page, query.limit);
  }

  async accountCancel(orderNumber: string, principal: Principal, reason: string | undefined, locale: Locale) {
    const order = await this.access.find(orderNumber, undefined, principal);
    if (order.status !== 'AWAITING_PAYMENT') throw new BadRequestException('You can only cancel an order that has not been paid or submitted for review. Please contact support.');
    await this.lifecycle.cancel(order.id, reason ? `Cancelled by customer: ${reason}` : 'Cancelled by customer', { type: 'CUSTOMER', id: principal.id }, undefined, { onlyFrom: ['AWAITING_PAYMENT'] });
    return this.view.customer(await this.prisma.order.findUniqueOrThrow({ where: { id: order.id }, include: DETAIL_INCLUDE }), locale);
  }

  // ─── staff ───────────────────────────────────────────────────────────────

  async adminList(query: AdminOrderListQuery) {
    const where: Prisma.OrderWhereInput = {
      status: query.status,
      paymentMethod: query.paymentMethod,
      fulfillmentMethod: query.fulfillmentMethod,
      createdAt: query.from || query.to ? { gte: query.from, lt: query.to } : undefined,
    };
    if (query.search) {
      const s = query.search.trim();
      where.OR = [
        { orderNumber: { contains: s.toUpperCase() } },
        { customerEmail: { contains: s, mode: 'insensitive' } },
        { customerName: { contains: s, mode: 'insensitive' } },
        { customerPhone: { contains: s } },
      ];
    }
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.order.findMany({ where, orderBy: { createdAt: 'desc' }, skip: query.skip, take: query.limit, include: { payments: { orderBy: { createdAt: 'desc' }, take: 1 }, _count: { select: { items: true } } } }),
      this.prisma.order.count({ where }),
    ]);
    return paginated(rows.map((r) => this.view.adminRow(r)), total, query.page, query.limit);
  }

  async adminGet(id: string) {
    const order = await this.prisma.order.findUnique({ where: { id }, include: DETAIL_INCLUDE });
    if (!order) throw new NotFoundException('Order not found');
    return this.view.admin(order);
  }

  async setInternalNote(id: string, note: string | null, ctx: RequestContext) {
    const before = await this.prisma.order.findUnique({ where: { id }, select: { internalNote: true, orderNumber: true } });
    if (!before) throw new NotFoundException('Order not found');
    await this.prisma.order.update({ where: { id }, data: { internalNote: note } });
    await this.audit.record(ctx, { action: 'order.note', entityType: 'Order', entityId: id, summary: `Updated internal note on ${before.orderNumber}`, before: { internalNote: before.internalNote }, after: { internalNote: note } });
    return this.adminGet(id);
  }

  /** Staff-only: stream a stored receipt. Every view is audit-logged — receipts contain bank and phone details. */
  async readProof(orderId: string, paymentId: string, ctx: RequestContext): Promise<{ buffer: Buffer; mimeType: string; fileName: string }> {
    const payment = await this.prisma.paymentTransaction.findFirst({ where: { id: paymentId, orderId }, include: { order: { select: { orderNumber: true } } } });
    if (!payment?.proofUrl) throw new NotFoundException('No payment proof stored for this payment');
    let buffer: Buffer;
    try {
      buffer = await this.storage.readPrivate(payment.proofUrl);
    } catch {
      throw new NotFoundException('The proof file is missing from storage');
    }
    await this.audit.record(ctx, { action: 'payment.proof_view', entityType: 'Order', entityId: orderId, summary: `Viewed payment proof of ${payment.order.orderNumber}`, after: { paymentId } });
    return { buffer, mimeType: payment.proofMimeType ?? 'application/octet-stream', fileName: payment.proofOriginalName ?? 'proof' };
  }

  /** Run the unpaid-order expiry sweep right now (it also runs every minute on its own). */
  async expireNow(ctx: RequestContext): Promise<{ cancelled: number }> {
    const cancelled = await this.lifecycle.expireUnpaid(200);
    await this.audit.record(ctx, { action: 'order.expire_sweep', entityType: 'Order', summary: `Manual expiry sweep cancelled ${cancelled} order(s)` });
    return { cancelled };
  }

  async adminDocuments(id: string) {
    const order = await this.prisma.order.findUnique({ where: { id }, select: { id: true, paymentMethod: true, status: true, paidAt: true } });
    if (!order) throw new NotFoundException('Order not found');
    // Short-lived: the admin UI opens these straight away in a new tab.
    return {
      slipUrl: order.paymentMethod === 'CASH_AT_OFFICE' && order.status === 'AWAITING_PAYMENT' ? this.documents.url(order.id, 'slip', 3600) : null,
      receiptUrl: order.paidAt && order.status !== 'CANCELLED' ? this.documents.url(order.id, 'receipt', 3600) : null,
    };
  }
}
