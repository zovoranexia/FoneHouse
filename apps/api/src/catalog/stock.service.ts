import { ConflictException, Injectable } from '@nestjs/common';
import { Prisma, type StockMovementType } from '@prisma/client';

export interface StockLine {
  variantId: string;
  quantity: number;
}

interface Row {
  id: string;
  sku: string;
  stock: number;
  reservedStock: number;
}

/**
 * All order-driven stock changes live here, each as one atomic conditional UPDATE inside the caller's
 * transaction (so they commit or roll back together with the order):
 *
 *   reserve    checkout      reservedStock += q   (only while stock − reservedStock ≥ q)
 *   release    cancel/expiry reservedStock −= q
 *   commitSale payment OK    stock −= q, reservedStock −= q
 *   restock    cancel paid   stock += q
 *
 * Lines are always processed in variant-id order so two checkouts touching the same variants can never
 * deadlock. Every change writes a StockMovement for the audit trail.
 */
@Injectable()
export class StockService {
  private merge(lines: StockLine[]): StockLine[] {
    const byVariant = new Map<string, number>();
    for (const l of lines) byVariant.set(l.variantId, (byVariant.get(l.variantId) ?? 0) + l.quantity);
    return [...byVariant.entries()].map(([variantId, quantity]) => ({ variantId, quantity })).sort((a, b) => a.variantId.localeCompare(b.variantId));
  }

  private async record(tx: Prisma.TransactionClient, row: Row, type: StockMovementType, stockDelta: number, reservedDelta: number, orderId: string | null, actorId: string | null | undefined, note?: string) {
    await tx.stockMovement.create({
      data: { variantId: row.id, type, stockDelta, reservedDelta, stockAfter: row.stock, reservedAfter: row.reservedStock, orderId, actorId: actorId ?? null, note },
    });
  }

  /** Hold stock for an unpaid order. Throws 409 {code:'OUT_OF_STOCK', items:[…]} naming every short line. */
  async reserve(tx: Prisma.TransactionClient, lines: StockLine[], orderId: string | null, actorId?: string | null): Promise<void> {
    const short: Array<{ variantId: string; sku: string | null; requested: number; available: number }> = [];
    for (const { variantId, quantity } of this.merge(lines)) {
      const rows = await tx.$queryRaw<Row[]>(Prisma.sql`
        UPDATE product_variants
           SET "reservedStock" = "reservedStock" + ${quantity}, "updatedAt" = now()
         WHERE id = ${variantId}::uuid AND "isActive" = true AND "deletedAt" IS NULL
           AND stock - "reservedStock" >= ${quantity}
        RETURNING id, sku, stock, "reservedStock"`);
      if (rows[0]) {
        await this.record(tx, rows[0], 'RESERVED', 0, quantity, orderId, actorId, 'Reserved at checkout');
      } else {
        const v = await tx.productVariant.findFirst({ where: { id: variantId, deletedAt: null, isActive: true }, select: { sku: true, stock: true, reservedStock: true } });
        short.push({ variantId, sku: v?.sku ?? null, requested: quantity, available: v ? Math.max(0, v.stock - v.reservedStock) : 0 });
      }
    }
    if (short.length > 0) {
      throw new ConflictException({ statusCode: 409, error: 'Conflict', code: 'OUT_OF_STOCK', message: 'Some items are no longer available in the requested quantity', items: short });
    }
  }

  async release(tx: Prisma.TransactionClient, lines: StockLine[], orderId: string, note: string): Promise<void> {
    for (const { variantId, quantity } of this.merge(lines)) {
      const rows = await tx.$queryRaw<Row[]>(Prisma.sql`
        UPDATE product_variants
           SET "reservedStock" = GREATEST("reservedStock" - ${quantity}, 0), "updatedAt" = now()
         WHERE id = ${variantId}::uuid
        RETURNING id, sku, stock, "reservedStock"`);
      if (rows[0]) await this.record(tx, rows[0], 'RELEASED', 0, -quantity, orderId, null, note);
    }
  }

  /** Payment confirmed: the reserved units leave the shelf. */
  async commitSale(tx: Prisma.TransactionClient, lines: StockLine[], orderId: string, actorId?: string | null): Promise<void> {
    for (const { variantId, quantity } of this.merge(lines)) {
      const rows = await tx.$queryRaw<Row[]>(Prisma.sql`
        UPDATE product_variants
           SET stock = stock - ${quantity}, "reservedStock" = "reservedStock" - ${quantity}, "updatedAt" = now()
         WHERE id = ${variantId}::uuid AND stock >= ${quantity} AND "reservedStock" >= ${quantity}
        RETURNING id, sku, stock, "reservedStock"`);
      if (!rows[0]) {
        const v = await tx.productVariant.findUnique({ where: { id: variantId }, select: { sku: true, stock: true, reservedStock: true } });
        throw new ConflictException(`Stock for ${v?.sku ?? variantId} no longer covers this order (on hand ${v?.stock ?? 0}, reserved ${v?.reservedStock ?? 0}). Correct the inventory first.`);
      }
      await this.record(tx, rows[0], 'SOLD', -quantity, -quantity, orderId, actorId, 'Payment confirmed');
    }
  }

  /** A paid order was cancelled: put the units back on the shelf. */
  async restock(tx: Prisma.TransactionClient, lines: StockLine[], orderId: string, actorId: string | null | undefined, note: string): Promise<void> {
    for (const { variantId, quantity } of this.merge(lines)) {
      const rows = await tx.$queryRaw<Row[]>(Prisma.sql`
        UPDATE product_variants SET stock = stock + ${quantity}, "updatedAt" = now()
         WHERE id = ${variantId}::uuid
        RETURNING id, sku, stock, "reservedStock"`);
      if (rows[0]) await this.record(tx, rows[0], 'RETURNED', quantity, 0, orderId, actorId, note);
    }
  }
}
