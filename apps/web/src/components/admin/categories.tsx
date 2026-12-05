'use client';

import { Pencil, Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Card, DataTable, EmptyState, ErrorNote, Modal, PageHeader, StatusPill, Switch, type Column } from '@/components/admin/ui';
import { Button } from '@/components/ui/button';
import { Field, Input, Select } from '@/components/ui/form';
import { resolveLocalized } from '@fonehaus/shared';
import { ICON_KEYS, iconFor } from '@/lib/site';
import { DeleteButton, useCrud } from './crud';
import { FormActions, Grid, ImageField, LocalizedInput, NumberInput, cleanLoc, type Loc } from './fields';
import { useCan } from './shell';

interface Category { id: string; slug: string; name: Loc; description: Loc | null; imageUrl: string | null; iconKey: string | null; parentId: string | null; sortOrder: number; isActive: boolean; showOnHome: boolean; homeOrder: number; productCount: number; childCount: number }
type Row = Category & { depth: number };

function flatten(all: Category[]): Row[] {
  const byParent = new Map<string | null, Category[]>();
  for (const c of all) byParent.set(c.parentId, [...(byParent.get(c.parentId) ?? []), c]);
  const out: Row[] = [];
  const walk = (parent: string | null, depth: number) => { for (const c of byParent.get(parent) ?? []) { out.push({ ...c, depth }); walk(c.id, depth + 1); } };
  walk(null, 0);
  return out;
}

function CategoryForm({ cat, rows, onDone, save }: { cat: Category | null; rows: Row[]; onDone: () => void; save: ReturnType<typeof useCrud<Category>>['save'] }) {
  const [f, setF] = useState({ name: cat?.name ?? { en: '' }, description: cat?.description ?? { en: '' }, slug: cat?.slug ?? '', parentId: cat?.parentId ?? '', imageUrl: cat?.imageUrl ?? null as string | null, iconKey: cat?.iconKey ?? '', sortOrder: cat?.sortOrder ?? 0, isActive: cat?.isActive ?? true, showOnHome: cat?.showOnHome ?? false, homeOrder: cat?.homeOrder ?? 0 });
  // A category cannot become its own child or a child of its descendants, and the tree is capped at 3 levels.
  const blocked = useMemo(() => {
    const ids = new Set<string>();
    if (cat) { ids.add(cat.id); let grew = true; while (grew) { grew = false; for (const r of rows) if (r.parentId && ids.has(r.parentId) && !ids.has(r.id)) { ids.add(r.id); grew = true; } } }
    return ids;
  }, [cat, rows]);
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate({ id: cat?.id, body: { name: cleanLoc(f.name), description: cleanLoc(f.description), ...(f.slug ? { slug: f.slug.trim() } : {}), parentId: f.parentId || null, imageUrl: f.imageUrl || null, iconKey: f.iconKey.trim() || null, sortOrder: f.sortOrder, isActive: f.isActive, showOnHome: f.showOnHome, homeOrder: f.homeOrder } }, { onSuccess: onDone }); }}>
      <LocalizedInput label="Name" required maxLength={80} value={f.name} onChange={(name) => setF({ ...f, name })} />
      <LocalizedInput label="Description" multiline maxLength={300} value={f.description} onChange={(description) => setF({ ...f, description })} />
      <Grid>
        <Field label="Parent category" htmlFor="c-parent"><Select id="c-parent" value={f.parentId} onChange={(e) => setF({ ...f, parentId: e.target.value })}>
          <option value="">— Top level —</option>
          {rows.filter((r) => !blocked.has(r.id) && r.depth < 2).map((r) => <option key={r.id} value={r.id}>{'— '.repeat(r.depth)}{resolveLocalized(r.name, 'en')}</option>)}
        </Select></Field>
        <Field label="URL slug" htmlFor="c-slug" hint="Empty = generated from the English name"><Input id="c-slug" value={f.slug} onChange={(e) => setF({ ...f, slug: e.target.value })} pattern="[a-z0-9]+(-[a-z0-9]+)*" /></Field>
      </Grid>
      <ImageField label="Image" kind="category" value={f.imageUrl} onChange={(imageUrl) => setF({ ...f, imageUrl })} />
      <Grid cols={3}>
        <Field label="Icon key" htmlFor="c-icon" hint={f.iconKey && !ICON_KEYS.includes(f.iconKey) ? 'Not in the list: the sparkle icon is shown instead' : 'Pick from the list (type to filter)'}>
          <div className="flex items-center gap-2">
            <span className="grid size-10 shrink-0 place-items-center rounded-lg border border-border bg-muted" aria-hidden>{(() => { const Icon = iconFor(f.iconKey); return <Icon className="size-5 text-gold" />; })()}</span>
            <Input id="c-icon" list="category-icons" maxLength={40} value={f.iconKey} onChange={(e) => setF({ ...f, iconKey: e.target.value.trim().toLowerCase() })} placeholder="e.g. network" />
            <datalist id="category-icons">{ICON_KEYS.map((k) => <option key={k} value={k} />)}</datalist>
          </div>
        </Field>
        <Field label="Sort order" htmlFor="c-sort"><NumberInput id="c-sort" min={0} max={9999} value={f.sortOrder} onChange={(v) => setF({ ...f, sortOrder: v ?? 0 })} /></Field>
        <Field label="Home order" htmlFor="c-home"><NumberInput id="c-home" min={0} max={99} value={f.homeOrder} onChange={(v) => setF({ ...f, homeOrder: v ?? 0 })} /></Field>
      </Grid>
      <div className="flex flex-wrap gap-6"><Switch label="Visible in the store" checked={f.isActive} onChange={(isActive) => setF({ ...f, isActive })} /><Switch label="Show on the home page" checked={f.showOnHome} onChange={(showOnHome) => setF({ ...f, showOnHome })} /></div>
      <FormActions onCancel={onDone} busy={save.isPending} />
    </form>
  );
}

