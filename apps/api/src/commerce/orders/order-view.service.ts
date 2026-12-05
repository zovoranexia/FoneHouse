import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { findMunicipality, resolveLocalized, type Locale, type ShippingAddressSnapshot } from '@fonehaus/shared';
import { SettingsService } from '../../settings/settings.module';
import { PaymentConfigService, PROOF_METHODS } from '../payments/payment-config.service';
import { DocumentsService } from './documents.service';

export type OrderDetail = Prisma.OrderGetPayload<{ include: { items: true; payments: true; history: true } }>;

export const DETAIL_INCLUDE = {
  items: true,
  payments: { orderBy: { createdAt: 'desc' as const } },
  history: { orderBy: { createdAt: 'asc' as const } },
} satisfies Prisma.OrderInclude;

const n = (v: Prisma.Decimal | null | undefined) => (v === null || v === undefined ? null : Number(v));

/** Builds the JSON shapes returned to customers (checkout, tracking, account) and to staff. */
@Injectable()
export class OrderViewService {
  constructor(
    private readonly documents: DocumentsService,
    private readonly paymentConfig: PaymentConfigService,
    private readonly settings: SettingsService,
  ) {}

  private items(order: OrderDetail, locale: Locale) {
    return order.items.map((i) => ({
      name: resolveLocalized(i.productName, locale),
      variantName: resolveLocalized(i.variantName, locale),
      sku: i.sku,
      imageUrl: i.imageUrl,
      attributes: i.attributes,
      quantity: i.quantity,
      unitPrice: Number(i.unitPrice),
      compareAtPrice: n(i.compareAtPrice),
      lineTotal: Number(i.lineTotal),
    }));
  }

  private totals(order: OrderDetail) {
    return {
      currency: order.currency,
      subtotal: Number(order.subtotal),
      discount: Number(order.discountTotal),
      shipping: Number(order.shippingTotal),
      tax: Number(order.taxTotal),
      total: Number(order.total),
      couponCode: order.couponCode,
    };
  }

  /**
   * What a customer may see about their order. Deliberately omits the full address, e-mail, phone, internal notes,
   * payer details and proof files — people reach this view with just an order number plus one contact detail.
   */
  async customer(order: OrderDetail, locale: Locale) {
    const latest = order.payments[0];
    const [method, office] = await Promise.all([
      this.paymentConfig.row(order.paymentMethod).catch(() => null),
      this.settings.getValue<Record<string, unknown>>('store.office', {}),
    ]);
    const address = order.shippingAddress as unknown as ShippingAddressSnapshot | null;
    const canPay = order.status === 'AWAITING_PAYMENT' || order.status === 'PAYMENT_UNDER_REVIEW';

    return {
      orderNumber: order.orderNumber,
      status: order.status,
      placedAt: order.createdAt,
      expiresAt: order.status === 'AWAITING_PAYMENT' ? order.expiresAt : null,
      customerFirstName: order.customerName.split(' ')[0],
      fulfillmentMethod: order.fulfillmentMethod,
      items: this.items(order, locale),
      totals: this.totals(order),
      payment: {
        method: order.paymentMethod,
        methodName: method ? resolveLocalized(method.displayName, locale) : order.paymentMethod,
        status: latest?.status ?? 'PENDING',
        rejectionReason: latest?.status === 'REJECTED' ? latest.rejectionReason : null,
        paidAt: order.paidAt,
        // The customer may (re)send a receipt while the order is open and the method works that way.
        canUploadProof: PROOF_METHODS.includes(order.paymentMethod) && canPay,
        canPayWithPayPal: order.paymentMethod === 'PAYPAL' && order.status === 'AWAITING_PAYMENT',
        proofSubmittedAt: latest?.submittedAt ?? null,
        instructions: method ? this.paymentConfig.toPublic(method, locale, office) : null,
      },
      shipping: order.fulfillmentMethod === 'DELIVERY' ? { municipality: address ? (findMunicipality(address.municipality)?.name ?? address.municipality) : null, carrier: order.carrier, trackingNumber: order.trackingNumber, shippedAt: order.shippedAt } : null,
      pickup: order.fulfillmentMethod === 'OFFICE_PICKUP' ? { office: { name: office.name, addressLine: office.addressLine, mapUrl: office.mapUrl, openingHours: resolveLocalized(office.openingHours, locale) }, readyAt: order.readyForPickupAt } : null,
      cancelReason: order.status === 'CANCELLED' ? order.cancelReason : null,
      canCancel: order.status === 'AWAITING_PAYMENT',
      timeline: order.history.map((h) => ({ status: h.toStatus, at: h.createdAt, note: h.note })),
      documents: this.documents.linksFor(order),
    };
  }

