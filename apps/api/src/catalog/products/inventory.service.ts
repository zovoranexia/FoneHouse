import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuditService } from '../../audit/audit.service';
import type { RequestContext } from '../../common/types';
import { paginated } from '../../common/utils';
import { PrismaService } from '../../prisma/prisma.service';
import type { AdjustStockDto, InventoryListQuery } from './products.dto';

@Injectable()
export class InventoryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(query: InventoryListQuery) {
    const search = query.search ? `%${query.search.replace(/[%_\\]/g, '\\$&')}%` : null;
    const filters = Prisma.sql`
      v."deletedAt" IS NULL AND p."deletedAt" IS NULL
      ${search ? Prisma.sql`AND (v.sku ILIKE ${search} OR p."searchText" ILIKE ${search})` : Prisma.empty}
      ${query.lowStock ? Prisma.sql`AND v.stock - v."reservedStock" <= v."lowStockThreshold"` : Prisma.empty}`;

    const [rows, count] = await Promise.all([
      this.prisma.$queryRaw<
        Array<{ id: string; sku: string; productId: string; productName: unknown; productSlug: string; variantName: unknown; stock: number; reservedStock: number; lowStockThreshold: number; isActive: boolean }>
      >(Prisma.sql`
        SELECT v.id, v.sku, v."productId", p.name AS "productName", p.slug AS "productSlug", v.name AS "variantName",
               v.stock, v."reservedStock", v."lowStockThreshold", v."isActive"
        FROM product_variants v JOIN products p ON p.id = v."productId"
        WHERE ${filters}
        ORDER BY (v.stock - v."reservedStock") ASC, v.sku ASC
        LIMIT ${query.limit} OFFSET ${query.skip}`),
      this.prisma.$queryRaw<Array<{ n: bigint }>>(Prisma.sql`
        SELECT COUNT(*)::bigint AS n FROM product_variants v JOIN products p ON p.id = v."productId" WHERE ${filters}`),
    ]);

    const items = rows.map((r) => ({ ...r, available: r.stock - r.reservedStock, isLow: r.stock - r.reservedStock <= r.lowStockThreshold }));
    return paginated(items, Number(count[0]?.n ?? 0), query.page, query.limit);
  }

  async movements(variantId: string, page: number, limit: number) {
    const where = { variantId };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.stockMovement.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (page - 1) * limit, take: limit, include: { actor: { select: { id: true, firstName: true, lastName: true } } } }),
      this.prisma.stockMovement.count({ where }),
    ]);
    return paginated(items, total, page, limit);
  }

  /**
   * Add or remove on-hand units. The row is locked (SELECT … FOR UPDATE) so concurrent adjustments and
   * checkout reservations cannot interleave; stock may never drop below what unpaid orders have reserved.
   */
  async adjust(variantId: string, dto: AdjustStockDto, ctx: RequestContext) {
    if (dto.delta === 0) throw new BadRequestException('delta cannot be 0');
    if (dto.type === 'ADJUSTMENT' && !dto.note) throw new BadRequestException('A reason (note) is required for stock adjustments');
    if ((dto.type === 'RECEIVED' || dto.type === 'RETURNED') && dto.delta < 0) throw new BadRequestException(`${dto.type} must be a positive quantity`);

    const result = await this.prisma.$transaction(async (tx) => {
      // One atomic, conditional UPDATE: the database applies the delta to the *current* value under the
      // row lock, so concurrent adjustments queue up instead of overwriting each other, and the guard
      // conditions are checked against the same value that is being changed.
      const updated = await tx.$queryRaw<Array<{ sku: string; stock: number; reservedStock: number }>>(Prisma.sql`
        UPDATE product_variants
           SET stock = stock + ${dto.delta}, "updatedAt" = now()
         WHERE id = ${variantId}::uuid AND "deletedAt" IS NULL
           AND stock + ${dto.delta} >= 0
           AND stock + ${dto.delta} >= "reservedStock"
        RETURNING sku, stock, "reservedStock"`);

      if (updated.length === 0) {
        // Nothing changed — work out why so the caller gets a useful message.
        const current = await tx.productVariant.findFirst({ where: { id: variantId, deletedAt: null }, select: { stock: true, reservedStock: true } });
        if (!current) throw new NotFoundException('Variant not found');
        if (current.stock + dto.delta < 0) throw new BadRequestException(`Stock cannot go below zero (currently ${current.stock})`);
        throw new BadRequestException(`Stock cannot go below the ${current.reservedStock} unit(s) reserved by unpaid orders`);
      }

      const row = updated[0]!;
      await tx.stockMovement.create({
        data: { variantId, type: dto.type, stockDelta: dto.delta, stockAfter: row.stock, reservedAfter: row.reservedStock, actorId: ctx.actor?.id, note: dto.note },
      });
      return { sku: row.sku, before: row.stock - dto.delta, after: row.stock, reserved: row.reservedStock };
    });

    await this.audit.record(ctx, {
      action: 'inventory.adjust',
      entityType: 'ProductVariant',
      entityId: variantId,
      summary: `${result.sku}: ${result.before} → ${result.after} (${dto.type}${dto.note ? `: ${dto.note}` : ''})`,
      before: { stock: result.before },
      after: { stock: result.after },
    });
    return { variantId, sku: result.sku, stock: result.after, reservedStock: result.reserved, available: result.after - result.reserved };
  }
}
