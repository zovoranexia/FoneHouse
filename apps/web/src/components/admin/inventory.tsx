'use client';

import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { History, PackagePlus } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { resolveLocalized } from '@fonehaus/shared';
import { Card, DataTable, ErrorNote, Modal, PageHeader, Pagination, SearchInput, StatusPill, Switch, labelOf, type Column } from '@/components/admin/ui';
import { Button } from '@/components/ui/button';
import { Field, Input, Select } from '@/components/ui/form';
import { api, errorMessage } from '@/lib/api-client';
import { qs, when, type Paginated } from '@/lib/admin/utils';
import { FormActions, NumberInput, type Loc } from './fields';
import { useCan } from './shell';

interface Variant { id: string; sku: string; productName: Loc; variantName: Loc | null; stock: number; reservedStock: number; lowStockThreshold: number; isActive: boolean; available: number; isLow: boolean }
interface Movement { id: string; type: string; stockDelta: number; reservedDelta: number; stockAfter: number; note: string | null; createdAt: string; actor: { firstName: string; lastName: string } | null; orderId: string | null }

const label = (v: Variant) => `${resolveLocalized(v.productName, 'en')}${v.variantName ? ` — ${resolveLocalized(v.variantName, 'en')}` : ''}`;

function AdjustForm({ v, onDone }: { v: Variant; onDone: () => void }) {
  const qc = useQueryClient();
  const [type, setType] = useState<'RECEIVED' | 'ADJUSTMENT' | 'RETURNED'>('RECEIVED');
  const [delta, setDelta] = useState<number | null>(null);
  const [note, setNote] = useState('');
  const m = useMutation({
    mutationFn: () => api(`/admin/inventory/variants/${v.id}/adjust`, { method: 'POST', body: { type, delta, ...(note.trim() ? { note: note.trim() } : {}) } }),
    onSuccess: () => { toast.success('Stock updated'); void qc.invalidateQueries({ queryKey: ['admin', 'inventory'] }); void qc.invalidateQueries({ queryKey: ['admin', 'dashboard'] }); onDone(); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const after = v.stock + (delta ?? 0);
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (!delta) return void toast.error('Enter a quantity'); m.mutate(); }}>
      <p className="text-sm text-muted-foreground">{label(v)} · <span className="font-mono">{v.sku}</span><br />On hand <b className="text-foreground">{v.stock}</b>, reserved {v.reservedStock}, available {v.available}.</p>
      <Field label="Reason" htmlFor="adj-type"><Select id="adj-type" value={type} onChange={(e) => setType(e.target.value as typeof type)}><option value="RECEIVED">Stock received (+)</option><option value="RETURNED">Customer return (+)</option><option value="ADJUSTMENT">Correction (+ or −)</option></Select></Field>
      <Field label={type === 'ADJUSTMENT' ? 'Change (negative to remove)' : 'Quantity'} htmlFor="adj-delta" hint={delta ? `New on-hand quantity: ${after}` : undefined}><NumberInput id="adj-delta" required step="1" min={type === 'ADJUSTMENT' ? -1_000_000 : 1} value={delta} onChange={setDelta} /></Field>
      <Field label={type === 'ADJUSTMENT' ? 'Note (required)' : 'Note (optional)'} htmlFor="adj-note"><Input id="adj-note" required={type === 'ADJUSTMENT'} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} placeholder={type === 'ADJUSTMENT' ? 'e.g. Damaged in storage' : 'e.g. Supplier delivery #1042'} /></Field>
      <FormActions onCancel={onDone} busy={m.isPending} label="Update stock" />
    </form>
  );
}

function Movements({ v }: { v: Variant }) {
  const [page, setPage] = useState(1);
  const q = useQuery({ queryKey: ['admin', 'movements', v.id, page], queryFn: () => api<Paginated<Movement>>(`/admin/inventory/variants/${v.id}/movements${qs({ page, limit: 10 })}`) });
  const cols: Column<Movement>[] = [
    { key: 'd', header: 'When', cell: (m) => <span className="whitespace-nowrap text-xs">{when(m.createdAt)}</span> },
    { key: 't', header: 'Type', cell: (m) => <StatusPill value={m.type} tone="muted" /> },
    { key: 'c', header: 'Stock', align: 'right', cell: (m) => <span className={m.stockDelta > 0 ? 'text-success' : m.stockDelta < 0 ? 'text-promo' : ''}>{m.stockDelta > 0 ? '+' : ''}{m.stockDelta}</span> },
    { key: 'r', header: 'Reserved', align: 'right', cell: (m) => (m.reservedDelta > 0 ? '+' : '') + m.reservedDelta },
    { key: 'a', header: 'After', align: 'right', cell: (m) => m.stockAfter },
    { key: 'n', header: 'By / note', cell: (m) => <span className="text-xs text-muted-foreground">{m.actor ? `${m.actor.firstName} ${m.actor.lastName}` : m.orderId ? 'Order' : 'System'}{m.note ? ` — ${m.note}` : ''}</span> },
  ];
  return (
    <div>
      <p className="mb-3 text-sm text-muted-foreground">{label(v)} · <span className="font-mono">{v.sku}</span></p>
      {q.isError ? <ErrorNote error={q.error} /> : <DataTable columns={cols} rows={q.data?.items} loading={q.isLoading} rowKey={(m) => m.id} />}
      {q.data && <Pagination page={q.data.meta.page} pages={q.data.meta.totalPages} total={q.data.meta.total} onChange={setPage} />}
    </div>
  );
}

