'use client';

import { Pencil, Plus } from 'lucide-react';
import { useState } from 'react';
import { resolveLocalized } from '@fonehaus/shared';
import { Card, DataTable, EmptyState, ErrorNote, Modal, PageHeader, StatusPill, Switch, type Column } from '@/components/admin/ui';
import { Button } from '@/components/ui/button';
import { Field, Input, Select } from '@/components/ui/form';
import { isoToLocalInput, localInputToIso, when } from '@/lib/admin/utils';
import { DeleteButton, useCrud } from './crud';
import { FormActions, Grid, LocalizedInput, NumberInput, cleanLoc, type Loc } from './fields';
import { useCan } from './shell';

interface Announcement { id: string; message: Loc; linkUrl: string | null; linkLabel: Loc | null; style: 'INFO' | 'PROMO' | 'WARNING'; isActive: boolean; sortOrder: number; startsAt: string | null; endsAt: string | null }

function AnnouncementForm({ a, save, onDone }: { a: Announcement | null; save: ReturnType<typeof useCrud<Announcement>>['save']; onDone: () => void }) {
  const [f, setF] = useState({ message: a?.message ?? { en: '' }, linkUrl: a?.linkUrl ?? '', linkLabel: a?.linkLabel ?? { en: '' }, style: a?.style ?? 'INFO', isActive: a?.isActive ?? true, sortOrder: a?.sortOrder ?? 0, startsAt: isoToLocalInput(a?.startsAt), endsAt: isoToLocalInput(a?.endsAt) });
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate({ id: a?.id, body: { message: cleanLoc(f.message), linkUrl: f.linkUrl.trim() || null, linkLabel: cleanLoc(f.linkLabel), style: f.style, isActive: f.isActive, sortOrder: f.sortOrder, startsAt: localInputToIso(f.startsAt), endsAt: localInputToIso(f.endsAt) } }, { onSuccess: onDone }); }}>
      <LocalizedInput label="Message" required maxLength={220} value={f.message} onChange={(message) => setF({ ...f, message })} />
      <Grid>
        <Field label="Link" htmlFor="a-link" hint="A site path like /deals or an https:// address"><Input id="a-link" value={f.linkUrl} onChange={(e) => setF({ ...f, linkUrl: e.target.value })} placeholder="/deals" /></Field>
        <LocalizedInput label="Link label" maxLength={40} value={f.linkLabel} onChange={(linkLabel) => setF({ ...f, linkLabel })} />
      </Grid>
      <Grid cols={3}>
        <Field label="Style" htmlFor="a-style"><Select id="a-style" value={f.style} onChange={(e) => setF({ ...f, style: e.target.value as Announcement['style'] })}><option value="INFO">Info (gold)</option><option value="PROMO">Promo (crimson)</option><option value="WARNING">Warning</option></Select></Field>
        <Field label="Starts (Dili time)" htmlFor="a-start"><Input id="a-start" type="datetime-local" value={f.startsAt} onChange={(e) => setF({ ...f, startsAt: e.target.value })} /></Field>
        <Field label="Ends (Dili time)" htmlFor="a-end"><Input id="a-end" type="datetime-local" value={f.endsAt} onChange={(e) => setF({ ...f, endsAt: e.target.value })} /></Field>
      </Grid>
      <Grid><Field label="Sort order" htmlFor="a-sort"><NumberInput id="a-sort" min={0} max={999} value={f.sortOrder} onChange={(v) => setF({ ...f, sortOrder: v ?? 0 })} /></Field><div className="flex items-end pb-2"><Switch label="Active" checked={f.isActive} onChange={(isActive) => setF({ ...f, isActive })} /></div></Grid>
      <FormActions onCancel={onDone} busy={save.isPending} />
    </form>
  );
}

export function AnnouncementsAdmin() {
  const can = useCan();
  const { list, save, remove } = useCrud<Announcement>('/admin/announcements', 'announcements');
  const [editing, setEditing] = useState<Announcement | 'new' | null>(null);
  const columns: Column<Announcement>[] = [
    { key: 'm', header: 'Message', cell: (a) => <p className="max-w-md font-medium">{resolveLocalized(a.message, 'en')}</p> },
    { key: 'st', header: 'Style', cell: (a) => <StatusPill value={a.style} tone={a.style === 'PROMO' ? 'promo' : a.style === 'WARNING' ? 'warning' : 'gold'} /> },
    { key: 'w', header: 'Schedule', cell: (a) => <span className="text-xs text-muted-foreground">{a.startsAt || a.endsAt ? `${when(a.startsAt, false)} → ${when(a.endsAt, false)}` : 'Always'}</span> },
    { key: 's', header: 'Status', cell: (a) => <StatusPill value={a.isActive ? 'ACTIVE' : 'DRAFT'} /> },
    { key: 'a', header: '', align: 'right', cell: (a) => (
      <div className="flex justify-end gap-1">
        {can('announcements:update') && <Button variant="ghost" size="icon-sm" aria-label="Edit announcement" onClick={() => setEditing(a)}><Pencil /></Button>}
        {can('announcements:delete') && <DeleteButton label={resolveLocalized(a.message, 'en')} what="announcement" busy={remove.isPending} onConfirm={() => remove.mutateAsync(a.id)} />}
      </div>) },
  ];
  return (
    <>
      <PageHeader title="Announcements" description="The thin bar above the header. Several active announcements rotate." actions={can('announcements:create') ? <Button onClick={() => setEditing('new')}><Plus />New announcement</Button> : undefined} />
      <Card padded={false}>
        {list.isError ? <div className="p-4"><ErrorNote error={list.error} retry={() => void list.refetch()} /></div> : <DataTable columns={columns} rows={list.data} loading={list.isLoading} rowKey={(a) => a.id} empty={<EmptyState title="No announcements" />} />}
      </Card>
      <Modal wide open={!!editing} onOpenChange={(v) => !v && setEditing(null)} title={editing === 'new' ? 'New announcement' : 'Edit announcement'}>
        {editing && <AnnouncementForm key={editing === 'new' ? 'new' : editing.id} a={editing === 'new' ? null : editing} save={save} onDone={() => setEditing(null)} />}
      </Modal>
    </>
  );
}
