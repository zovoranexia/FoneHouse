'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Card, DataTable, ErrorNote, Modal, PageHeader, Pagination, SearchInput, StatusPill, Switch, type Column } from '@/components/admin/ui';
import { Button } from '@/components/ui/button';
import { Field, Input, Select } from '@/components/ui/form';
import { api, errorMessage } from '@/lib/api-client';
import { isoToLocalInput, localInputToIso, money, qs, when, type Paginated } from '@/lib/admin/utils';
import { DeleteButton } from './crud';
import { FormActions, Grid, LocalizedInput, NumberInput, cleanLoc, type Loc } from './fields';
import { useCan } from './shell';

interface Coupon { id: string; code: string; description: Loc | null; discountType: 'PERCENTAGE' | 'FIXED_AMOUNT'; discountValue: string; minOrderAmount: string | null; maxDiscountAmount: string | null; usageLimit: number | null; usedCount: number; perUserLimit: number | null; firstOrderOnly: boolean; startsAt: string | null; endsAt: string | null; isActive: boolean }
const n = (s: string | null) => (s === null ? null : Number(s));

function CouponForm({ c, onDone }: { c: Coupon | null; onDone: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState({ code: c?.code ?? '', description: c?.description ?? { en: '' }, discountType: c?.discountType ?? 'PERCENTAGE', discountValue: n(c?.discountValue ?? null) as number | null, minOrderAmount: n(c?.minOrderAmount ?? null), maxDiscountAmount: n(c?.maxDiscountAmount ?? null), usageLimit: c?.usageLimit ?? null, perUserLimit: c?.perUserLimit ?? null, firstOrderOnly: c?.firstOrderOnly ?? false, startsAt: isoToLocalInput(c?.startsAt), endsAt: isoToLocalInput(c?.endsAt), isActive: c?.isActive ?? true });
  const save = useMutation({
    mutationFn: () => {
      const body = { description: cleanLoc(f.description), discountType: f.discountType, discountValue: f.discountValue, minOrderAmount: f.minOrderAmount, maxDiscountAmount: f.discountType === 'PERCENTAGE' ? f.maxDiscountAmount : null, usageLimit: f.usageLimit, perUserLimit: f.perUserLimit, firstOrderOnly: f.firstOrderOnly, startsAt: localInputToIso(f.startsAt), endsAt: localInputToIso(f.endsAt), isActive: f.isActive };
      return c ? api(`/admin/coupons/${c.id}`, { method: 'PATCH', body }) : api('/admin/coupons', { method: 'POST', body: { code: f.code, ...body } });
    },
    onSuccess: () => { toast.success('Coupon saved'); void qc.invalidateQueries({ queryKey: ['admin', 'coupons'] }); onDone(); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const pct = f.discountType === 'PERCENTAGE';
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
      <Grid>
        <Field label="Code" htmlFor="cp-code" hint={c ? 'The code cannot be changed' : '3–32 letters, digits, - or _ (saved in capitals)'}><Input id="cp-code" required disabled={!!c} value={f.code} onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase() })} maxLength={32} className="font-mono uppercase" /></Field>
        <div className="flex items-end pb-2"><Switch label="Active" checked={f.isActive} onChange={(isActive) => setF({ ...f, isActive })} /></div>
      </Grid>
      <LocalizedInput label="Description (shown to the customer)" maxLength={200} value={f.description} onChange={(description) => setF({ ...f, description })} />
      <Grid cols={3}>
        <Field label="Discount type" htmlFor="cp-type"><Select id="cp-type" value={f.discountType} onChange={(e) => setF({ ...f, discountType: e.target.value as Coupon['discountType'] })}><option value="PERCENTAGE">Percentage</option><option value="FIXED_AMOUNT">Fixed amount (USD)</option></Select></Field>
        <Field label={pct ? 'Percent off' : 'Amount off (USD)'} htmlFor="cp-val"><NumberInput id="cp-val" required min={0.01} max={pct ? 100 : 100000} step="0.01" value={f.discountValue} onChange={(discountValue) => setF({ ...f, discountValue })} /></Field>
        {pct && <Field label="Max discount (USD)" htmlFor="cp-cap" hint="Optional cap"><NumberInput id="cp-cap" min={0} step="0.01" value={f.maxDiscountAmount} onChange={(maxDiscountAmount) => setF({ ...f, maxDiscountAmount })} /></Field>}
      </Grid>
      <Grid cols={3}>
        <Field label="Minimum order (USD)" htmlFor="cp-min"><NumberInput id="cp-min" min={0} step="0.01" value={f.minOrderAmount} onChange={(minOrderAmount) => setF({ ...f, minOrderAmount })} /></Field>
        <Field label="Total uses" htmlFor="cp-use" hint="Empty = unlimited"><NumberInput id="cp-use" min={1} step="1" value={f.usageLimit} onChange={(usageLimit) => setF({ ...f, usageLimit })} /></Field>
        <Field label="Uses per customer" htmlFor="cp-per"><NumberInput id="cp-per" min={1} step="1" value={f.perUserLimit} onChange={(perUserLimit) => setF({ ...f, perUserLimit })} /></Field>
      </Grid>
      <Grid>
        <Field label="Starts (Dili time)" htmlFor="cp-s"><Input id="cp-s" type="datetime-local" value={f.startsAt} onChange={(e) => setF({ ...f, startsAt: e.target.value })} /></Field>
        <Field label="Ends (Dili time)" htmlFor="cp-e"><Input id="cp-e" type="datetime-local" value={f.endsAt} onChange={(e) => setF({ ...f, endsAt: e.target.value })} /></Field>
      </Grid>
      <Switch label="First order only" checked={f.firstOrderOnly} onChange={(firstOrderOnly) => setF({ ...f, firstOrderOnly })} />
      <FormActions onCancel={onDone} busy={save.isPending} />
    </form>
  );
}

