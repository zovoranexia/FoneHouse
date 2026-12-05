'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { resolveLocalized } from '@fonehaus/shared';
import { Card, DataTable, EmptyState, ErrorNote, Modal, PageHeader, StatusPill, Switch, type Column } from '@/components/admin/ui';
import { Button } from '@/components/ui/button';
import { Field, Input, Select } from '@/components/ui/form';
import { Skeleton } from '@/components/ui/misc';
import { api, errorMessage } from '@/lib/api-client';
import { isoToLocalInput, localInputToIso, money, qs, when, type Paginated } from '@/lib/admin/utils';
import { DeleteButton } from './crud';
import { FormActions, Grid, ImageField, LocalizedInput, NumberInput, cleanLoc, type Loc } from './fields';
import { useCan } from './shell';

interface FlashSale { id: string; slug: string; title: Loc; subtitle: Loc | null; discountLabel: Loc | null; ctaUrl: string; bannerImageUrl: string | null; startsAt: string; endsAt: string; isActive: boolean; _count?: { products: number } }
interface Line { productId: string; name: string; basePrice: number | null; discountType: 'PERCENTAGE' | 'FIXED_AMOUNT'; discountValue: number | null; stockLimit: number | null; perCustomerLimit: number | null; soldCount: number }
interface FlashDetail extends FlashSale { products: Array<{ productId: string; discountType: Line['discountType']; discountValue: string; stockLimit: number | null; soldCount: number; perCustomerLimit: number | null; product: { name: Loc; minPrice: string } }> }
interface ProductHit { id: string; name: Loc; minPrice: number | null; status: string }

function ProductPicker({ taken, onPick }: { taken: Set<string>; onPick: (p: ProductHit) => void }) {
  const [text, setText] = useState('');
  const q = useQuery({ queryKey: ['admin', 'product-search', text], enabled: text.trim().length >= 2, queryFn: () => api<Paginated<ProductHit>>(`/admin/products${qs({ search: text.trim(), status: 'ACTIVE', limit: 8 })}`) });
  return (
    <div className="relative">
      <Input aria-label="Search products to add" placeholder="Search active products to add…" value={text} onChange={(e) => setText(e.target.value)} />
      {text.trim().length >= 2 && (
        <ul className="absolute z-10 mt-1 max-h-60 w-full overflow-auto rounded-lg border border-border bg-card shadow-lg">
          {q.isLoading && <li className="p-3 text-sm text-muted-foreground">Searching…</li>}
          {q.data?.items.length === 0 && <li className="p-3 text-sm text-muted-foreground">No active products match.</li>}
          {q.data?.items.map((p) => (
            <li key={p.id}><button type="button" disabled={taken.has(p.id)} className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-muted disabled:opacity-40" onClick={() => { onPick(p); setText(''); }}><span>{resolveLocalized(p.name, 'en')}</span><span className="text-muted-foreground">{taken.has(p.id) ? 'added' : money(p.minPrice)}</span></button></li>
          ))}
        </ul>
      )}
    </div>
  );
}

