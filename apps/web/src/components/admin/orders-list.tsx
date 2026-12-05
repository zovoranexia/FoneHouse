'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useState } from 'react';
import { toast } from 'sonner';
import { Card, DataTable, ErrorNote, PageHeader, Pagination, SearchInput, StatusPill, labelOf, type Column } from '@/components/admin/ui';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/form';
import { api } from '@/lib/api-client';
import { ORDER_STATUSES, PAYMENT_METHODS, PAYMENT_METHOD_LABEL, downloadFile, money, qs, when, type Paginated } from '@/lib/admin/utils';
import { useCan } from './shell';

interface OrderRow {
  id: string; orderNumber: string; status: string; createdAt: string; customerName: string; customerEmail: string; customerPhone: string;
  fulfillmentMethod: string; paymentMethod: string; paymentStatus: string | null; itemCount: number; total: number; currency: string; expiresAt: string | null;
}

const diliDay = (date: string, plusDays: number): string => (date ? new Date(new Date(`${date}T00:00:00Z`).getTime() - 9 * 3_600_000 + plusDays * 86_400_000).toISOString() : '');

/** Shared by "Orders" and "Payment review" (the latter is the same list pinned to PAYMENT_UNDER_REVIEW). */
export function OrdersList({ pinnedStatus }: { pinnedStatus?: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const can = useCan();
  const [exporting, setExporting] = useState(false);

  const page = Number(sp.get('page') ?? 1) || 1;
  const filters = {
    search: sp.get('search') ?? '',
    status: pinnedStatus ?? sp.get('status') ?? '',
    paymentMethod: sp.get('paymentMethod') ?? '',
    fulfillmentMethod: sp.get('fulfillmentMethod') ?? '',
    from: sp.get('from') ?? '',
    to: sp.get('to') ?? '',
  };

  const set = useCallback(
    (patch: Record<string, string | number>) => {
      const next = new URLSearchParams(sp.toString());
      for (const [k, v] of Object.entries(patch)) (v === '' || v === undefined ? next.delete(k) : next.set(k, String(v)));
      if (!('page' in patch)) next.delete('page');
      router.replace(`${pathname}${next.size ? `?${next}` : ''}`);
    },
    [sp, router, pathname],
  );

  const q = useQuery({
    queryKey: ['admin', 'orders', filters, page, pinnedStatus],
    // Dates are Dili calendar days (the dashboard and the CSV exports use the same): midnight +09:00, "to" inclusive.
    queryFn: () => api<Paginated<OrderRow>>(`/admin/orders${qs({ ...filters, from: diliDay(filters.from, 0), to: diliDay(filters.to, 1), page, limit: 20 })}`),
    placeholderData: keepPreviousData,
    refetchInterval: pinnedStatus ? 30_000 : false,
  });

  const columns: Column<OrderRow>[] = [
    { key: 'n', header: 'Order', cell: (o) => <Link href={`/admin/orders/${o.id}`} className="whitespace-nowrap font-semibold text-primary hover:underline dark:text-gold-light">{o.orderNumber}</Link> },
    { key: 'd', header: 'Placed', cell: (o) => <span className="whitespace-nowrap text-muted-foreground">{when(o.createdAt)}</span> },
    { key: 'c', header: 'Customer', cell: (o) => <div><p className="font-medium">{o.customerName}</p><p className="text-xs text-muted-foreground">{o.customerEmail}</p></div> },
    { key: 's', header: 'Status', cell: (o) => <StatusPill value={o.status} /> },
    { key: 'p', header: 'Payment', cell: (o) => <div className="space-y-1"><p>{PAYMENT_METHOD_LABEL[o.paymentMethod] ?? o.paymentMethod}</p>{o.paymentStatus && <StatusPill value={o.paymentStatus} />}</div> },
    { key: 'f', header: 'Delivery', cell: (o) => labelOf(o.fulfillmentMethod) },
    { key: 'i', header: 'Items', align: 'right', cell: (o) => o.itemCount },
    { key: 't', header: 'Total', align: 'right', cell: (o) => <span className="font-semibold">{money(o.total, o.currency)}</span> },
  ];

  async function exportCsv() {
    setExporting(true);
    try {
      await downloadFile(`/admin/exports/orders.csv${qs({ from: filters.from, to: filters.to })}`, 'orders.csv');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Export failed');
    } finally {
      setExporting(false);
    }
  }

  return (
    <>
      <PageHeader
        title={pinnedStatus ? 'Payment review' : 'Orders'}
        description={pinnedStatus ? 'Orders with a receipt waiting for a decision. Open one to inspect the proof, then approve or reject it.' : 'Every order, newest first.'}
        actions={!pinnedStatus && can('orders:export') ? <Button variant="outline" onClick={exportCsv} loading={exporting}><Download />Export CSV</Button> : undefined}
      />
      <Card padded={false}>
        <div className="flex flex-wrap items-end gap-3 border-b border-border p-4">
          <SearchInput className="w-full sm:w-72" value={filters.search} onChange={(v) => set({ search: v })} placeholder="Order no., name, email or phone" />
          {!pinnedStatus && (
            <Select aria-label="Status" className="w-48" value={filters.status} onChange={(e) => set({ status: e.target.value })}>
              <option value="">All statuses</option>
              {ORDER_STATUSES.map((s) => <option key={s} value={s}>{labelOf(s)}</option>)}
            </Select>
          )}
          <Select aria-label="Payment method" className="w-44" value={filters.paymentMethod} onChange={(e) => set({ paymentMethod: e.target.value })}>
            <option value="">All payment methods</option>
            {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{PAYMENT_METHOD_LABEL[m]}</option>)}
          </Select>
          <Select aria-label="Delivery" className="w-40" value={filters.fulfillmentMethod} onChange={(e) => set({ fulfillmentMethod: e.target.value })}>
            <option value="">Delivery & pickup</option>
            <option value="DELIVERY">Delivery</option>
            <option value="OFFICE_PICKUP">Office pickup</option>
          </Select>
          <label className="text-xs text-muted-foreground">From<Input type="date" className="mt-1 w-40" value={filters.from} onChange={(e) => set({ from: e.target.value })} /></label>
          <label className="text-xs text-muted-foreground">To (inclusive)<Input type="date" className="mt-1 w-40" value={filters.to} onChange={(e) => set({ to: e.target.value })} /></label>
        </div>
        {q.isError ? <div className="p-4"><ErrorNote error={q.error} retry={() => void q.refetch()} /></div> : <DataTable columns={columns} rows={q.data?.items} loading={q.isLoading} rowKey={(o) => o.id} onRowClick={(o) => router.push(`/admin/orders/${o.id}`)} />}
        {q.data && <Pagination page={q.data.meta.page} pages={q.data.meta.totalPages} total={q.data.meta.total} onChange={(p) => set({ page: p })} />}
      </Card>
    </>
  );
}
