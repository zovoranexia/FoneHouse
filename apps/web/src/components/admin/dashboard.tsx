'use client';

import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, ArrowDownRight, ArrowUpRight, Boxes, CreditCard, MessageSquare, PackageCheck, Timer } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { Card, DataTable, EmptyState, ErrorNote, PageHeader, StatusPill, type Column } from '@/components/admin/ui';
import { Skeleton } from '@/components/ui/misc';
import { api } from '@/lib/api-client';
import { labelOf } from '@/components/admin/ui';
import { PAYMENT_METHOD_LABEL, money, when } from '@/lib/admin/utils';
import { cn } from '@/lib/utils';
import { useCan } from './shell';

interface Dashboard {
  generatedAt: string;
  kpis: Record<'revenueToday' | 'revenue7d' | 'revenue30d' | 'ordersToday' | 'orders30d' | 'averageOrderValue30d' | 'newCustomers30d', number> & Record<'revenue30dChangePct' | 'orders30dChangePct' | 'newCustomers30dChangePct', number | null>;
  queues: Record<'paymentReview' | 'awaitingPayment' | 'toFulfil' | 'readyForPickup' | 'lowStock' | 'outOfStock' | 'pendingReviews', number>;
  series: Array<{ date: string; orders: number; revenue: number }>;
  statusBreakdown: Array<{ status: string; count: number }>;
  paymentMethodBreakdown: Array<{ method: string; orders: number; revenue: number }>;
  topProducts: Array<{ sku: string; name: string; variant: string | null; units: number; revenue: number }>;
  recentOrders: Array<{ id: string; orderNumber: string; customerName: string; total: number; status: string; paymentMethod: string; createdAt: string }>;
}

function Delta({ pct }: { pct: number | null }) {
  if (pct === null) return <span className="text-xs text-muted-foreground">new</span>;
  const up = pct >= 0;
  const Icon = up ? ArrowUpRight : ArrowDownRight;
  return (
    <span className={cn('inline-flex items-center gap-0.5 text-xs font-semibold', up ? 'text-success' : 'text-promo')}>
      <Icon className="size-3.5" aria-hidden />
      {Math.abs(pct)}%<span className="sr-only"> {up ? 'up' : 'down'} on the previous 30 days</span>
    </span>
  );
}

function Kpi({ label, value, sub, pct }: { label: string; value: string; sub?: string; pct?: number | null }) {
  return (
    <div className="rounded-xl border border-border bg-card p-5 shadow-card">
      <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-2 text-2xl font-extrabold tabular-nums">{value}</p>
      <p className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
        {pct !== undefined && <Delta pct={pct} />}
        {sub}
      </p>
    </div>
  );
}

function QueueTile({ href, label, count, icon: Icon, hot }: { href: string; label: string; count: number; icon: typeof Timer; hot?: boolean }) {
  return (
    <Link href={href} className={cn('flex items-center gap-3 rounded-xl border bg-card p-4 transition hover:border-gold/60', hot && count > 0 ? 'border-promo/50' : 'border-border')}>
      <span className={cn('grid size-10 place-items-center rounded-lg', hot && count > 0 ? 'bg-promo/15 text-promo' : 'bg-gold/15 text-gold')}>
        <Icon className="size-5" aria-hidden />
      </span>
      <span>
        <span className="block text-xl font-extrabold tabular-nums leading-none">{count}</span>
        <span className="text-xs text-muted-foreground">{label}</span>
      </span>
    </Link>
  );
}