export function InventoryAdmin() {
  const can = useCan();
  const sp = useSearchParams();
  const [search, setSearch] = useState('');
  const outOnly = sp.get('filter') === 'out';
  const [low, setLow] = useState(sp.get('filter') === 'low' || outOnly);
  const [page, setPage] = useState(1);
  const [adjust, setAdjust] = useState<Variant | null>(null);
  const [history, setHistory] = useState<Variant | null>(null);
  const q = useQuery({ queryKey: ['admin', 'inventory', search, low, page], queryFn: () => api<Paginated<Variant>>(`/admin/inventory/variants${qs({ search, lowStock: low || undefined, page, limit: 25 })}`), placeholderData: keepPreviousData });
  const columns: Column<Variant>[] = [
    { key: 'p', header: 'Product', cell: (v) => <div><p className="font-medium">{resolveLocalized(v.productName, 'en')}</p>{v.variantName && <p className="text-xs text-muted-foreground">{resolveLocalized(v.variantName, 'en')}</p>}</div> },
    { key: 'sku', header: 'SKU', cell: (v) => <span className="font-mono text-xs">{v.sku}</span> },
    { key: 'st', header: 'On hand', align: 'right', cell: (v) => v.stock },
    { key: 'r', header: 'Reserved', align: 'right', cell: (v) => v.reservedStock },
    { key: 'a', header: 'Available', align: 'right', cell: (v) => <span className={v.available <= 0 ? 'font-bold text-promo' : v.isLow ? 'font-bold text-warning' : 'font-semibold'}>{v.available}</span> },
    { key: 'l', header: 'Status', cell: (v) => (!v.isActive ? <StatusPill value="DRAFT" /> : v.available <= 0 ? <StatusPill value="Out of stock" tone="promo" /> : v.isLow ? <StatusPill value="Low" tone="warning" /> : <StatusPill value="OK" tone="success" />) },
    { key: 'x', header: '', align: 'right', cell: (v) => (
      <div className="flex justify-end gap-1">
        {can('inventory:adjust') && <Button size="sm" variant="outline" onClick={() => setAdjust(v)}><PackagePlus />Adjust</Button>}
        <Button size="icon-sm" variant="ghost" aria-label={`Stock history of ${v.sku}`} onClick={() => setHistory(v)}><History /></Button>
      </div>) },
  ];
  return (
    <>
      <PageHeader title="Inventory" description="Available = on hand − reserved by unpaid orders. Lowest availability first. Every change is logged." />
      <Card padded={false}>
        <div className="flex flex-wrap items-center gap-4 border-b border-border p-4">
          <SearchInput className="w-full sm:w-72" value={search} onChange={(v) => { setSearch(v); setPage(1); }} placeholder="SKU or product name" />
          <Switch label="Low stock only" checked={low} onChange={(v) => { setLow(v); setPage(1); }} />
        </div>
        {q.isError ? <div className="p-4"><ErrorNote error={q.error} retry={() => void q.refetch()} /></div> : <DataTable columns={columns} rows={outOnly ? q.data?.items.filter((v) => v.available <= 0) : q.data?.items} loading={q.isLoading} rowKey={(v) => v.id} />}
        {q.data && <Pagination page={q.data.meta.page} pages={q.data.meta.totalPages} total={q.data.meta.total} onChange={setPage} />}
      </Card>
      <Modal open={!!adjust} onOpenChange={(o) => !o && setAdjust(null)} title="Adjust stock">{adjust && <AdjustForm v={adjust} onDone={() => setAdjust(null)} />}</Modal>
      <Modal wide open={!!history} onOpenChange={(o) => !o && setHistory(null)} title="Stock history">{history && <Movements v={history} />}</Modal>
    </>
  );
}
