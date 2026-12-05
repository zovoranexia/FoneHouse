import { Controller, Get, Injectable, Module, Query, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { Prisma } from '@prisma/client';
import { Type } from 'class-transformer';
import { BadRequestException } from '@nestjs/common';
import { IsDate, IsIn, IsOptional } from 'class-validator';
import type { Response } from 'express';
import { resolveLocalized } from '@fonehaus/shared';
import { Ctx, Permissions } from '../common/decorators';
import type { RequestContext } from '../common/types';
import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';

/** Timor-Leste has no DST: Asia/Dili is a fixed UTC+9. Business days are cut at local midnight. */
const DILI_OFFSET_MS = 9 * 3_600_000;
const DAY_MS = 86_400_000;

/** Midnight (Dili) of the day containing `at`, as a UTC instant. */
function diliDayStart(at: Date): Date {
  const local = at.getTime() + DILI_OFFSET_MS;
  return new Date(Math.floor(local / DAY_MS) * DAY_MS - DILI_OFFSET_MS);
}

function diliDateKey(at: Date): string {
  return new Date(at.getTime() + DILI_OFFSET_MS).toISOString().slice(0, 10);
}

const addDays = (d: Date, n: number) => new Date(d.getTime() + n * DAY_MS);
const money = (v: Prisma.Decimal | number | string | null | undefined) => Math.round(Number(v ?? 0) * 100) / 100;

const ORDERS_CSV_MAX = 50_000;
const SUBSCRIBERS_CSV_MAX = 100_000;

/** Revenue = money actually received: paid at least once and not cancelled afterwards. */
const REVENUE: Prisma.OrderWhereInput = { paidAt: { not: null }, status: { not: 'CANCELLED' } };

/** CSV cell: RFC 4180 quoting plus spreadsheet-formula neutralisation (=, +, -, @ would execute in Excel). */
export function csvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  let s = value instanceof Date ? value.toISOString() : String(value);
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(header: string[], rows: unknown[][]): string {
  // BOM so Excel opens UTF-8 (Tetun/Portuguese accents) correctly.
  return `﻿${[header, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n')}\r\n`;
}

class RangeQuery {
  @ApiPropertyOptional({ description: 'ISO date (Dili local day), inclusive. Default: 30 days ago' })
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  from?: Date;

  @ApiPropertyOptional({ description: 'ISO date (Dili local day), inclusive. Default: today' })
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  to?: Date;

  @ApiPropertyOptional({ enum: ['day', 'month'] })
  @IsOptional()
  @IsIn(['day', 'month'])
  groupBy?: 'day' | 'month';
}

@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService) {}

  private async revenueBetween(from: Date, to: Date) {
    const r = await this.prisma.order.aggregate({ where: { ...REVENUE, createdAt: { gte: from, lt: to } }, _sum: { total: true }, _count: true });
    return { revenue: money(r._sum.total), orders: r._count };
  }

  async dashboard() {
    const now = new Date();
    const today = diliDayStart(now);
    const d7 = addDays(today, -6);
    const d30 = addDays(today, -29);
    const prev30 = addDays(d30, -30);
    const tomorrow = addDays(today, 1);

    const [rToday, r7, r30, rPrev, ordersToday, orders30, customers30, customersPrev] = await Promise.all([
      this.revenueBetween(today, tomorrow),
      this.revenueBetween(d7, tomorrow),
      this.revenueBetween(d30, tomorrow),
      this.revenueBetween(prev30, d30),
      this.prisma.order.count({ where: { createdAt: { gte: today } } }),
      this.prisma.order.count({ where: { createdAt: { gte: d30 } } }),
      this.prisma.user.count({ where: { createdAt: { gte: d30 }, status: 'ACTIVE', deletedAt: null, role: { key: 'CUSTOMER' } } }),
      this.prisma.user.count({ where: { createdAt: { gte: prev30, lt: d30 }, status: 'ACTIVE', deletedAt: null, role: { key: 'CUSTOMER' } } }),
    ]);

    const [statusGroups, reviewQueue, awaitingPayment, toFulfil, readyPickup, lowStock, outOfStock, pendingReviews] = await Promise.all([
      this.prisma.order.groupBy({ by: ['status'], where: { createdAt: { gte: d30 } }, _count: true }),
      this.prisma.order.count({ where: { status: 'PAYMENT_UNDER_REVIEW' } }),
      this.prisma.order.count({ where: { status: { in: ['PENDING', 'AWAITING_PAYMENT'] } } }),
      this.prisma.order.count({ where: { status: { in: ['PAID', 'PROCESSING'] } } }),
      this.prisma.order.count({ where: { status: 'READY_FOR_PICKUP' } }),
      this.prisma.$queryRaw<[{ n: bigint }]>`SELECT count(*) AS n FROM product_variants WHERE "isActive" AND (stock - "reservedStock") > 0 AND (stock - "reservedStock") <= "lowStockThreshold"`,
      this.prisma.$queryRaw<[{ n: bigint }]>`SELECT count(*) AS n FROM product_variants WHERE "isActive" AND (stock - "reservedStock") <= 0`,
      this.prisma.review.count({ where: { status: 'PENDING' } }),
    ]);

    const daily = await this.prisma.$queryRaw<Array<{ day: string; orders: bigint; revenue: Prisma.Decimal | null }>>`
      SELECT to_char(("createdAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Dili', 'YYYY-MM-DD') AS day,
             count(*) AS orders,
             coalesce(sum(total) FILTER (WHERE "paidAt" IS NOT NULL AND status <> 'CANCELLED'), 0) AS revenue
      FROM orders WHERE "createdAt" >= ${d30}
      GROUP BY 1`;
    const byDay = new Map(daily.map((d) => [d.day, d]));
    const series = Array.from({ length: 30 }, (_, i) => {
      const key = diliDateKey(addDays(d30, i));
      const row = byDay.get(key);
      return { date: key, orders: Number(row?.orders ?? 0), revenue: money(row?.revenue) };
    });

    const methodGroups = await this.prisma.order.groupBy({ by: ['paymentMethod'], where: { ...REVENUE, createdAt: { gte: d30 } }, _sum: { total: true }, _count: true });

    const topSkus = await this.prisma.orderItem.groupBy({
      by: ['sku'],
      where: { order: { ...REVENUE, createdAt: { gte: d30 } } },
      _sum: { quantity: true, lineTotal: true },
      orderBy: { _sum: { lineTotal: 'desc' } },
      take: 5,
    });
    const names = await this.prisma.orderItem.findMany({ where: { sku: { in: topSkus.map((t) => t.sku) } }, distinct: ['sku'], select: { sku: true, productName: true, variantName: true, imageUrl: true } });
    const nameBySku = new Map(names.map((n) => [n.sku, n]));

    const recent = await this.prisma.order.findMany({
      orderBy: { createdAt: 'desc' },
      take: 8,
      select: { id: true, orderNumber: true, customerName: true, total: true, currency: true, status: true, paymentMethod: true, createdAt: true },
    });

    const pct = (cur: number, prev: number) => (prev === 0 ? (cur === 0 ? 0 : null) : Math.round(((cur - prev) / prev) * 1000) / 10);

    return {
      generatedAt: now.toISOString(),
      timezone: 'Asia/Dili',
      currency: 'USD',
      kpis: {
        revenueToday: rToday.revenue,
        revenue7d: r7.revenue,
        revenue30d: r30.revenue,
        revenue30dChangePct: pct(r30.revenue, rPrev.revenue),
        ordersToday,
        orders30d: orders30,
        orders30dChangePct: pct(r30.orders, rPrev.orders),
        averageOrderValue30d: r30.orders ? money(r30.revenue / r30.orders) : 0,
        newCustomers30d: customers30,
        newCustomers30dChangePct: pct(customers30, customersPrev),
      },
      queues: {
        paymentReview: reviewQueue,
        awaitingPayment,
        toFulfil,
        readyForPickup: readyPickup,
        lowStock: Number(lowStock[0]?.n ?? 0),
        outOfStock: Number(outOfStock[0]?.n ?? 0),
        pendingReviews,
      },
      series,
      statusBreakdown: statusGroups.map((g) => ({ status: g.status, count: g._count })),
      paymentMethodBreakdown: methodGroups.map((g) => ({ method: g.paymentMethod, orders: g._count, revenue: money(g._sum.total) })),
      topProducts: topSkus.map((t) => {
        const n = nameBySku.get(t.sku);
        return { sku: t.sku, name: resolveLocalized(n?.productName, 'en'), variant: n?.variantName ? resolveLocalized(n.variantName, 'en') : null, imageUrl: n?.imageUrl ?? null, units: t._sum.quantity ?? 0, revenue: money(t._sum.lineTotal) };
      }),
      recentOrders: recent.map((o) => ({ ...o, total: money(o.total) })),
    };
  }

  /** Normalises a [from, to] day range (Dili local, both inclusive) to a UTC half-open interval. */
  private range(q: RangeQuery) {
    const to = diliDayStart(q.to ?? new Date());
    const from = q.from ? diliDayStart(q.from) : addDays(to, -29);
    const end = addDays(to, 1);
    if (from >= end) return { from: addDays(to, -29), end };
    // Cap the span: a report is for humans, not for scanning the whole table.
    return { from: end.getTime() - from.getTime() > 366 * DAY_MS ? addDays(end, -366) : from, end };
  }

  async sales(q: RangeQuery) {
    const { from, end } = this.range(q);
    const unit = q.groupBy === 'month' ? 'month' : 'day';
    const rows = await this.prisma.$queryRaw<Array<Record<string, unknown>>>`
      SELECT to_char(date_trunc(${unit}, ("createdAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Dili'), ${unit === 'month' ? 'YYYY-MM' : 'YYYY-MM-DD'}) AS period,
             count(*) AS orders,
             count(*) FILTER (WHERE status = 'CANCELLED') AS cancelled,
             count(*) FILTER (WHERE "paidAt" IS NOT NULL AND status <> 'CANCELLED') AS paid_orders,
             coalesce(sum(subtotal) FILTER (WHERE "paidAt" IS NOT NULL AND status <> 'CANCELLED'), 0) AS subtotal,
             coalesce(sum("discountTotal") FILTER (WHERE "paidAt" IS NOT NULL AND status <> 'CANCELLED'), 0) AS discounts,
             coalesce(sum("shippingTotal") FILTER (WHERE "paidAt" IS NOT NULL AND status <> 'CANCELLED'), 0) AS shipping,
             coalesce(sum(total) FILTER (WHERE "paidAt" IS NOT NULL AND status <> 'CANCELLED'), 0) AS revenue
      FROM orders WHERE "createdAt" >= ${from} AND "createdAt" < ${end}
      GROUP BY 1 ORDER BY 1`;
    const data = rows.map((r) => ({
      period: String(r.period),
      orders: Number(r.orders),
      cancelled: Number(r.cancelled),
      paidOrders: Number(r.paid_orders),
      subtotal: money(r.subtotal as Prisma.Decimal),
      discounts: money(r.discounts as Prisma.Decimal),
      shipping: money(r.shipping as Prisma.Decimal),
      revenue: money(r.revenue as Prisma.Decimal),
    }));
    const totals = data.reduce(
      (t, r) => ({ orders: t.orders + r.orders, cancelled: t.cancelled + r.cancelled, paidOrders: t.paidOrders + r.paidOrders, subtotal: t.subtotal + r.subtotal, discounts: t.discounts + r.discounts, shipping: t.shipping + r.shipping, revenue: t.revenue + r.revenue }),
      { orders: 0, cancelled: 0, paidOrders: 0, subtotal: 0, discounts: 0, shipping: 0, revenue: 0 },
    );
    const methods = await this.prisma.order.groupBy({ by: ['paymentMethod'], where: { ...REVENUE, createdAt: { gte: from, lt: end } }, _sum: { total: true }, _count: true });
    return {
      from: diliDateKey(from),
      to: diliDateKey(addDays(end, -1)),
      groupBy: unit,
      currency: 'USD',
      rows: data,
      totals: { ...totals, subtotal: money(totals.subtotal), discounts: money(totals.discounts), shipping: money(totals.shipping), revenue: money(totals.revenue) },
      byPaymentMethod: methods.map((m) => ({ method: m.paymentMethod, orders: m._count, revenue: money(m._sum.total) })),
    };
  }

  async salesCsv(q: RangeQuery) {
    const r = await this.sales(q);
    return {
      name: `sales-${r.from}_${r.to}`,
      csv: toCsv(
        ['Period', 'Orders', 'Cancelled', 'Paid orders', 'Subtotal', 'Discounts', 'Shipping', 'Revenue', 'Currency'],
        r.rows.map((x) => [x.period, x.orders, x.cancelled, x.paidOrders, x.subtotal.toFixed(2), x.discounts.toFixed(2), x.shipping.toFixed(2), x.revenue.toFixed(2), r.currency]),
      ),
    };
  }

  async ordersCsv(q: RangeQuery & { status?: string }) {
    const { from, end } = this.range(q);
    const orders = await this.prisma.order.findMany({
      where: { createdAt: { gte: from, lt: end } },
      orderBy: { createdAt: 'asc' },
      take: ORDERS_CSV_MAX + 1,
      include: { items: { select: { quantity: true } }, payments: { orderBy: { createdAt: 'desc' }, take: 1, select: { status: true, customerReference: true } } },
    });
    // Never hand out a file that silently stops half-way: ask for a narrower range instead.
    if (orders.length > ORDERS_CSV_MAX) throw new BadRequestException(`That range has more than ${ORDERS_CSV_MAX.toLocaleString('en')} orders. Choose a shorter date range.`);
    return {
      name: `orders-${diliDateKey(from)}_${diliDateKey(addDays(end, -1))}`,
      csv: toCsv(
        ['Order', 'Placed (UTC)', 'Status', 'Customer', 'E-mail', 'Phone', 'Fulfilment', 'Payment method', 'Payment status', 'Payment reference', 'Items', 'Subtotal', 'Discount', 'Shipping', 'Total', 'Currency', 'Coupon', 'Paid (UTC)'],
        orders.map((o) => [
          o.orderNumber, o.createdAt, o.status, o.customerName, o.customerEmail, o.customerPhone, o.fulfillmentMethod, o.paymentMethod,
          o.payments[0]?.status ?? '', o.payments[0]?.customerReference ?? '', o.items.reduce((n, i) => n + i.quantity, 0),
          money(o.subtotal).toFixed(2), money(o.discountTotal).toFixed(2), money(o.shippingTotal).toFixed(2), money(o.total).toFixed(2), o.currency, o.couponCode ?? '', o.paidAt,
        ]),
      ),
    };
  }

  async newsletterCsv() {
    const subs = await this.prisma.newsletterSubscriber.findMany({ orderBy: { createdAt: 'asc' }, take: SUBSCRIBERS_CSV_MAX + 1 });
    if (subs.length > SUBSCRIBERS_CSV_MAX) throw new BadRequestException(`More than ${SUBSCRIBERS_CSV_MAX.toLocaleString('en')} subscribers: export them in batches with the database tools.`);
    return {
      name: 'newsletter-subscribers',
      csv: toCsv(['E-mail', 'Language', 'Active', 'Subscribed (UTC)', 'Unsubscribed (UTC)', 'Source'], subs.map((s) => [s.email, s.locale, s.isActive ? 'yes' : 'no', s.createdAt, s.unsubscribedAt, s.source])),
    };
  }
}

