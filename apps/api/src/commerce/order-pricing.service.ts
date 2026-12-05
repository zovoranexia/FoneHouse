import { BadRequestException, Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PricingService } from '../catalog/pricing.service';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.module';
import { CouponsService, type Shopper } from './coupons/coupons.service';
import { fromCents, toCents } from './money';
import { ShippingService } from './shipping/shipping';

export interface PricedLine {
  variantId: string;
  productId: string;
  productSlug: string;
  sku: string;
  quantity: number;
  /** Snapshot fields copied onto OrderItem. */
  productName: unknown;
  variantName: unknown;
  attributes: unknown;
  imageUrl: string | null;
  unitPriceCents: number;
  /** Price before flash-sale / sale discount, when there is one. */
  compareAtCents: number | null;
  lineTotalCents: number;
  flashSaleId: string | null;
}

export interface OrderQuote {
  currency: 'USD';
  lines: PricedLine[];
  subtotalCents: number;
  discountCents: number;
  shippingCents: number;
  taxCents: number;
  totalCents: number;
  coupon: { id: string; code: string; discountCents: number } | null;
  zone: { id: string; code: string; name: string } | null;
}

export interface QuoteInput {
  lines: Array<{ variantId: string; quantity: number }>;
  fulfillment: 'DELIVERY' | 'OFFICE_PICKUP';
  municipality?: string;
  couponCode?: string | null;
  shopper: Shopper;
}

interface TaxConfig {
  enabled: boolean;
  ratePercent: number;
  pricesIncludeTax: boolean;
}

/**
 * Single place where an order's money is computed — used by the cart preview, the checkout quote and the
 * checkout transaction itself, so what the customer was shown is what gets charged.
 * Everything is integer cents; the result is a pure function of the database state at call time.
 */
@Injectable()
export class OrderPricingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly pricing: PricingService,
    private readonly coupons: CouponsService,
    private readonly shipping: ShippingService,
    private readonly settings: SettingsService,
  ) {}

  async quote(client: PrismaService | Prisma.TransactionClient, input: QuoteInput): Promise<OrderQuote> {
    if (input.lines.length === 0) throw new BadRequestException('Your cart is empty');

    const ids = [...new Set(input.lines.map((l) => l.variantId))];
    const variants = await client.productVariant.findMany({
      where: { id: { in: ids }, deletedAt: null, isActive: true, product: { status: 'ACTIVE', deletedAt: null } },
      include: { product: { select: { id: true, slug: true, name: true, images: { orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }], select: { url: true, variantId: true } } } } },
    });
    const byId = new Map(variants.map((v) => [v.id, v]));
    const missing = ids.filter((id) => !byId.has(id));
    if (missing.length > 0) {
      throw new BadRequestException({ statusCode: 400, error: 'Bad Request', code: 'ITEM_UNAVAILABLE', message: 'Some items are no longer available', variantIds: missing });
    }

    const discounts = await this.pricing.activeDiscounts();
    const lines: PricedLine[] = input.lines.map(({ variantId, quantity }) => {
      const v = byId.get(variantId)!;
      const priced = this.pricing.applyTo(Number(v.price), v.compareAtPrice === null ? null : Number(v.compareAtPrice), discounts[v.productId]);
      const unitPriceCents = toCents(priced.price);
      const image = v.product.images.find((i) => i.variantId === v.id) ?? v.product.images[0];
      return {
        variantId,
        productId: v.productId,
        productSlug: v.product.slug,
        sku: v.sku,
        quantity,
        productName: v.product.name,
        variantName: v.name,
        attributes: v.attributes,
        imageUrl: image?.url ?? null,
        unitPriceCents,
        compareAtCents: priced.compareAtPrice === null ? null : toCents(priced.compareAtPrice),
        lineTotalCents: unitPriceCents * quantity,
        flashSaleId: priced.flashSale?.id ?? null,
      };
    });

    const subtotalCents = lines.reduce((n, l) => n + l.lineTotalCents, 0);

    let coupon: OrderQuote['coupon'] = null;
    if (input.couponCode) {
      const evaluated = await this.coupons.evaluate(client, input.couponCode, subtotalCents, input.shopper);
      coupon = { id: evaluated.coupon.id, code: evaluated.coupon.code, discountCents: evaluated.discountCents };
    }
    const discountCents = coupon?.discountCents ?? 0;

    let shippingCents = 0;
    let zone: OrderQuote['zone'] = null;
    if (input.fulfillment === 'DELIVERY') {
      if (!input.municipality) throw new BadRequestException('Choose a delivery municipality');
      const q = await this.shipping.quote(input.municipality, subtotalCents);
      shippingCents = q.amountCents;
      zone = { id: q.zoneId, code: input.municipality, name: q.zoneName };
    }

    // Tax applies to goods after discounts. Tax-inclusive prices only reveal the tax; exclusive prices add it.
    const tax = await this.settings.getValue<TaxConfig>('tax.config', { enabled: false, ratePercent: 0, pricesIncludeTax: true });
    const taxable = subtotalCents - discountCents;
    let taxCents = 0;
    let addedTaxCents = 0;
    if (tax.enabled && tax.ratePercent > 0) {
      const rate = tax.ratePercent / 100;
      if (tax.pricesIncludeTax) taxCents = Math.round(taxable - taxable / (1 + rate));
      else addedTaxCents = taxCents = Math.round(taxable * rate);
    }

    return {
      currency: 'USD',
      lines,
      subtotalCents,
      discountCents,
      shippingCents,
      taxCents,
      totalCents: subtotalCents - discountCents + shippingCents + addedTaxCents,
      coupon,
      zone,
    };
  }

  /** JSON-friendly totals (dollars) for API responses. */
  static totals(q: OrderQuote) {
    return {
      currency: q.currency,
      subtotal: fromCents(q.subtotalCents),
      discount: fromCents(q.discountCents),
      shipping: fromCents(q.shippingCents),
      tax: fromCents(q.taxCents),
      total: fromCents(q.totalCents),
      couponCode: q.coupon?.code ?? null,
    };
  }
}