export function CouponsAdmin() {
  const can = useCan();
  const qc = useQueryClient();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<Coupon | 'new' | null>(null);
  const q = useQuery({ queryKey: ['admin', 'coupons', page, search], queryFn: () => api<Paginated<Coupon>>(`/admin/coupons${qs({ page, limit: 20, search })}`) });
  const del = useMutation({ mutationFn: (id: string) => api(`/admin/coupons/${id}`, { method: 'DELETE' }), onSuccess: () => { toast.success('Coupon deleted'); void qc.invalidateQueries({ queryKey: ['admin', 'coupons'] }); }, onError: (e) => toast.error(errorMessage(e)) });
  const columns: Column<Coupon>[] = [
    { key: 'c', header: 'Code', cell: (c) => <div><p className="font-mono font-bold">{c.code}</p>{c.firstOrderOnly && <p className="text-xs text-muted-foreground">First order only</p>}</div> },
    { key: 'd', header: 'Discount', cell: (c) => c.discountType === 'PERCENTAGE' ? `${Number(c.discountValue)}%${c.maxDiscountAmount ? ` (max ${money(Number(c.maxDiscountAmount))})` : ''}` : money(Number(c.discountValue)) },
    { key: 'm', header: 'Min order', cell: (c) => (c.minOrderAmount ? money(Number(c.minOrderAmount)) : '—') },
    { key: 'u', header: 'Used', align: 'right', cell: (c) => `${c.usedCount}${c.usageLimit ? ` / ${c.usageLimit}` : ''}` },
    { key: 'w', header: 'Valid', cell: (c) => <span className="text-xs text-muted-foreground">{c.startsAt || c.endsAt ? `${when(c.startsAt, false)} → ${when(c.endsAt, false)}` : 'Always'}</span> },
    { key: 's', header: 'Status', cell: (c) => <StatusPill value={c.isActive ? 'ACTIVE' : 'DRAFT'} /> },
    { key: 'a', header: '', align: 'right', cell: (c) => (
      <div className="flex justify-end gap-1">
        {can('coupons:update') && <Button variant="ghost" size="icon-sm" aria-label={`Edit ${c.code}`} onClick={() => setEditing(c)}><Pencil /></Button>}
        {can('coupons:delete') && <DeleteButton label={c.code} what="coupon" busy={del.isPending} onConfirm={() => del.mutateAsync(c.id)} />}
      </div>) },
  ];
  return (
    <>
      <PageHeader title="Coupons" description="Discount codes customers enter at checkout." actions={can('coupons:create') ? <Button onClick={() => setEditing('new')}><Plus />New coupon</Button> : undefined} />
      <Card padded={false}>
        <div className="border-b border-border p-4"><SearchInput className="max-w-xs" value={search} onChange={(v) => { setSearch(v); setPage(1); }} placeholder="Search by code" /></div>
        {q.isError ? <div className="p-4"><ErrorNote error={q.error} retry={() => void q.refetch()} /></div> : <DataTable columns={columns} rows={q.data?.items} loading={q.isLoading} rowKey={(c) => c.id} />}
        {q.data && <Pagination page={q.data.meta.page} pages={q.data.meta.totalPages} total={q.data.meta.total} onChange={setPage} />}
      </Card>
      <Modal wide open={!!editing} onOpenChange={(v) => !v && setEditing(null)} title={editing === 'new' ? 'New coupon' : 'Edit coupon'}>
        {editing && <CouponForm key={editing === 'new' ? 'new' : editing.id} c={editing === 'new' ? null : editing} onDone={() => setEditing(null)} />}
      </Modal>
    </>
  );
}
