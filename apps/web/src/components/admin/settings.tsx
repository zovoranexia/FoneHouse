'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Card, DataTable, ErrorNote, Modal, PageHeader, StatusPill, Switch, type Column } from '@/components/admin/ui';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/form';
import { Skeleton } from '@/components/ui/misc';
import { SOCIAL_LABEL } from '@/components/common/social-links';
import { api, errorMessage } from '@/lib/api-client';
import { money } from '@/lib/admin/utils';
import { FormActions, Grid, LocalizedInput, NumberInput, cleanLoc, type Loc } from './fields';
import { useCan } from './shell';

type FieldSpec = { name: string; label: string; kind: 'text' | 'number' | 'bool' | 'loc' | 'multiloc' | 'url'; hint?: string };
const SECTIONS: Array<{ key: string; title: string; description: string; fields: FieldSpec[] }> = [
  { key: 'store.profile', title: 'Store profile', description: 'Name and tagline used in the footer, e-mails and page titles.', fields: [{ name: 'name', label: 'Store name', kind: 'text' }, { name: 'domain', label: 'Domain', kind: 'text' }, { name: 'tagline', label: 'Tagline', kind: 'loc' }, { name: 'about', label: 'About the store', kind: 'loc', hint: 'Short description shown in the footer, the contact page and search-engine results' }] },
  { key: 'store.contact', title: 'Contact', description: 'Shown in the top bar, footer, contact page and order e-mails.', fields: [{ name: 'supportEmail', label: 'Support email', kind: 'text' }, { name: 'phone', label: 'Phone', kind: 'text' }, { name: 'whatsapp', label: 'WhatsApp number', kind: 'text', hint: 'International format, digits only' }] },
  { key: 'store.office', title: 'Office & pickup', description: 'Where customers collect orders and pay cash. Printed on pickup slips.', fields: [{ name: 'name', label: 'Office name', kind: 'text' }, { name: 'addressLine', label: 'Address', kind: 'text' }, { name: 'municipality', label: 'Municipality code', kind: 'text', hint: 'e.g. TL-DI' }, { name: 'mapUrl', label: 'Map link', kind: 'url' }, { name: 'openingHours', label: 'Opening hours', kind: 'loc' }] },
  { key: 'store.social', title: 'Social links', description: 'Leave a field empty to hide that icon in the footer.', fields: ['instagram', 'tiktok', 'youtube', 'facebook', 'x', 'pinterest', 'linkedin', 'whatsapp'].map((n) => ({ name: n, label: SOCIAL_LABEL[n] ?? n[0]!.toUpperCase() + n.slice(1), kind: 'url' as const })) },
  { key: 'shipping.config', title: 'Fulfilment', description: 'Which fulfilment options checkout offers. Zone prices live under Shipping zones.', fields: [{ name: 'deliveryEnabled', label: 'Home delivery', kind: 'bool' }, { name: 'officePickupEnabled', label: 'Office pickup', kind: 'bool' }, { name: 'defaultFreeShippingThreshold', label: 'Default free-shipping threshold (USD)', kind: 'number' }] },
  { key: 'tax.config', title: 'Tax', description: 'Added at checkout when enabled.', fields: [{ name: 'enabled', label: 'Charge tax', kind: 'bool' }, { name: 'ratePercent', label: 'Rate (%)', kind: 'number' }, { name: 'label', label: 'Label shown to customers', kind: 'text' }, { name: 'pricesIncludeTax', label: 'Prices already include tax', kind: 'bool' }] },
  { key: 'order.config', title: 'Orders', description: 'Timing rules for unpaid orders.', fields: [{ name: 'unpaidOrderExpiryHours', label: 'Cancel unpaid orders after (hours)', kind: 'number', hint: 'Frees the reserved stock' }, { name: 'cashPickupWindowHours', label: 'Cash-at-office pickup window (hours)', kind: 'number' }, { name: 'lowStockAlertEnabled', label: 'Low-stock alerts', kind: 'bool' }] },
];

interface Setting { key: string; value: Record<string, unknown> }

