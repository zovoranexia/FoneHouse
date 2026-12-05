import * as Prisma from '@prisma/client';
import {
  DISCOUNT_TYPES,
  FULFILLMENT_METHODS,
  ORDER_STATUSES,
  PAYMENT_METHODS,
  PAYMENT_STATUSES,
  PRODUCT_STATUSES,
  REVIEW_STATUSES,
  USER_STATUSES,
} from '@fonehaus/shared';

/**
 * The enums in @fonehaus/shared are hand-mirrored from schema.prisma (the web app cannot import
 * @prisma/client). Fail the seed loudly if they ever drift apart.
 */
export function assertEnumParity(): void {
  const pairs: Array<[string, readonly string[], Record<string, string>]> = [
    ['OrderStatus', ORDER_STATUSES, Prisma.OrderStatus],
    ['PaymentMethod', PAYMENT_METHODS, Prisma.PaymentMethod],
    ['PaymentStatus', PAYMENT_STATUSES, Prisma.PaymentStatus],
    ['FulfillmentMethod', FULFILLMENT_METHODS, Prisma.FulfillmentMethod],
    ['DiscountType', DISCOUNT_TYPES, Prisma.DiscountType],
    ['ProductStatus', PRODUCT_STATUSES, Prisma.ProductStatus],
    ['UserStatus', USER_STATUSES, Prisma.UserStatus],
    ['ReviewStatus', REVIEW_STATUSES, Prisma.ReviewStatus],
  ];

  const problems: string[] = [];
  for (const [name, shared, prisma] of pairs) {
    const a = [...shared].sort().join(',');
    const b = Object.values(prisma).sort().join(',');
    if (a !== b) problems.push(`${name}: shared=[${a}] prisma=[${b}]`);
  }
  if (problems.length > 0) {
    throw new Error(`@fonehaus/shared enums are out of sync with schema.prisma:\n  ${problems.join('\n  ')}`);
  }
}
