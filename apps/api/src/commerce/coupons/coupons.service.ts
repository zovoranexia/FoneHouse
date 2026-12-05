import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { Coupon, Prisma } from '@prisma/client';
import { AuditService } from '../../audit/audit.service';
import type { Paginated, RequestContext } from '../../common/types';
import { paginated } from '../../common/utils';
import { PrismaService } from '../../prisma/prisma.service';
import { fromCents, toCents } from '../money';
import type { CreateCouponDto, ListCouponsQuery, UpdateCouponDto } from './coupons.dto';

export interface CouponEvaluation {
  coupon: Coupon;
  discountCents: number;
}

export interface Shopper {
  userId?: string | null;
  email?: string | null;
  /** The order being placed right now (it already exists as a shell inside the checkout transaction) — never counts against the shopper. */
  excludeOrderId?: string;
}

type Client = PrismaService | Prisma.TransactionClient;

@Injectable()
export class CouponsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /**
   * Check a code against a basket and work out the discount. Throws 400 with a customer-readable reason.
   * `subtotalCents` is the goods total after flash-sale prices (shipping is never discounted).
   * Does NOT consume a use — call redeem() inside the checkout transaction for that.
   */
  async evaluate(client: Client, rawCode: string, subtotalCents: number, shopper: Shopper): Promise<CouponEvaluation> {
    const code = rawCode.trim().toUpperCase();
    const coupon = await client.coupon.findFirst({ where: { code, deletedAt: null } });
    const now = new Date();
    if (!coupon || !coupon.isActive) throw new BadRequestException('This coupon code is not valid');
    if (coupon.startsAt && coupon.startsAt > now) throw new BadRequestException('This coupon is not active yet');
    if (coupon.endsAt && coupon.endsAt <= now) throw new BadRequestException('This coupon has expired');
    if (coupon.usageLimit !== null && coupon.usedCount >= coupon.usageLimit) throw new BadRequestException('This coupon has been fully redeemed');
    if (coupon.minOrderAmount && subtotalCents < toCents(coupon.minOrderAmount)) {
      throw new BadRequestException(`This coupon needs an order of at least $${Number(coupon.minOrderAmount).toFixed(2)}`);
    }

    const who: Prisma.OrderWhereInput[] = [];
    if (shopper.userId) who.push({ userId: shopper.userId });
    if (shopper.email) who.push({ customerEmail: shopper.email.toLowerCase() });
    if (who.length > 0 && (coupon.perUserLimit !== null || coupon.firstOrderOnly)) {
      if (coupon.firstOrderOnly) {
        const earlier = await client.order.count({ where: { OR: who, status: { not: 'CANCELLED' }, ...(shopper.excludeOrderId ? { id: { not: shopper.excludeOrderId } } : {}) } });
        if (earlier > 0) throw new BadRequestException('This coupon is for first orders only');
      }
      if (coupon.perUserLimit !== null) {
        const used = await client.order.count({ where: { OR: who, couponId: coupon.id, status: { not: 'CANCELLED' }, ...(shopper.excludeOrderId ? { id: { not: shopper.excludeOrderId } } : {}) } });
        if (used >= coupon.perUserLimit) throw new BadRequestException('You have already used this coupon');
      }
    }

    let discountCents =
      coupon.discountType === 'PERCENTAGE' ? Math.round((subtotalCents * Number(coupon.discountValue)) / 100) : toCents(coupon.discountValue);
    if (coupon.discountType === 'PERCENTAGE' && coupon.maxDiscountAmount) discountCents = Math.min(discountCents, toCents(coupon.maxDiscountAmount));
    // Never discount the goods down to zero: a payable order must have a positive total.
    discountCents = Math.max(0, Math.min(discountCents, subtotalCents - 1));
    return { coupon, discountCents };
  }

  /** Atomically consume one use. Run inside the checkout transaction. */
  async redeem(tx: Prisma.TransactionClient, couponId: string): Promise<void> {
    const res = await tx.coupon.updateMany({
      where: { id: couponId, OR: [{ usageLimit: null }, { usedCount: { lt: tx.coupon.fields.usageLimit } }] },
      data: { usedCount: { increment: 1 } },
    });
    if (res.count === 0) throw new BadRequestException('This coupon has just been fully redeemed');
  }

  async release(tx: Prisma.TransactionClient, couponId: string): Promise<void> {
    await tx.coupon.updateMany({ where: { id: couponId, usedCount: { gt: 0 } }, data: { usedCount: { decrement: 1 } } });
  }

  // ─── admin ───────────────────────────────────────────────────────────────

  async adminList(query: ListCouponsQuery): Promise<Paginated<Coupon>> {
    const where: Prisma.CouponWhereInput = { deletedAt: null };
    if (query.search) where.code = { contains: query.search.toUpperCase() };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.coupon.findMany({ where, orderBy: { createdAt: 'desc' }, skip: query.skip, take: query.limit }),
      this.prisma.coupon.count({ where }),
    ]);
    return paginated(items, total, query.page, query.limit);
  }

  async adminGet(id: string): Promise<Coupon> {
    const row = await this.prisma.coupon.findFirst({ where: { id, deletedAt: null } });
    if (!row) throw new NotFoundException('Coupon not found');
    return row;
  }

  async create(dto: CreateCouponDto, ctx: RequestContext): Promise<Coupon> {
    this.validate(dto);
    const coupon = await this.prisma.coupon.create({ data: { ...dto } });
    await this.audit.record(ctx, { action: 'coupon.create', entityType: 'Coupon', entityId: coupon.id, summary: `Created coupon ${coupon.code}`, after: this.summary(coupon) });
    return coupon;
  }

  async update(id: string, dto: UpdateCouponDto, ctx: RequestContext): Promise<Coupon> {
    const before = await this.adminGet(id);
    this.validate({ discountType: dto.discountType ?? before.discountType, discountValue: dto.discountValue ?? Number(before.discountValue), startsAt: dto.startsAt === undefined ? before.startsAt : dto.startsAt, endsAt: dto.endsAt === undefined ? before.endsAt : dto.endsAt });
    const after = await this.prisma.coupon.update({ where: { id }, data: { ...dto } });
    await this.audit.record(ctx, { action: 'coupon.update', entityType: 'Coupon', entityId: id, summary: `Updated coupon ${after.code}`, before: this.summary(before), after: this.summary(after) });
    return after;
  }

  async remove(id: string, ctx: RequestContext): Promise<void> {
    const coupon = await this.adminGet(id);
    // Soft delete and free the code; past orders keep couponId/couponCode for their records.
    await this.prisma.coupon.update({ where: { id }, data: { deletedAt: new Date(), isActive: false, code: `${coupon.code}--DELETED-${Date.now()}` } });
    await this.audit.record(ctx, { action: 'coupon.delete', entityType: 'Coupon', entityId: id, summary: `Deleted coupon ${coupon.code}` });
  }

  private validate(dto: { discountType?: string; discountValue?: number; startsAt?: Date | null; endsAt?: Date | null }): void {
    if (dto.discountType === 'PERCENTAGE' && (dto.discountValue ?? 0) > 100) throw new BadRequestException('A percentage discount cannot exceed 100');
    if (dto.startsAt && dto.endsAt && dto.endsAt <= dto.startsAt) throw new BadRequestException('endsAt must be after startsAt');
  }

  private summary(c: Coupon) {
    return { code: c.code, type: c.discountType, value: fromCents(toCents(c.discountValue)), isActive: c.isActive, usageLimit: c.usageLimit, endsAt: c.endsAt };
  }
}
