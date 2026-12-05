import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { createHmac, randomBytes } from 'node:crypto';
import { resolveLocalized, type Locale } from '@fonehaus/shared';
import { AppConfig } from '../../config/app-config';
import type { Principal } from '../../common/types';
import { PrismaService } from '../../prisma/prisma.service';
import { CouponsService } from '../coupons/coupons.service';
import { fromCents } from '../money';
import { OrderPricingService } from '../order-pricing.service';

export const MAX_LINE_QTY = 20;
const MAX_LINES = 50;
const GUEST_CART_DAYS = 30;

export interface CartRef {
  cartId: string | null;
  /** Set when a brand-new guest cart was created: the controller must put this in the cookie. */
  newGuestToken?: string;
  /** Set when the guest cookie is obsolete (merged into the user's cart): the controller should clear it. */
  clearGuestCookie?: boolean;
}

@Injectable()
export class CartService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfig,
    private readonly coupons: CouponsService,
    private readonly pricing: OrderPricingService,
  ) {}

  private hashToken(token: string): string {
    return createHmac('sha256', this.config.jwt.refreshPepper).update(`cart:${token}`).digest('hex');
  }

  private expiry(): Date {
    return new Date(Date.now() + GUEST_CART_DAYS * 86_400_000);
  }

  /**
   * Find the caller's cart. Signed-in users own one cart (a guest cart from the same browser is merged into it
   * on first sight); guests are identified by an HttpOnly cookie. With `create: false` nothing is written —
   * anonymous page views and bots never create rows.
   */
  async resolve(principal: Principal | undefined, cookieToken: string | undefined, create: boolean): Promise<CartRef> {
    const guest = cookieToken ? await this.prisma.cart.findUnique({ where: { guestToken: this.hashToken(cookieToken) }, select: { id: true } }) : null;

    if (principal) {
      let mine = await this.prisma.cart.findUnique({ where: { userId: principal.id }, select: { id: true } });
      if (!mine && (create || guest)) mine = await this.prisma.cart.create({ data: { userId: principal.id }, select: { id: true } });
      if (mine && guest) {
        await this.merge(guest.id, mine.id);
        return { cartId: mine.id, clearGuestCookie: true };
      }
      return { cartId: mine?.id ?? null, clearGuestCookie: !!cookieToken && !guest };
    }

    if (guest) return { cartId: guest.id };
    if (!create) return { cartId: null };
    const token = randomBytes(24).toString('base64url');
    const cart = await this.prisma.cart.create({ data: { guestToken: this.hashToken(token), expiresAt: this.expiry() }, select: { id: true } });
    return { cartId: cart.id, newGuestToken: token };
  }

  /** Move guest items into the user's cart (quantities add up, capped), then drop the guest cart. */
  private async merge(guestCartId: string, userCartId: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const [guestItems, userItems, guestCart, userCart] = await Promise.all([
        tx.cartItem.findMany({ where: { cartId: guestCartId } }),
        tx.cartItem.findMany({ where: { cartId: userCartId } }),
        tx.cart.findUnique({ where: { id: guestCartId }, select: { couponId: true } }),
        tx.cart.findUnique({ where: { id: userCartId }, select: { couponId: true } }),
      ]);
      const existing = new Map(userItems.map((i) => [i.variantId, i.quantity]));
      for (const item of guestItems) {
        const quantity = Math.min(MAX_LINE_QTY, (existing.get(item.variantId) ?? 0) + item.quantity);
        await tx.cartItem.upsert({
          where: { cartId_variantId: { cartId: userCartId, variantId: item.variantId } },
          create: { cartId: userCartId, variantId: item.variantId, quantity },
          update: { quantity },
        });
      }
      if (!userCart?.couponId && guestCart?.couponId) await tx.cart.update({ where: { id: userCartId }, data: { couponId: guestCart.couponId } });
      await tx.cart.delete({ where: { id: guestCartId } }); // items cascade
    });
  }

  // ─── mutations ───────────────────────────────────────────────────────────

  async addItem(cartId: string, variantId: string, quantity: number): Promise<void> {
    const variant = await this.prisma.productVariant.findFirst({
      where: { id: variantId, deletedAt: null, isActive: true, product: { status: 'ACTIVE', deletedAt: null } },
      select: { stock: true, reservedStock: true },
    });
    if (!variant) throw new NotFoundException('This item is not available');

    const [existing, lines] = await Promise.all([
      this.prisma.cartItem.findUnique({ where: { cartId_variantId: { cartId, variantId } } }),
      this.prisma.cartItem.count({ where: { cartId } }),
    ]);
    if (!existing && lines >= MAX_LINES) throw new BadRequestException(`A cart can hold at most ${MAX_LINES} different items`);

    const next = (existing?.quantity ?? 0) + quantity;
    this.assertQuantity(next, variant);
    await this.prisma.cartItem.upsert({
      where: { cartId_variantId: { cartId, variantId } },
      create: { cartId, variantId, quantity: next },
      update: { quantity: next },
    });
    await this.touch(cartId);
  }

  async setQuantity(cartId: string, variantId: string, quantity: number): Promise<void> {
    const item = await this.prisma.cartItem.findUnique({ where: { cartId_variantId: { cartId, variantId } }, include: { variant: { select: { stock: true, reservedStock: true } } } });
    if (!item) throw new NotFoundException('That item is not in your cart');
    if (quantity === 0) {
      await this.prisma.cartItem.delete({ where: { id: item.id } });
    } else {
      this.assertQuantity(quantity, item.variant);
      await this.prisma.cartItem.update({ where: { id: item.id }, data: { quantity } });
    }
    await this.touch(cartId);
  }

  async removeItem(cartId: string, variantId: string): Promise<void> {
    await this.prisma.cartItem.deleteMany({ where: { cartId, variantId } });
    await this.touch(cartId);
  }

  async clear(cartId: string): Promise<void> {
    await this.prisma.$transaction([this.prisma.cartItem.deleteMany({ where: { cartId } }), this.prisma.cart.update({ where: { id: cartId }, data: { couponId: null } })]);
  }

  async applyCoupon(cartId: string, code: string, principal: Principal | undefined): Promise<void> {
    const subtotalCents = await this.goodsSubtotalCents(cartId);
    const { coupon } = await this.coupons.evaluate(this.prisma, code, subtotalCents, { userId: principal?.id, email: principal?.email });
    await this.prisma.cart.update({ where: { id: cartId }, data: { couponId: coupon.id } });
  }

  async removeCoupon(cartId: string): Promise<void> {
    await this.prisma.cart.update({ where: { id: cartId }, data: { couponId: null } });
  }

  private assertQuantity(quantity: number, variant: { stock: number; reservedStock: number }): void {
    const available = Math.max(0, variant.stock - variant.reservedStock);
    const max = Math.min(available, MAX_LINE_QTY);
    if (max === 0) throw new ConflictException({ statusCode: 409, error: 'Conflict', code: 'OUT_OF_STOCK', message: 'This item is out of stock', max: 0 });
    if (quantity > max) {
      throw new ConflictException({ statusCode: 409, error: 'Conflict', code: 'QUANTITY_LIMIT', message: `Only ${max} available per order`, max });
    }
  }

  private async touch(cartId: string): Promise<void> {
    await this.prisma.cart.updateMany({ where: { id: cartId, userId: null }, data: { expiresAt: this.expiry() } });
  }

  private async goodsSubtotalCents(cartId: string): Promise<number> {
    const items = await this.prisma.cartItem.findMany({ where: { cartId }, select: { variantId: true, quantity: true } });
    if (items.length === 0) throw new BadRequestException('Your cart is empty');
    const quote = await this.pricing.quote(this.prisma, { lines: items.map((i) => ({ variantId: i.variantId, quantity: i.quantity })), fulfillment: 'OFFICE_PICKUP', shopper: {} });
    return quote.subtotalCents;
  }

  // ─── read model ──────────────────────────────────────────────────────────

  /** Raw cart lines (variant id + quantity) for checkout. */
  async lines(cartId: string): Promise<Array<{ variantId: string; quantity: number }>> {
    const items = await this.prisma.cartItem.findMany({ where: { cartId }, orderBy: { createdAt: 'asc' }, select: { variantId: true, quantity: true } });
    return items;
  }

  async couponCode(cartId: string): Promise<string | null> {
    const cart = await this.prisma.cart.findUnique({ where: { id: cartId }, select: { coupon: { select: { code: true } } } });
    return cart?.coupon?.code ?? null;
  }

  async view(cartId: string | null, locale: Locale, principal: Principal | undefined) {
    const empty = { items: [] as unknown[], itemCount: 0, totals: { currency: 'USD', subtotal: 0, discount: 0, tax: 0, total: 0, couponCode: null as string | null }, coupon: null as { code: string; discount: number } | null, couponError: null as string | null, issues: [] as string[] };
    if (!cartId) return empty;

    const cart = await this.prisma.cart.findUnique({
      where: { id: cartId },
      include: {
        coupon: { select: { code: true } },
        items: {
          orderBy: { createdAt: 'asc' },
          include: { variant: { select: { id: true, isActive: true, deletedAt: true, stock: true, reservedStock: true, lowStockThreshold: true, product: { select: { status: true, deletedAt: true } } } } },
        },
      },
    });
    if (!cart || cart.items.length === 0) return { ...empty, coupon: null };

    const usable = cart.items.filter((i) => i.variant.isActive && !i.variant.deletedAt && i.variant.product.status === 'ACTIVE' && !i.variant.product.deletedAt);
    const usableIds = new Set(usable.map((i) => i.variantId));

    let quote = null as Awaited<ReturnType<OrderPricingService['quote']>> | null;
    let couponError: string | null = null;
    if (usable.length > 0) {
      const lines = usable.map((i) => ({ variantId: i.variantId, quantity: i.quantity }));
      try {
        quote = await this.pricing.quote(this.prisma, { lines, fulfillment: 'OFFICE_PICKUP', couponCode: cart.coupon?.code, shopper: { userId: principal?.id, email: principal?.email } });
      } catch (error) {
        if (!cart.coupon) throw error;
        // A coupon that stopped being valid (expired, used up, minimum no longer met) is dropped, not fatal.
        couponError = error instanceof BadRequestException ? String((error.getResponse() as { message?: string }).message ?? 'Coupon is no longer valid') : 'Coupon is no longer valid';
        await this.prisma.cart.update({ where: { id: cartId }, data: { couponId: null } });
        quote = await this.pricing.quote(this.prisma, { lines, fulfillment: 'OFFICE_PICKUP', shopper: {} });
      }
    }
    const priced = new Map((quote?.lines ?? []).map((l) => [l.variantId, l]));

    const issues: string[] = [];
    const items = cart.items.map((i) => {
      const line = priced.get(i.variantId);
      const available = Math.max(0, i.variant.stock - i.variant.reservedStock);
      const unavailable = !usableIds.has(i.variantId);
      const insufficient = !unavailable && i.quantity > available;
      if (unavailable) issues.push(`${i.variantId}:UNAVAILABLE`);
      else if (insufficient) issues.push(`${i.variantId}:INSUFFICIENT_STOCK`);
      return {
        variantId: i.variantId,
        productSlug: line?.productSlug ?? null,
        name: line ? resolveLocalized(line.productName, locale) : null,
        variantName: line ? resolveLocalized(line.variantName, locale) : null,
        sku: line?.sku ?? null,
        attributes: line?.attributes ?? null,
        imageUrl: line?.imageUrl ?? null,
        quantity: i.quantity,
        unitPrice: line ? fromCents(line.unitPriceCents) : null,
        compareAtPrice: line?.compareAtCents ? fromCents(line.compareAtCents) : null,
        lineTotal: line ? fromCents(line.lineTotalCents) : null,
        flashSale: !!line?.flashSaleId,
        maxPurchasable: Math.min(available, MAX_LINE_QTY),
        unavailable,
        insufficientStock: insufficient,
        lowStock: available > 0 && available <= i.variant.lowStockThreshold,
      };
    });

    const totals = quote ? OrderPricingService.totals(quote) : empty.totals;
    return {
      items,
      itemCount: cart.items.reduce((n, i) => n + i.quantity, 0),
      // Shipping is chosen at checkout, so the cart total excludes it.
      totals: { currency: totals.currency, subtotal: totals.subtotal, discount: totals.discount, tax: totals.tax, total: totals.total, couponCode: totals.couponCode },
      coupon: quote?.coupon ? { code: quote.coupon.code, discount: fromCents(quote.coupon.discountCents) } : null,
      couponError,
      issues,
    };
  }
}