function SaleForm({ sale, onDone }: { sale: FlashDetail | null; onDone: () => void }) {
  const qc = useQueryClient();
  const can = useCan();
  const [f, setF] = useState({ title: sale?.title ?? { en: '' }, subtitle: sale?.subtitle ?? { en: '' }, discountLabel: sale?.discountLabel ?? { en: '' }, ctaUrl: sale?.ctaUrl ?? '/deals', bannerImageUrl: sale?.bannerImageUrl ?? null as string | null, startsAt: isoToLocalInput(sale?.startsAt), endsAt: isoToLocalInput(sale?.endsAt), isActive: sale?.isActive ?? true });
  const [lines, setLines] = useState<Line[]>(() => sale?.products.map((p) => ({ productId: p.productId, name: resolveLocalized(p.product.name, 'en'), basePrice: Number(p.product.minPrice), discountType: p.discountType, discountValue: Number(p.discountValue), stockLimit: p.stockLimit, perCustomerLimit: p.perCustomerLimit, soldCount: p.soldCount })) ?? []);
  const patch = (i: number, p: Partial<Line>) => setLines(lines.map((l, j) => (j === i ? { ...l, ...p } : l)));

  const save = useMutation({
    mutationFn: () => {
      const body = {
        title: cleanLoc(f.title), subtitle: cleanLoc(f.subtitle), discountLabel: cleanLoc(f.discountLabel), ctaUrl: f.ctaUrl.trim() || '/deals', bannerImageUrl: f.bannerImageUrl || null,
        startsAt: localInputToIso(f.startsAt), endsAt: localInputToIso(f.endsAt), isActive: f.isActive,
        // Replacing the product list needs flash_sales:create on top of update (the API refuses the whole save otherwise).
        ...(!sale || can('flash_sales:create') ? { products: lines.map((l) => ({ productId: l.productId, discountType: l.discountType, discountValue: l.discountValue, stockLimit: l.stockLimit, perCustomerLimit: l.perCustomerLimit })) } : {}),
      };
      return sale ? api(`/admin/flash-sales/${sale.id}`, { method: 'PATCH', body }) : api('/admin/flash-sales', { method: 'POST', body });
    },
    onSuccess: () => { toast.success('Flash sale saved'); void qc.invalidateQueries({ queryKey: ['admin', 'flash-sales'] }); void qc.invalidateQueries({ queryKey: ['admin', 'flash-sale'] }); onDone(); },
    onError: (e) => toast.error(errorMessage(e)),
  });

  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (!f.startsAt || !f.endsAt) return void toast.error('Set a start and an end time'); save.mutate(); }}>
      <LocalizedInput label="Title" required maxLength={60} value={f.title} onChange={(title) => setF({ ...f, title })} />
      <Grid><LocalizedInput label="Subtitle" maxLength={120} value={f.subtitle} onChange={(subtitle) => setF({ ...f, subtitle })} /><LocalizedInput label="Discount label" maxLength={40} value={f.discountLabel} onChange={(discountLabel) => setF({ ...f, discountLabel })} hint="e.g. UP TO 50% OFF" /></Grid>
      <Grid cols={3}>
        <Field label="Starts (Dili time)" htmlFor="fs-s"><Input id="fs-s" required type="datetime-local" value={f.startsAt} onChange={(e) => setF({ ...f, startsAt: e.target.value })} /></Field>
        <Field label="Ends (Dili time)" htmlFor="fs-e"><Input id="fs-e" required type="datetime-local" value={f.endsAt} onChange={(e) => setF({ ...f, endsAt: e.target.value })} /></Field>
        <Field label="Button link" htmlFor="fs-cta"><Input id="fs-cta" value={f.ctaUrl} onChange={(e) => setF({ ...f, ctaUrl: e.target.value })} /></Field>
      </Grid>
      <ImageField label="Banner image" kind="banner" value={f.bannerImageUrl} onChange={(bannerImageUrl) => setF({ ...f, bannerImageUrl })} />
      <Switch label="Active" checked={f.isActive} onChange={(isActive) => setF({ ...f, isActive })} />

      <fieldset className="space-y-3 rounded-lg border border-border p-4">
        <legend className="px-1 text-sm font-semibold">Products on sale ({lines.length})</legend>
        <p className="text-xs text-muted-foreground">One discount rule per product; it applies to every variant. The stock limit caps how many units sell at the flash price.</p>
        <ProductPicker taken={new Set(lines.map((l) => l.productId))} onPick={(p) => setLines([...lines, { productId: p.id, name: resolveLocalized(p.name, 'en'), basePrice: p.minPrice, discountType: 'PERCENTAGE', discountValue: 20, stockLimit: null, perCustomerLimit: null, soldCount: 0 }])} />
        {lines.map((l, i) => {
          const price = l.basePrice === null || l.discountValue === null ? null : l.discountType === 'PERCENTAGE' ? l.basePrice * (1 - l.discountValue / 100) : Math.max(0, l.basePrice - l.discountValue);
          return (
            <div key={l.productId} className="grid items-end gap-3 rounded-lg bg-muted/50 p-3 sm:grid-cols-[1fr_130px_100px_100px_100px_auto]">
              <div className="min-w-0"><p className="truncate text-sm font-semibold">{l.name}</p><p className="text-xs text-muted-foreground">From {money(l.basePrice)}{price !== null && <> → <span className="font-semibold text-promo">{money(price)}</span></>}{l.soldCount > 0 && ` · ${l.soldCount} sold`}</p></div>
              <Select aria-label="Discount type" value={l.discountType} onChange={(e) => patch(i, { discountType: e.target.value as Line['discountType'] })}><option value="PERCENTAGE">% off</option><option value="FIXED_AMOUNT">USD off</option></Select>
              <NumberInput aria-label="Discount value" required min={0.01} max={l.discountType === 'PERCENTAGE' ? 100 : 100000} step="0.01" value={l.discountValue} onChange={(discountValue) => patch(i, { discountValue })} />
              <NumberInput aria-label="Stock limit" placeholder="Stock cap" min={1} step="1" value={l.stockLimit} onChange={(stockLimit) => patch(i, { stockLimit })} />
              <NumberInput aria-label="Per customer limit" placeholder="Per person" min={1} step="1" value={l.perCustomerLimit} onChange={(perCustomerLimit) => patch(i, { perCustomerLimit })} />
              <Button type="button" variant="ghost" size="icon-sm" aria-label={`Remove ${l.name}`} onClick={() => setLines(lines.filter((_, j) => j !== i))}><Trash2 className="text-promo" /></Button>
            </div>
          );
        })}
      </fieldset>
      <FormActions onCancel={onDone} busy={save.isPending} />
    </form>
  );
}