  /** Full detail for the backoffice, including contact data, proofs and internal notes. */
  admin(order: OrderDetail, locale: Locale = 'en') {
    return {
      id: order.id,
      orderNumber: order.orderNumber,
      status: order.status,
      createdAt: order.createdAt,
      updatedAt: order.updatedAt,
      userId: order.userId,
      customer: { name: order.customerName, email: order.customerEmail, phone: order.customerPhone, locale: order.locale },
      fulfillmentMethod: order.fulfillmentMethod,
      shippingAddress: order.shippingAddress,
      shippingZoneId: order.shippingZoneId,
      paymentMethod: order.paymentMethod,
      items: order.items.map((i, idx) => ({ ...this.items(order, locale)[idx], id: i.id, productId: i.productId, variantId: i.variantId, flashSaleId: i.flashSaleId })),
      totals: this.totals(order),
      customerNote: order.customerNote,
      internalNote: order.internalNote,
      expiresAt: order.expiresAt,
      paidAt: order.paidAt,
      shippedAt: order.shippedAt,
      readyForPickupAt: order.readyForPickupAt,
      completedAt: order.completedAt,
      cancelledAt: order.cancelledAt,
      cancelReason: order.cancelReason,
      carrier: order.carrier,
      trackingNumber: order.trackingNumber,
      placedFromIp: order.placedFromIp,
      payments: order.payments.map((p) => ({
        id: p.id,
        method: p.method,
        status: p.status,
        amount: Number(p.amount),
        currency: p.currency,
        customerReference: p.customerReference,
        payerName: p.payerName,
        hasProof: !!p.proofUrl,
        proofMimeType: p.proofMimeType,
        proofOriginalName: p.proofOriginalName,
        proofPath: p.proofUrl ? `/api/admin/orders/${order.id}/payments/${p.id}/proof` : null,
        submittedAt: p.submittedAt,
        providerOrderId: p.providerOrderId,
        providerCaptureId: p.providerCaptureId,
        reviewedById: p.reviewedById,
        reviewedAt: p.reviewedAt,
        rejectionReason: p.rejectionReason,
        createdAt: p.createdAt,
      })),
      timeline: order.history.map((h) => ({ from: h.fromStatus, to: h.toStatus, at: h.createdAt, note: h.note, actorType: h.actorType, actorId: h.actorId })),
    };
  }

  /** Row shape for the admin order table. */
  adminRow(o: Prisma.OrderGetPayload<{ include: { payments: { orderBy: { createdAt: 'desc' }; take: 1 }; _count: { select: { items: true } } } }>) {
    return {
      id: o.id,
      orderNumber: o.orderNumber,
      status: o.status,
      createdAt: o.createdAt,
      customerName: o.customerName,
      customerEmail: o.customerEmail,
      customerPhone: o.customerPhone,
      fulfillmentMethod: o.fulfillmentMethod,
      paymentMethod: o.paymentMethod,
      paymentStatus: o.payments[0]?.status ?? null,
      itemCount: o._count.items,
      total: Number(o.total),
      currency: o.currency,
      expiresAt: o.expiresAt,
    };
  }
}
