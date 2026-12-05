/**
 * String-literal mirrors of the enums in apps/api/prisma/schema.prisma.
 * The web app cannot import @prisma/client, so the canonical values live here
 * too. apps/api/prisma/seed/enum-parity.ts asserts both stay in sync.
 */

export const ORDER_STATUSES = [
  'PENDING',
  'AWAITING_PAYMENT',
  'PAYMENT_UNDER_REVIEW',
  'PAID',
  'PROCESSING',
  'SHIPPED',
  'READY_FOR_PICKUP',
  'COMPLETED',
  'CANCELLED',
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const PAYMENT_METHODS = ['BANK_TRANSFER', 'PAYPAL', 'TPAY', 'MOSAN', 'CASH_AT_OFFICE'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const PAYMENT_STATUSES = [
  'PENDING',
  'PROOF_SUBMITTED',
  'APPROVED',
  'REJECTED',
  'FAILED',
  'CANCELLED',
  'REFUNDED',
] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const FULFILLMENT_METHODS = ['DELIVERY', 'OFFICE_PICKUP'] as const;
export type FulfillmentMethod = (typeof FULFILLMENT_METHODS)[number];

export const DISCOUNT_TYPES = ['PERCENTAGE', 'FIXED_AMOUNT'] as const;
export type DiscountType = (typeof DISCOUNT_TYPES)[number];

export const PRODUCT_STATUSES = ['DRAFT', 'ACTIVE', 'ARCHIVED'] as const;
export type ProductStatus = (typeof PRODUCT_STATUSES)[number];

export const USER_STATUSES = ['ACTIVE', 'SUSPENDED', 'PENDING_VERIFICATION'] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

export const REVIEW_STATUSES = ['PENDING', 'APPROVED', 'REJECTED'] as const;
export type ReviewStatus = (typeof REVIEW_STATUSES)[number];

/**
 * Allowed order status transitions. Enforced by the order service (Phase 3);
 * the admin UI uses the same map to show only valid next actions.
 *
 * Notes:
 *  - A rejected payment sends the order back to AWAITING_PAYMENT so the
 *    customer can re-upload a receipt.
 *  - PAID -> COMPLETED covers Cash at Office (paid + handed over at the counter).
 *  - COMPLETED and CANCELLED are terminal.
 */
export const ORDER_STATUS_TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  PENDING: ['AWAITING_PAYMENT', 'CANCELLED'],
  AWAITING_PAYMENT: ['PAYMENT_UNDER_REVIEW', 'PAID', 'CANCELLED'],
  PAYMENT_UNDER_REVIEW: ['PAID', 'AWAITING_PAYMENT', 'CANCELLED'],
  PAID: ['PROCESSING', 'COMPLETED', 'CANCELLED'],
  PROCESSING: ['SHIPPED', 'READY_FOR_PICKUP', 'CANCELLED'],
  SHIPPED: ['COMPLETED'],
  READY_FOR_PICKUP: ['COMPLETED'],
  COMPLETED: [],
  CANCELLED: [],
};

export function canTransitionOrder(from: OrderStatus, to: OrderStatus): boolean {
  return ORDER_STATUS_TRANSITIONS[from].includes(to);
}