/** 30 daily bars. Hover/focus a bar for the exact figure; the table below the chart is the accessible equivalent. */
function RevenueChart({ series }: { series: Dashboard['series'] }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 720, H = 220, PAD = { l: 44, r: 8, t: 12, b: 24 };
  const max = Math.max(1, ...series.map((s) => s.revenue));
  const nice = (() => { const p = 10 ** Math.floor(Math.log10(max)); return Math.ceil(max / p) * p; })();
  const bw = (W - PAD.l - PAD.r) / series.length;
  const y = (v: number) => PAD.t + (H - PAD.t - PAD.b) * (1 - v / nice);
  const active = hover !== null ? series[hover] : null;
  return (
    <div>
      <div className="mb-2 flex h-5 items-center justify-between text-xs text-muted-foreground">
        <span>Revenue per day (USD, Dili time)</span>
        {active && <span className="font-semibold text-foreground">{active.date}: {money(active.revenue)} · {active.orders} orders</span>}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Daily revenue for the last 30 days" className="h-auto w-full">
        {[0, 0.5, 1].map((t) => (
          <g key={t}>
            <line x1={PAD.l} x2={W - PAD.r} y1={y(nice * t)} y2={y(nice * t)} stroke="var(--border)" strokeDasharray={t ? '3 4' : undefined} />
            <text x={PAD.l - 6} y={y(nice * t) + 4} textAnchor="end" fontSize="10" fill="var(--muted-foreground)">{nice * t >= 1000 ? `${(nice * t) / 1000}k` : nice * t}</text>
          </g>
        ))}
        {series.map((s, i) => {
          const h = Math.max(s.revenue > 0 ? 2 : 0, (H - PAD.t - PAD.b) - (y(s.revenue) - PAD.t));
          return (
            <g key={s.date} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
              <rect x={PAD.l + i * bw} y={PAD.t} width={bw} height={H - PAD.t - PAD.b} fill="transparent" />
              <rect x={PAD.l + i * bw + bw * 0.15} y={H - PAD.b - h} width={bw * 0.7} height={h} rx="2" fill="var(--gold)" opacity={hover === null || hover === i ? 1 : 0.45} />
            </g>
          );
        })}
        {[0, 7, 14, 21, 29].map((i) => (
          <text key={i} x={PAD.l + i * bw + bw / 2} y={H - 6} textAnchor="middle" fontSize="10" fill="var(--muted-foreground)">{series[i]?.date.slice(5)}</text>
        ))}
      </svg>
      <details className="mt-2 text-xs text-muted-foreground">
        <summary className="cursor-pointer select-none">Show as table</summary>
        <table className="mt-2 w-full">
          <tbody>
            {series.filter((s) => s.orders > 0).map((s) => (
              <tr key={s.date}><td className="py-0.5">{s.date}</td><td className="text-right">{s.orders} orders</td><td className="text-right tabular-nums">{money(s.revenue)}</td></tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}

function Bars({ rows }: { rows: Array<{ label: string; value: number; sub: string }> }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  if (rows.length === 0) return <EmptyState title="No paid orders in the last 30 days" />;
  return (
    <ul className="space-y-3">
      {rows.map((r) => (
        <li key={r.label}>
          <div className="mb-1 flex justify-between gap-3 text-sm"><span className="font-medium">{r.label}</span><span className="tabular-nums text-muted-foreground">{r.sub}</span></div>
          <div className="h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-gold" style={{ width: `${(r.value / max) * 100}%` }} /></div>
        </li>
      ))}
    </ul>
  );
}

export function DashboardView() {
  const can = useCan();
  const q = useQuery({ queryKey: ['admin', 'dashboard'], queryFn: () => api<Dashboard>('/admin/dashboard'), refetchInterval: 60_000 });

  if (q.isError) return <><PageHeader title="Dashboard" /><ErrorNote error={q.error} retry={() => void q.refetch()} /></>;
  const d = q.data;
  if (!d) return <><PageHeader title="Dashboard" /><div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-28" />)}</div><Skeleton className="mt-6 h-72" /></>;

  const k = d.kpis;
  const orderCols: Column<Dashboard['recentOrders'][number]>[] = [
    { key: 'n', header: 'Order', cell: (o) => <Link href={`/admin/orders/${o.id}`} className="font-semibold text-primary hover:underline dark:text-gold-light">{o.orderNumber}</Link> },
    { key: 'c', header: 'Customer', cell: (o) => o.customerName },
    { key: 's', header: 'Status', cell: (o) => <StatusPill value={o.status} /> },
    { key: 'p', header: 'Payment', cell: (o) => PAYMENT_METHOD_LABEL[o.paymentMethod] ?? labelOf(o.paymentMethod) },
    { key: 't', header: 'Total', align: 'right', cell: (o) => money(o.total) },
    { key: 'd', header: 'Placed', cell: (o) => <span className="text-muted-foreground">{when(o.createdAt)}</span> },
  ];

  return (
    <>
      <PageHeader title="Dashboard" description={`Last 30 days, Dili time. Updated ${when(d.generatedAt)}.`} />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi label="Revenue (30 days)" value={money(k.revenue30d)} pct={k.revenue30dChangePct} sub={`${money(k.revenueToday)} today`} />
        <Kpi label="Orders (30 days)" value={String(k.orders30d)} pct={k.orders30dChangePct} sub={`${k.ordersToday} today`} />
        <Kpi label="Average order" value={money(k.averageOrderValue30d)} sub="paid orders" />
        <Kpi label="New customers" value={String(k.newCustomers30d)} pct={k.newCustomers30dChangePct} sub="registered" />
      </div>

      <div className="mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {can('orders:view_payment_proof') && <QueueTile href="/admin/payments" label="Payments to review" count={d.queues.paymentReview} icon={CreditCard} hot />}
        {can('orders:read') && <QueueTile href="/admin/orders?status=AWAITING_PAYMENT" label="Awaiting payment" count={d.queues.awaitingPayment} icon={Timer} />}
        {can('orders:read') && <QueueTile href="/admin/orders?status=PAID" label="Paid, to fulfil" count={d.queues.toFulfil} icon={PackageCheck} />}
        {can('inventory:read') && <QueueTile href="/admin/inventory?filter=low" label="Low stock variants" count={d.queues.lowStock} icon={Boxes} hot />}
        {can('inventory:read') && <QueueTile href="/admin/inventory?filter=out" label="Out of stock" count={d.queues.outOfStock} icon={AlertTriangle} hot />}
        {can('reviews:read') && <QueueTile href="/admin/reviews" label="Reviews to moderate" count={d.queues.pendingReviews} icon={MessageSquare} />}
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-[2fr_1fr]">
        <Card title="Revenue"><RevenueChart series={d.series} /></Card>
        <Card title="By payment method">
          <Bars rows={d.paymentMethodBreakdown.sort((a, b) => b.revenue - a.revenue).map((m) => ({ label: PAYMENT_METHOD_LABEL[m.method] ?? labelOf(m.method), value: m.revenue, sub: `${money(m.revenue)} · ${m.orders}` }))} />
        </Card>
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-[2fr_1fr]">
        <Card title="Recent orders" padded={false} actions={can('orders:read') ? <Link href="/admin/orders" className="text-sm font-semibold text-primary hover:underline dark:text-gold-light">All orders</Link> : undefined}>
          <DataTable columns={orderCols} rows={d.recentOrders} rowKey={(o) => o.id} />
        </Card>
        <Card title="Top products">
          <Bars rows={d.topProducts.map((p) => ({ label: p.variant ? `${p.name} · ${p.variant}` : p.name, value: p.revenue, sub: `${money(p.revenue)} · ${p.units} pcs` }))} />
        </Card>
      </div>
    </>
  );
}