export function CategoriesAdmin() {
  const can = useCan();
  const { list, save, remove } = useCrud<Category>('/admin/categories', 'categories');
  const [editing, setEditing] = useState<Category | 'new' | null>(null);
  const rows = useMemo(() => (list.data ? flatten(list.data) : undefined), [list.data]);
  const columns: Column<Row>[] = [
    { key: 'name', header: 'Category', cell: (c) => <div style={{ paddingLeft: c.depth * 20 }} className="flex items-center gap-2">{c.depth > 0 && <span className="text-muted-foreground">└</span>}<div><p className="font-semibold">{resolveLocalized(c.name, 'en')}</p><p className="text-xs text-muted-foreground">/{c.slug}</p></div></div> },
    { key: 'p', header: 'Products', align: 'right', cell: (c) => c.productCount },
    { key: 'home', header: 'On home', cell: (c) => c.showOnHome ? <StatusPill value="ACTIVE" tone="gold" /> : <span className="text-muted-foreground">—</span> },
    { key: 's', header: 'Status', cell: (c) => <StatusPill value={c.isActive ? 'ACTIVE' : 'DRAFT'} /> },
    { key: 'a', header: '', align: 'right', cell: (c) => (
      <div className="flex justify-end gap-1">
        {can('categories:update') && <Button variant="ghost" size="icon-sm" aria-label={`Edit ${resolveLocalized(c.name, 'en')}`} onClick={() => setEditing(c)}><Pencil /></Button>}
        {can('categories:delete') && <DeleteButton label={resolveLocalized(c.name, 'en')} what="category" busy={remove.isPending} description={c.productCount || c.childCount ? 'This category still has products or sub-categories and cannot be deleted until they are moved.' : undefined} onConfirm={() => remove.mutateAsync(c.id)} />}
      </div>) },
  ];
  return (
    <>
      <PageHeader title="Categories" description="Up to three levels. Categories flagged “on home” appear in the home page grid, ordered by Home order." actions={can('categories:create') ? <Button onClick={() => setEditing('new')}><Plus />New category</Button> : undefined} />
      <Card padded={false}>
        {list.isError ? <div className="p-4"><ErrorNote error={list.error} retry={() => void list.refetch()} /></div> : <DataTable columns={columns} rows={rows} loading={list.isLoading} rowKey={(c) => c.id} empty={<EmptyState title="No categories yet" />} />}
      </Card>
      <Modal wide open={!!editing} onOpenChange={(v) => !v && setEditing(null)} title={editing === 'new' ? 'New category' : 'Edit category'}>
        {editing && <CategoryForm key={editing === 'new' ? 'new' : editing.id} cat={editing === 'new' ? null : editing} rows={rows ?? []} save={save} onDone={() => setEditing(null)} />}
      </Modal>
    </>
  );
}