function sendCsv(res: Response, file: { name: string; csv: string }): void {
  res
    .status(200)
    .set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${file.name}.csv"`, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' })
    .send(file.csv);
}

@ApiTags('Admin · Dashboard & reports')
@ApiBearerAuth()
@Controller('admin')
export class AdminReportsController {
  constructor(private readonly reports: ReportsService, private readonly audit: AuditService) {}

  @Get('dashboard')
  @Permissions('dashboard:view')
  dashboard() {
    return this.reports.dashboard();
  }

  @Get('reports/sales')
  @Permissions('reports:view')
  sales(@Query() q: RangeQuery) {
    return this.reports.sales(q);
  }

  @Get('exports/sales.csv')
  @Permissions('reports:export')
  async salesCsv(@Query() q: RangeQuery, @Ctx() ctx: RequestContext, @Res() res: Response): Promise<void> {
    const file = await this.reports.salesCsv(q);
    await this.audit.record(ctx, { action: 'export.sales', entityType: 'Report', summary: `Exported ${file.name}.csv` });
    sendCsv(res, file);
  }

  @Get('exports/orders.csv')
  @Permissions('orders:export')
  async ordersCsv(@Query() q: RangeQuery, @Ctx() ctx: RequestContext, @Res() res: Response): Promise<void> {
    const file = await this.reports.ordersCsv(q);
    await this.audit.record(ctx, { action: 'export.orders', entityType: 'Report', summary: `Exported ${file.name}.csv (customer data)` });
    sendCsv(res, file);
  }

  @Get('exports/newsletter.csv')
  @Permissions('newsletter:export')
  async newsletterCsv(@Ctx() ctx: RequestContext, @Res() res: Response): Promise<void> {
    const file = await this.reports.newsletterCsv();
    await this.audit.record(ctx, { action: 'export.newsletter', entityType: 'Report', summary: 'Exported newsletter subscribers (personal data)' });
    sendCsv(res, file);
  }
}

@Module({ controllers: [AdminReportsController], providers: [ReportsService] })
export class ReportsModule {}
