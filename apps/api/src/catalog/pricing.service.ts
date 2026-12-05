import { Injectable } from '@nestjs/common';
import { money } from '../common/utils';
import { PrismaService } from '../prisma/prisma.service';
import { RedisService } from '../redis/redis.service';

export interface ActiveDiscount {
  flashSaleId: string;
  /** ISO timestamp the discount ends — storefront countdown target. */
  endsAt: string;
  type: 'PERCENTAGE' | 'FIXED_AMOUNT';
  value: number;
  /** Units left at the flash price, or null when unlimited. */
  remaining: number | null;
}

export interface PricedAmount {
  price: number;
  /** Strike-through price: the pre-discount price when a flash sale applies, else the variant's own compare-at price. */
  compareAtPrice: number | null;
  /** Rounded % saved vs compareAtPrice, or null. */
  discountPercent: number | null;
  flashSale: { id: string; endsAt: string } | null;
}

const KEY = 'flash:active-discounts';
const TTL = 30;

/**
 * Single source of truth for "what does the customer pay right now". Public product views and (Phase 3)
 * the cart/checkout both go through applyTo(), so a flash sale can never show one price and charge another.
 */
@Injectable()
export class PricingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  /** Active flash-sale discounts keyed by product id (a product may be in several overlapping sales). */
  async activeDiscounts(): Promise<Record<string, ActiveDiscount[]>> {
    const cached = await this.cachedDiscounts();
    // The cache lives up to 30 s; a sale that ended in the meantime must not keep its price.
    const now = Date.now();
    const out: Record<string, ActiveDiscount[]> = {};
    for (const [productId, list] of Object.entries(cached)) {
      const live = list.filter((d) => new Date(d.endsAt).getTime() > now);
      if (live.length > 0) out[productId] = live;
    }
    return out;
  }

  private cachedDiscounts(): Promise<Record<string, ActiveDiscount[]>> {
    return this.redis.remember(KEY, TTL, async () => {
      const now = new Date();
      const rows = await this.prisma.flashSaleProduct.findMany({
        where: { flashSale: { isActive: true, startsAt: { lte: now }, endsAt: { gt: now } } },
        select: {
          productId: true,
          discountType: true,
          discountValue: true,
          stockLimit: true,
          soldCount: true,
          flashSale: { select: { id: true, endsAt: true } },
        },
      });
      const out: Record<string, ActiveDiscount[]> = {};
      for (const r of rows) {
        const remaining = r.stockLimit === null ? null : r.stockLimit - r.soldCount;
        if (remaining !== null && remaining <= 0) continue; // sold out at the flash price
        (out[r.productId] ??= []).push({
          flashSaleId: r.flashSale.id,
          endsAt: r.flashSale.endsAt.toISOString(),
          type: r.discountType,
          value: Number(r.discountValue),
          remaining,
        });
      }
      return out;
    });
  }

  async invalidate(): Promise<void> {
    await this.redis.del(KEY).catch(() => undefined);
  }

  /** Apply the best (lowest-price) active discount to a variant price. */
  applyTo(basePrice: number, variantCompareAt: number | null, discounts: ActiveDiscount[] | undefined): PricedAmount {
    let best: { price: number; d: ActiveDiscount } | null = null;
    for (const d of discounts ?? []) {
      const discounted = d.type === 'PERCENTAGE' ? basePrice * (1 - d.value / 100) : basePrice - d.value;
      const price = money(Math.max(0, discounted));
      if (price < basePrice && (!best || price < best.price)) best = { price, d };
    }
    if (best) {
      return {
        price: best.price,
        compareAtPrice: basePrice,
        discountPercent: Math.round((1 - best.price / basePrice) * 100),
        flashSale: { id: best.d.flashSaleId, endsAt: best.d.endsAt },
      };
    }
    const compare = variantCompareAt && variantCompareAt > basePrice ? variantCompareAt : null;
    return {
      price: basePrice,
      compareAtPrice: compare,
      discountPercent: compare ? Math.round((1 - basePrice / compare) * 100) : null,
      flashSale: null,
    };
  }
}
