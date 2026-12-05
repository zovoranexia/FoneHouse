'use client';

import { useQuery } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Card, DataTable, ErrorNote, PageHeader, labelOf, type Column } from '@/components/admin/ui';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/form';
import { api, errorMessage } from '@/lib/api-client';
import { PAYMENT_METHOD_LABEL, downloadFile, money, qs } from '@/lib/admin/utils';
import { useCan } from './shell';

interface Row { period: string; orders: number; cancelled: number; paidOrders: number; subtotal: number; discounts: number; shipping: number; revenue: number }
interface Report { from: string; to: string; groupBy: 'day' | 'month'; currency: string; rows: Row[]; totals: Omit<Row, 'period'>; byPaymentMethod: Array<{ method: string; orders: number; revenue: number }> }

const today = () => new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 10);
const daysAgo = (n: number) => new Date(Date.now() + 9 * 3_600_000 - n * 86_400_000).toISOString().slice(0, 10);

export function ReportsAdmin() {
  const can = useCan();
  const [f, setF] = useState({ from: daysAgo(29), to: today(), groupBy: 'day' as 'day' | 'month' });
  const [busy, setBusy] = useState(false);
  const q = useQuery({ queryKey: ['admin', 'report', f], queryFn: () => api<Report>(`/admin/reports/sales${qs(f)}`) });
  const t = q.data?.totals;
  const columns: Column<Row>[] = [
    { key: 'p', header: f.groupBy === 'month' ? 'Month' : 'Day', cell: (r) => <span className="font-medium">{r.period}</span> },
    { key: 'o', header: 'Orders', align: 'right', cell: (r) => r.orders },
    { key: 'c', header: 'Cancelled', align: 'right', cell: (r) => r.cancelled },
    { key: 'po', header: 'Paid', align: 'right', cell: (r) => r.paidOrders },
    { key: 's', header: 'Subtotal', align: 'right', cell: (r) => money(r.subtotal) },
    { key: 'd', header: 'Discounts', align: 'right', cell: (r) => money(r.discounts) },
    { key: 'sh', header: 'Shipping', align: 'right', cell: (r) => money(r.shipping) },
    { key: 'r', header: 'Revenue', align: 'right', cell: (r) => <b>{money(r.revenue)}</b> },
  ];
  return (
    <>
      <PageHeader title="Sales report" description="Revenue counts orders that were paid and not cancelled. Days follow Dili time. The ranges are inclusive." actions={can('reports:export') ? <Button variant="outline" loading={busy} onClick={async () => { setBusy(true); try { await downloadFile(`/admin/exports/sales.csv${qs(f)}`, 'sales.csv'); } catch (e) { toast.error(errorMessage(e)); } finally { setBusy(false); } }}><Download />Export CSV</Button> : undefined} />
      <Card className="mb-6">
        <div className="flex flex-wrap items-end gap-4">
          <label className="text-xs text-muted-foreground">From<Input type="date" className="mt-1 w-44" value={f.from} max={f.to} onChange={(e) => setF({ ...f, from: e.target.value })} /></label>
          <label className="text-xs text-muted-foreground">To<Input type="date" className="mt-1 w-44" value={f.to} min={f.from} max={today()} onChange={(e) => setF({ ...f, to: e.target.value })} /></label>
          <label className="text-xs text-muted-foreground">Group by<Select className="mt-1 w-32" value={f.groupBy} onChange={(e) => setF({ ...f, groupBy: e.target.value as 'day' | 'month' })}><option value="day">Day</option><option value="month">Month</option></Select></label>
          <div className="flex gap-2">{[['7 days', 6], ['30 days', 29], ['90 days', 89]].map(([l, d]) => <Button key={l} type="button" size="sm" variant="secondary" onClick={() => setF({ ...f, from: daysAgo(d as number), to: today() })}>{l}</Button>)}</div>
        </div>
      </Card>
      {q.isError ? <ErrorNote error={q.error} retry={() => void q.refetch()} /> : (
        <>
          <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {[['Revenue', t ? money(t.revenue) : '…'], ['Orders placed', t ? String(t.orders) : '…'], ['Paid orders', t ? String(t.paidOrders) : '…'], ['Discounts given', t ? money(t.discounts) : '…']].map(([k, v]) => (
              <div key={k} className="rounded-xl border border-border bg-card p-5 shadow-card"><p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">{k}</p><p className="mt-2 text-2xl font-extrabold tabular-nums">{v}</p></div>
            ))}
          </div>
          <div className="grid gap-6 xl:grid-cols-[2fr_1fr]">
            <Card padded={false} title="Breakdown"><DataTable columns={columns} rows={q.data?.rows} loading={q.isLoading} rowKey={(r) => r.period} /></Card>
            <Card title="By payment method">
              <ul className="space-y-3">
                {q.data?.byPaymentMethod.map((m) => <li key={m.method} className="flex justify-between text-sm"><span>{PAYMENT_METHOD_LABEL[m.method] ?? labelOf(m.method)} <span className="text-muted-foreground">· {m.orders}</span></span><b className="tabular-nums">{money(m.revenue)}</b></li>)}
                {q.data?.byPaymentMethod.length === 0 && <li className="text-sm text-muted-foreground">No paid orders in this range.</li>}
              </ul>
            </Card>
          </div>
        </>
      )}
    </>
  );
}
