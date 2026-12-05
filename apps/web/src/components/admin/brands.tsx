'use client';

import { Pencil, Plus } from 'lucide-react';
import { useState } from 'react';
import { Card, DataTable, EmptyState, ErrorNote, Modal, PageHeader, StatusPill, Switch, type Column } from '@/components/admin/ui';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/form';
import { DeleteButton, useCrud } from './crud';
import { FormActions, Grid, ImageField, LocalizedInput, NumberInput, cleanLoc, emptyLoc, type Loc } from './fields';
import { useCan } from './shell';

interface Brand { id: string; slug: string; name: string; logoUrl: string | null; description: Loc | null; website: string | null; sortOrder: number; isActive: boolean; _count: { products: number } }

function BrandForm({ brand, onDone, save }: { brand: Brand | null; onDone: () => void; save: ReturnType<typeof useCrud<Brand>>['save'] }) {
  const [f, setF] = useState({ name: brand?.name ?? '', slug: brand?.slug ?? '', logoUrl: brand?.logoUrl ?? null as string | null, description: brand?.description ?? emptyLoc(), website: brand?.website ?? '', sortOrder: brand?.sortOrder ?? 0, isActive: brand?.isActive ?? true });
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate({ id: brand?.id, body: { name: f.name.trim(), ...(f.slug ? { slug: f.slug.trim() } : {}), logoUrl: f.logoUrl || null, description: cleanLoc(f.description), website: f.website.trim() || null, sortOrder: f.sortOrder, isActive: f.isActive } }, { onSuccess: onDone }); }}>
      <Grid>
        <Field label="Name" htmlFor="b-name"><Input id="b-name" required maxLength={60} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="URL slug" htmlFor="b-slug" hint="Leave empty to generate from the name"><Input id="b-slug" value={f.slug} onChange={(e) => setF({ ...f, slug: e.target.value })} pattern="[a-z0-9]+(-[a-z0-9]+)*" /></Field>
      </Grid>
      <ImageField label="Logo" kind="brand" value={f.logoUrl} onChange={(logoUrl) => setF({ ...f, logoUrl })} />
      <LocalizedInput label="Description" multiline maxLength={500} value={f.description} onChange={(description) => setF({ ...f, description })} />
      <Grid>
        <Field label="Website" htmlFor="b-web" hint="https:// only"><Input id="b-web" type="url" value={f.website} onChange={(e) => setF({ ...f, website: e.target.value })} /></Field>
        <Field label="Sort order" htmlFor="b-sort"><NumberInput id="b-sort" min={0} max={9999} value={f.sortOrder} onChange={(v) => setF({ ...f, sortOrder: v ?? 0 })} /></Field>
      </Grid>
      <Switch label="Visible in the store" checked={f.isActive} onChange={(isActive) => setF({ ...f, isActive })} />
      <FormActions onCancel={onDone} busy={save.isPending} />
    </form>
  );
}

export function BrandsAdmin() {
  const can = useCan();
  const { list, save, remove } = useCrud<Brand>('/admin/brands', 'brands');
  const [editing, setEditing] = useState<Brand | 'new' | null>(null);
  const columns: Column<Brand>[] = [
    { key: 'logo', header: '', className: 'w-14', cell: (b) => b.logoUrl ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={b.logoUrl} alt="" className="size-10 rounded-md border border-border object-contain bg-white" /> : <div className="size-10 rounded-md bg-muted" /> },
    { key: 'name', header: 'Brand', cell: (b) => <div><p className="font-semibold">{b.name}</p><p className="text-xs text-muted-foreground">/{b.slug}</p></div> },
    { key: 'p', header: 'Products', align: 'right', cell: (b) => b._count.products },
    { key: 's', header: 'Status', cell: (b) => <StatusPill value={b.isActive ? 'ACTIVE' : 'DRAFT'} /> },
    { key: 'a', header: '', align: 'right', cell: (b) => (
      <div className="flex justify-end gap-1">
        {can('brands:update') && <Button variant="ghost" size="icon-sm" aria-label={`Edit ${b.name}`} onClick={() => setEditing(b)}><Pencil /></Button>}
        {can('brands:delete') && <DeleteButton label={b.name} what="brand" busy={remove.isPending} onConfirm={() => remove.mutateAsync(b.id)} />}
      </div>) },
  ];
  return (
    <>
      <PageHeader title="Brands" description="Brands shown on the Brands page and as product filters." actions={can('brands:create') ? <Button onClick={() => setEditing('new')}><Plus />New brand</Button> : undefined} />
      <Card padded={false}>
        {list.isError ? <div className="p-4"><ErrorNote error={list.error} retry={() => void list.refetch()} /></div> : <DataTable columns={columns} rows={list.data} loading={list.isLoading} rowKey={(b) => b.id} empty={<EmptyState title="No brands yet" />} />}
      </Card>
      <Modal open={!!editing} onOpenChange={(v) => !v && setEditing(null)} title={editing === 'new' ? 'New brand' : 'Edit brand'}>
        {editing && <BrandForm key={editing === 'new' ? 'new' : editing.id} brand={editing === 'new' ? null : editing} save={save} onDone={() => setEditing(null)} />}
      </Modal>
    </>
  );
}
