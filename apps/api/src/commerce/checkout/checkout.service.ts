import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { Prisma, type PaymentMethodConfig } from '@prisma/client';
import { createHash, randomInt, randomUUID } from 'node:crypto';
import { DEFAULT_TIMEZONE, type Locale, isLocale } from '@fonehaus/shared';
import { PricingService } from '../../catalog/pricing.service';
import { StockService } from '../../catalog/stock.service';
import type { Principal, RequestContext } from '../../common/types';
import { PrismaService } from '../../prisma/prisma.service';
import { RedisService } from '../../redis/redis.service';
import { SettingsService } from '../../settings/settings.module';
import { CartService } from '../cart/cart.service';
import { CouponsService } from '../coupons/coupons.service';
import { fromCents } from '../money';
import { OrderPricingService } from '../order-pricing.service';
import { OrderLifecycleService } from '../orders/order-lifecycle.service';
import { DETAIL_INCLUDE, OrderViewService } from '../orders/order-view.service';
import { PaymentConfigService } from '../payments/payment-config.service';
import { ShippingService } from '../shipping/shipping';
import type { CheckoutDto, QuoteDto } from './checkout.dto';

const PAYPAL_HOLD_HOURS = 2;
// No 0/O/1/I/L: order numbers are read out over the phone and typed from paper slips.
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

type NextAction = 'UPLOAD_PROOF' | 'PAY_WITH_PAYPAL' | 'VISIT_OFFICE';