function SaleEditor({ id, onDone }: { id: string | null; onDone: () => void }) {
  const q = useQuery({ queryKey: ['admin', 'flash-sale', id], enabled: !!id, queryFn: () => api<FlashDetail>(`/admin/flash-sales/${id}`), staleTime: 0, gcTime: 0 }); // never seed a form from a cached copy
  if (id && q.isError) return <ErrorNote error={q.error} />;
  if (id && !q.data) return <Skeleton className="h-64" />;
  return <SaleForm sale={q.data ?? null} onDone={onDone} />;
}

export function FlashSalesAdmin() {
  const can = useCan();
  const qc = useQueryClient();
  const [editing, setEditing] = useState<string | 'new' | null>(null);
  const q = useQuery({ queryKey: ['admin', 'flash-sales'], queryFn: () => api<FlashSale[]>('/admin/flash-sales') });
  const del = useMutation({ mutationFn: (id: string) => api(`/admin/flash-sales/${id}`, { method: 'DELETE' }), onSuccess: () => { toast.success('Flash sale deleted'); void qc.invalidateQueries({ queryKey: ['admin', 'flash-sales'] }); }, onError: (e) => toast.error(errorMessage(e)) });
  const now = Date.now();
  const phase = (s: FlashSale) => (!s.isActive ? 'DRAFT' : new Date(s.endsAt).getTime() < now ? 'ARCHIVED' : new Date(s.startsAt).getTime() > now ? 'PENDING' : 'ACTIVE');
  const columns: Column<FlashSale>[] = [
    { key: 't', header: 'Flash sale', cell: (s) => <div><p className="font-semibold">{resolveLocalized(s.title, 'en')}</p><p className="text-xs text-muted-foreground">{s._count?.products ?? 0} products</p></div> },
    { key: 'w', header: 'Runs', cell: (s) => <span className="whitespace-nowrap text-xs text-muted-foreground">{when(s.startsAt)} → {when(s.endsAt)}</span> },
    { key: 's', header: 'Status', cell: (s) => { const p = phase(s); return <StatusPill value={p === 'ACTIVE' ? 'LIVE' : p === 'PENDING' ? 'SCHEDULED' : p === 'ARCHIVED' ? 'ENDED' : 'DRAFT'} tone={p === 'ACTIVE' ? 'promo' : p === 'PENDING' ? 'gold' : 'muted'} />; } },
    { key: 'a', header: '', align: 'right', cell: (s) => (
      <div className="flex justify-end gap-1">
        {can('flash_sales:update') && <Button variant="ghost" size="icon-sm" aria-label="Edit flash sale" onClick={() => setEditing(s.id)}><Pencil /></Button>}
        {can('flash_sales:delete') && <DeleteButton label={resolveLocalized(s.title, 'en')} what="flash sale" busy={del.isPending} onConfirm={() => del.mutateAsync(s.id)} />}
      </div>) },
  ];
  return (
    <>
      <PageHeader title="Flash sales" description="Time-boxed discounts with a live countdown on the home page, the Deals page and product pages." actions={can('flash_sales:create') ? <Button onClick={() => setEditing('new')}><Plus />New flash sale</Button> : undefined} />
      <Card padded={false}>
        {q.isError ? <div className="p-4"><ErrorNote error={q.error} retry={() => void q.refetch()} /></div> : <DataTable columns={columns} rows={q.data} loading={q.isLoading} rowKey={(s) => s.id} empty={<EmptyState title="No flash sales yet" />} />}
      </Card>
      <Modal wide open={!!editing} onOpenChange={(v) => !v && setEditing(null)} title={editing === 'new' ? 'New flash sale' : 'Edit flash sale'}>
        {editing && <SaleEditor key={editing} id={editing === 'new' ? null : editing} onDone={() => setEditing(null)} />}
      </Modal>
    </>
  );
}