function SectionForm({ spec, setting, canEdit }: { spec: (typeof SECTIONS)[number]; setting: Setting; canEdit: boolean }) {
  const qc = useQueryClient();
  const [v, setV] = useState<Record<string, unknown>>(setting.value);
  const dirty = JSON.stringify(v) !== JSON.stringify(setting.value);
  const save = useMutation({
    mutationFn: () => api(`/admin/settings/${spec.key}`, { method: 'PUT', body: { value: Object.fromEntries(Object.entries(v).map(([k, val]) => [k, spec.fields.find((f) => f.name === k)?.kind === 'loc' ? cleanLoc(val as Loc) : val])) } }),
    onSuccess: () => { toast.success(`${spec.title} saved`); void qc.invalidateQueries({ queryKey: ['admin', 'settings'] }); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <Card title={spec.title}>
      <p className="-mt-1 mb-4 text-sm text-muted-foreground">{spec.description}</p>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <Grid>
          {spec.fields.map((f) => {
            const id = `${spec.key}-${f.name}`;
            const set = (val: unknown) => setV({ ...v, [f.name]: val });
            if (f.kind === 'loc' || f.kind === 'multiloc') return <div key={f.name} className="sm:col-span-2"><LocalizedInput label={f.label} value={(v[f.name] as Loc) ?? { en: '' }} onChange={set} hint={f.hint} /></div>;
            if (f.kind === 'bool') return <div key={f.name} className="flex items-center"><Switch label={f.label} checked={!!v[f.name]} disabled={!canEdit} onChange={set} /></div>;
            if (f.kind === 'number') return <Field key={f.name} label={f.label} htmlFor={id} hint={f.hint}><NumberInput id={id} min={0} step="any" disabled={!canEdit} value={(v[f.name] as number) ?? null} onChange={(n) => set(n ?? 0)} /></Field>;
            return <Field key={f.name} label={f.label} htmlFor={id} hint={f.hint}><Input id={id} type={f.kind === 'url' ? 'url' : 'text'} disabled={!canEdit} value={(v[f.name] as string) ?? ''} onChange={(e) => set(e.target.value)} /></Field>;
          })}
        </Grid>
        {canEdit && <div className="flex justify-end"><Button type="submit" disabled={!dirty} loading={save.isPending}>Save</Button></div>}
      </form>
    </Card>
  );
}

export function SettingsAdmin() {
  const can = useCan();
  const q = useQuery({ queryKey: ['admin', 'settings'], queryFn: () => api<Setting[]>('/admin/settings') });
  if (q.isError) return <><PageHeader title="Store settings" /><ErrorNote error={q.error} retry={() => void q.refetch()} /></>;
  if (!q.data) return <><PageHeader title="Store settings" /><Skeleton className="h-96" /></>;
  const byKey = new Map(q.data.map((s) => [s.key, s]));
  return (
    <>
      <PageHeader title="Store settings" description="Changes go live on the storefront within a couple of minutes." />
      <div className="space-y-6">
        {SECTIONS.map((s) => byKey.has(s.key) && <SectionForm key={`${s.key}-${JSON.stringify(byKey.get(s.key)!.value)}`} spec={s} setting={byKey.get(s.key)!} canEdit={can('settings:update')} />)}
      </div>
    </>
  );
}

/* ── shipping zones ─────────────────────────────────────────────────────── */

interface Zone { code: string; name: string; rate: string; freeShippingThreshold: string | null; estimatedDaysMin: number; estimatedDaysMax: number; isActive: boolean }

function ZoneForm({ z, onDone }: { z: Zone; onDone: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState({ rate: Number(z.rate) as number | null, free: z.freeShippingThreshold === null ? null : Number(z.freeShippingThreshold), min: z.estimatedDaysMin as number | null, max: z.estimatedDaysMax as number | null, isActive: z.isActive });
  const save = useMutation({
    mutationFn: () => api(`/admin/shipping-zones/${z.code}`, { method: 'PATCH', body: { rate: f.rate ?? 0, freeShippingThreshold: f.free, estimatedDaysMin: f.min ?? 0, estimatedDaysMax: f.max ?? 0, isActive: f.isActive } }),
    onSuccess: () => { toast.success(`${z.name} updated`); void qc.invalidateQueries({ queryKey: ['admin', 'zones'] }); onDone(); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
      <Grid>
        <Field label="Delivery fee (USD)" htmlFor="z-rate"><NumberInput id="z-rate" required min={0} max={10000} step="0.01" value={f.rate} onChange={(rate) => setF({ ...f, rate })} /></Field>
        <Field label="Free above (USD)" htmlFor="z-free" hint="Empty = never free"><NumberInput id="z-free" min={0} step="0.01" value={f.free} onChange={(free) => setF({ ...f, free })} /></Field>
        <Field label="Fastest (days)" htmlFor="z-min"><NumberInput id="z-min" required min={0} max={60} step="1" value={f.min} onChange={(min) => setF({ ...f, min })} /></Field>
        <Field label="Slowest (days)" htmlFor="z-max"><NumberInput id="z-max" required min={0} max={60} step="1" value={f.max} onChange={(max) => setF({ ...f, max })} /></Field>
      </Grid>
      <Switch label="Deliver to this municipality" checked={f.isActive} onChange={(isActive) => setF({ ...f, isActive })} />
      <FormActions onCancel={onDone} busy={save.isPending} />
    </form>
  );
}

export function ShippingAdmin() {
  const can = useCan();
  const q = useQuery({ queryKey: ['admin', 'zones'], queryFn: () => api<Zone[]>('/admin/shipping-zones') });
  const [editing, setEditing] = useState<Zone | null>(null);
  const columns: Column<Zone>[] = [
    { key: 'n', header: 'Municipality', cell: (z) => <div><p className="font-semibold">{z.name}</p><p className="font-mono text-xs text-muted-foreground">{z.code}</p></div> },
    { key: 'r', header: 'Fee', align: 'right', cell: (z) => money(Number(z.rate)) },
    { key: 'f', header: 'Free above', align: 'right', cell: (z) => (z.freeShippingThreshold === null ? '—' : money(Number(z.freeShippingThreshold))) },
    { key: 'd', header: 'Days', align: 'right', cell: (z) => `${z.estimatedDaysMin}–${z.estimatedDaysMax}` },
    { key: 's', header: 'Status', cell: (z) => <StatusPill value={z.isActive ? 'ACTIVE' : 'DRAFT'} /> },
    { key: 'a', header: '', align: 'right', cell: (z) => can('settings:update') && <Button size="icon-sm" variant="ghost" aria-label={`Edit ${z.name}`} onClick={() => setEditing(z)}><Pencil /></Button> },
  ];
  return (
    <>
      <PageHeader title="Shipping zones" description="Delivery fees and estimated times for each of Timor-Leste's 13 municipalities." />
      <Card padded={false}>{q.isError ? <div className="p-4"><ErrorNote error={q.error} retry={() => void q.refetch()} /></div> : <DataTable columns={columns} rows={q.data} loading={q.isLoading} rowKey={(z) => z.code} />}</Card>
      <Modal open={!!editing} onOpenChange={(o) => !o && setEditing(null)} title={editing ? `Shipping to ${editing.name}` : ''}>{editing && <ZoneForm key={editing.code} z={editing} onDone={() => setEditing(null)} />}</Modal>
    </>
  );
}