@Injectable()
export class CheckoutService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly cart: CartService,
    private readonly pricing: OrderPricingService,
    private readonly pricingCache: PricingService,
    private readonly stock: StockService,
    private readonly coupons: CouponsService,
    private readonly paymentConfig: PaymentConfigService,
    private readonly shipping: ShippingService,
    private readonly settings: SettingsService,
    private readonly lifecycle: OrderLifecycleService,
    private readonly view: OrderViewService,
  ) {}

  /** Everything the checkout page needs before the customer decides. */
  async options(locale: Locale) {
    const [paymentMethods, zones, shippingConfig, office] = await Promise.all([
      this.paymentConfig.listPublic(locale),
      this.shipping.activeZones(),
      this.settings.getValue<{ officePickupEnabled: boolean; deliveryEnabled: boolean }>('shipping.config', { officePickupEnabled: true, deliveryEnabled: true }),
      this.settings.getValue<Record<string, unknown>>('store.office', {}),
    ]);
    return {
      fulfillment: { delivery: shippingConfig.deliveryEnabled && zones.length > 0, pickup: shippingConfig.officePickupEnabled },
      shippingZones: zones,
      office: { name: office.name, addressLine: office.addressLine, mapUrl: office.mapUrl },
      paymentMethods,
    };
  }

  async quote(cartId: string | null, dto: QuoteDto, principal: Principal | undefined) {
    if (!cartId) throw new BadRequestException('Your cart is empty');
    const lines = await this.cart.lines(cartId);
    const couponCode = await this.cart.couponCode(cartId);
    const quote = await this.pricing.quote(this.prisma, { lines, fulfillment: dto.fulfillmentMethod, municipality: dto.municipality, couponCode, shopper: { userId: principal?.id, email: principal?.email } });
    return { ...OrderPricingService.totals(quote), zone: quote.zone ? { code: quote.zone.code, name: quote.zone.name } : null };
  }

  /** Create the order from the cart: reserve stock, fix prices, redeem the coupon, clear the cart — all or nothing. */
  async place(dto: CheckoutDto, principal: Principal | undefined, cartId: string | null, requestLocale: Locale, ctx: RequestContext, idempotencyKey?: string) {
    if (!cartId) throw new BadRequestException('Your cart is empty');

    // Idempotency: a retried POST (double click, flaky network) returns the first order instead of creating a second.
    let idemKey: string | null = null;
    if (idempotencyKey) {
      idemKey = `idem:checkout:${createHash('sha256').update(`${principal?.id ?? ctx.ip ?? 'anon'}:${idempotencyKey}`).digest('hex')}`;
      const acquired = await this.redis.client.set(idemKey, 'pending', 'EX', 86_400, 'NX').catch(() => 'OK');
      if (!acquired) {
        const existing = await this.redis.client.get(idemKey);
        if (existing && existing !== 'pending') return this.response(existing, requestLocale);
        throw new ConflictException('This checkout is already being processed');
      }
    }

    try {
      const orderNumber = await this.create(dto, principal, cartId, requestLocale, ctx);
      if (idemKey) await this.redis.client.set(idemKey, orderNumber, 'EX', 86_400).catch(() => undefined);
      await this.pricingCache.invalidate();
      const detail = await this.prisma.order.findUniqueOrThrow({ where: { orderNumber }, include: DETAIL_INCLUDE });
      await this.lifecycle.notify(detail, 'orderPlaced');
      return this.response(orderNumber, requestLocale);
    } catch (error) {
      if (idemKey) await this.redis.client.del(idemKey).catch(() => undefined);
      // A flash sale that just sold out or hit its limit: do not keep serving the cached flash price for another 30 s.
      if (error instanceof ConflictException) await this.pricingCache.invalidate().catch(() => undefined);
      throw error;
    }
  }

  private async response(orderNumber: string, locale: Locale) {
    const order = await this.prisma.order.findUniqueOrThrow({ where: { orderNumber }, include: DETAIL_INCLUDE });
    const next: NextAction = order.paymentMethod === 'PAYPAL' ? 'PAY_WITH_PAYPAL' : order.paymentMethod === 'CASH_AT_OFFICE' ? 'VISIT_OFFICE' : 'UPLOAD_PROOF';
    return { order: await this.view.customer(order, locale), next };
  }

  private async holdHours(method: PaymentMethodConfig): Promise<number> {
    if (method.method === 'PAYPAL') return PAYPAL_HOLD_HOURS;
    if (method.method === 'CASH_AT_OFFICE') return Number((method.config as { pickupWindowHours?: number } | null)?.pickupWindowHours ?? 48);
    return (await this.settings.getValue<{ unpaidOrderExpiryHours?: number }>('order.config', {})).unpaidOrderExpiryHours ?? 48;
  }

  private orderNumber(): string {
    const day = new Intl.DateTimeFormat('en-CA', { timeZone: DEFAULT_TIMEZONE, year: '2-digit', month: '2-digit', day: '2-digit' }).format(new Date()).replace(/-/g, '');
    let suffix = '';
    for (let i = 0; i < 5; i++) suffix += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
    return `VNV-${day}-${suffix}`;
  }

  private async create(dto: CheckoutDto, principal: Principal | undefined, cartId: string, requestLocale: Locale, ctx: RequestContext): Promise<string> {
    const lines = await this.cart.lines(cartId);
    if (lines.length === 0) throw new BadRequestException('Your cart is empty');

    const method = await this.paymentConfig.usableRow(dto.paymentMethod);
    if (method.method === 'CASH_AT_OFFICE' && dto.fulfillmentMethod !== 'OFFICE_PICKUP') throw new BadRequestException('Cash at Office is only available for Office Pickup orders');

    const shippingConfig = await this.settings.getValue<{ officePickupEnabled: boolean; deliveryEnabled: boolean }>('shipping.config', { officePickupEnabled: true, deliveryEnabled: true });
    if (dto.fulfillmentMethod === 'OFFICE_PICKUP' && !shippingConfig.officePickupEnabled) throw new BadRequestException('Office pickup is not available right now');
    if (dto.fulfillmentMethod === 'DELIVERY' && !shippingConfig.deliveryEnabled) throw new BadRequestException('Delivery is not available right now');
    if (dto.fulfillmentMethod === 'DELIVERY' && !dto.shippingAddress) throw new BadRequestException('A delivery address is required');

    const couponCode = dto.couponCode ?? (await this.cart.couponCode(cartId));
    const hold = await this.holdHours(method);
    const locale = dto.locale && isLocale(dto.locale) ? dto.locale : requestLocale;
    const orderId = randomUUID();
    const shopper = { userId: principal?.id, email: dto.customer.email, excludeOrderId: orderId };

    for (let attempt = 0; ; attempt++) {
      const orderNumber = this.orderNumber();
      try {
        await this.prisma.$transaction(async (tx) => {
          // 0. The order shell. Totals are filled in once the stock is held and the prices are known (step 4); nothing
          //    is visible to anyone until the transaction commits. It has to exist first so stock movements can point at it.
          const address = dto.fulfillmentMethod === 'DELIVERY' ? dto.shippingAddress : undefined;
          await tx.order.create({
            data: {
              id: orderId,
              orderNumber,
              status: 'PENDING',
              userId: principal?.id ?? null,
              customerName: dto.customer.name,
              customerEmail: dto.customer.email,
              customerPhone: dto.customer.phone,
              locale,
              fulfillmentMethod: dto.fulfillmentMethod,
              paymentMethod: dto.paymentMethod,
              shippingAddress: address ? ({ ...address } as Prisma.InputJsonValue) : undefined,
              subtotal: 0,
              total: 0,
              placedFromIp: ctx.ip,
            },
          });

          // 1. Hold the stock: the conditional UPDATEs lock the variant rows until we commit, so the prices read next
          //    cannot change under us and two shoppers cannot take the last unit together.
          await this.stock.reserve(tx, lines, orderId, principal?.id);

          // 2. Price everything from the database, never from anything the browser sent.
          const quote = await this.pricing.quote(tx, { lines, fulfillment: dto.fulfillmentMethod, municipality: dto.shippingAddress?.municipality, couponCode, shopper });
          const total = fromCents(quote.totalCents);
          if (method.minAmount !== null && total < Number(method.minAmount)) throw new BadRequestException(`${method.method} requires an order of at least $${Number(method.minAmount).toFixed(2)}`);
          if (method.maxAmount !== null && total > Number(method.maxAmount)) throw new BadRequestException(`${method.method} is limited to orders up to $${Number(method.maxAmount).toFixed(2)}`);

          // 3. Flash-sale quota and coupon use are consumed atomically.
          // Lock the flash-sale rows in a fixed order so two checkouts holding the same products in a different cart order cannot deadlock.
          const flashLines = quote.lines.filter((l) => l.flashSaleId).sort((a, b) => (a.flashSaleId! + a.productId).localeCompare(b.flashSaleId! + b.productId));
          const wantedPerSale = new Map<string, number>();
          for (const l of flashLines) wantedPerSale.set(`${l.flashSaleId}:${l.productId}`, (wantedPerSale.get(`${l.flashSaleId}:${l.productId}`) ?? 0) + l.quantity);
          const who: Prisma.OrderWhereInput[] = [];
          if (principal?.id) who.push({ userId: principal.id });
          who.push({ customerEmail: { equals: dto.customer.email, mode: 'insensitive' } });
          for (const [key, wanted] of wantedPerSale) {
            const [flashSaleId, productId] = key.split(':') as [string, string];
            const rule = await tx.flashSaleProduct.findFirst({ where: { flashSaleId, productId }, select: { perCustomerLimit: true } });
            if (!rule?.perCustomerLimit) continue;
            const earlier = await tx.orderItem.aggregate({ _sum: { quantity: true }, where: { flashSaleId, productId, order: { id: { not: orderId }, status: { not: 'CANCELLED' }, OR: who } } });
            if ((earlier._sum.quantity ?? 0) + wanted > rule.perCustomerLimit) {
              throw new ConflictException({ statusCode: 409, error: 'Conflict', code: 'FLASH_LIMIT', message: `This flash-sale price is limited to ${rule.perCustomerLimit} per customer. Reduce the quantity or buy the rest at the regular price.` });
            }
          }
          for (const line of flashLines) {
            const claimed = await tx.$executeRaw(Prisma.sql`
              UPDATE flash_sale_products SET "soldCount" = "soldCount" + ${line.quantity}
               WHERE "flashSaleId" = ${line.flashSaleId}::uuid AND "productId" = ${line.productId}::uuid
                 AND ("stockLimit" IS NULL OR "soldCount" + ${line.quantity} <= "stockLimit")`);
            if (claimed === 0) {
              throw new ConflictException({ statusCode: 409, error: 'Conflict', code: 'FLASH_SOLD_OUT', message: 'The flash-sale quantity for an item in your cart has just sold out. Refresh your cart to see the current price.', variantId: line.variantId });
            }
          }
          if (quote.coupon) await this.coupons.redeem(tx, quote.coupon.id);

          // 4. Fill in the order: totals, lines (price snapshot), first payment attempt and timeline.
          await tx.order.update({
            where: { id: orderId },
            data: {
              status: 'AWAITING_PAYMENT',
              shippingZoneId: quote.zone?.id ?? null,
              currency: quote.currency,
              subtotal: fromCents(quote.subtotalCents),
              discountTotal: fromCents(quote.discountCents),
              shippingTotal: fromCents(quote.shippingCents),
              taxTotal: fromCents(quote.taxCents),
              total,
              couponId: quote.coupon?.id ?? null,
              couponCode: quote.coupon?.code ?? null,
              customerNote: dto.customerNote,
              expiresAt: new Date(Date.now() + hold * 3_600_000),
              items: {
                create: quote.lines.map((l) => ({
                  productId: l.productId,
                  variantId: l.variantId,
                  productName: l.productName as Prisma.InputJsonValue,
                  variantName: (l.variantName ?? undefined) as Prisma.InputJsonValue | undefined,
                  sku: l.sku,
                  imageUrl: l.imageUrl,
                  attributes: (l.attributes ?? undefined) as Prisma.InputJsonValue | undefined,
                  unitPrice: fromCents(l.unitPriceCents),
                  compareAtPrice: l.compareAtCents === null ? null : fromCents(l.compareAtCents),
                  quantity: l.quantity,
                  lineTotal: fromCents(l.lineTotalCents),
                  flashSaleId: l.flashSaleId,
                })),
              },
              payments: { create: { method: dto.paymentMethod, status: 'PENDING', amount: total, currency: quote.currency } },
              history: {
                create: [
                  { fromStatus: null, toStatus: 'PENDING', actorType: principal ? 'CUSTOMER' : 'SYSTEM', actorId: principal?.id ?? null, note: 'Order placed' },
                  { fromStatus: 'PENDING', toStatus: 'AWAITING_PAYMENT', actorType: 'SYSTEM', note: 'Waiting for payment' },
                ],
              },
            },
          });

          // 5. The cart has done its job.
          await tx.cartItem.deleteMany({ where: { cartId } });
          await tx.cart.update({ where: { id: cartId }, data: { couponId: null } });
        });
        return orderNumber;
      } catch (error) {
        const collision = error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002' && String(error.meta?.target).includes('orderNumber');
        if (!collision || attempt >= 4) throw error;
      }
    }
  }
}
