'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ChevronDown } from 'lucide-react';
import { useState } from 'react';
import { Card, DataTable, ErrorNote, PageHeader, Pagination, SearchInput, type Column } from '@/components/admin/ui';
import { Input } from '@/components/ui/form';
import { api } from '@/lib/api-client';
import { qs, when, type Paginated } from '@/lib/admin/utils';

interface Entry { id: string; actorEmail: string | null; actorRole: string | null; action: string; entityType: string; entityId: string | null; summary: string | null; before: unknown; after: unknown; ipAddress: string | null; createdAt: string }

function Detail({ e }: { e: Entry }) {
  const hasDiff = e.before != null || e.after != null;
  return (
    <details className="group">
      <summary className="flex cursor-pointer list-none items-center gap-1 text-sm"><span>{e.summary ?? '—'}</span>{hasDiff && <ChevronDown className="size-3.5 shrink-0 text-muted-foreground transition group-open:rotate-180" aria-label="Show changes" />}</summary>
      {hasDiff && (
        <div className="mt-2 grid gap-2 text-xs md:grid-cols-2">
          {e.before != null && <pre className="max-h-56 overflow-auto rounded-lg bg-muted p-2.5"><b>Before</b>{'\n'}{JSON.stringify(e.before, null, 2)}</pre>}
          {e.after != null && <pre className="max-h-56 overflow-auto rounded-lg bg-muted p-2.5"><b>After</b>{'\n'}{JSON.stringify(e.after, null, 2)}</pre>}
        </div>
      )}
      {e.ipAddress && <p className="mt-1 text-xs text-muted-foreground">IP {e.ipAddress}</p>}
    </details>
  );
}

export function AuditLogsAdmin() {
  const [f, setF] = useState({ action: '', entityType: '', from: '', to: '', page: 1 });
  const q = useQuery({ queryKey: ['admin', 'audit', f], queryFn: () => api<Paginated<Entry>>(`/admin/audit-logs${qs({ ...f, limit: 30 })}`), placeholderData: keepPreviousData });
  const set = (p: Partial<typeof f>) => setF({ ...f, page: 1, ...p });
  const columns: Column<Entry>[] = [
    { key: 'w', header: 'When', cell: (e) => <span className="whitespace-nowrap text-xs text-muted-foreground">{when(e.createdAt)}</span> },
    { key: 'a', header: 'Who', cell: (e) => <div><p className="text-sm">{e.actorEmail ?? 'System'}</p>{e.actorRole && <p className="text-xs text-muted-foreground">{e.actorRole}</p>}</div> },
    { key: 'x', header: 'Action', cell: (e) => <span className="font-mono text-xs">{e.action}</span> },
    { key: 'e', header: 'Entity', cell: (e) => <span className="text-xs text-muted-foreground">{e.entityType}</span> },
    { key: 's', header: 'Details', className: 'max-w-md', cell: (e) => <Detail e={e} /> },
  ];
  return (
    <>
      <PageHeader title="Audit log" description="Who changed what: sign-ins, price and stock changes, payment decisions, role edits, exports. Entries cannot be edited." />
      <Card padded={false}>
        <div className="flex flex-wrap items-end gap-3 border-b border-border p-4">
          <SearchInput className="w-56" value={f.action} onChange={(action) => set({ action })} placeholder="Exact action, e.g. order.cancel" />
          <SearchInput className="w-48" value={f.entityType} onChange={(entityType) => set({ entityType })} placeholder="Entity type" />
          <label className="text-xs text-muted-foreground">From<Input type="date" className="mt-1 w-40" value={f.from} onChange={(e) => set({ from: e.target.value })} /></label>
          <label className="text-xs text-muted-foreground">To (exclusive)<Input type="date" className="mt-1 w-40" value={f.to} onChange={(e) => set({ to: e.target.value })} /></label>
        </div>
        {q.isError ? <div className="p-4"><ErrorNote error={q.error} retry={() => void q.refetch()} /></div> : <DataTable columns={columns} rows={q.data?.items} loading={q.isLoading} rowKey={(e) => e.id} />}
        {q.data && <Pagination page={q.data.meta.page} pages={q.data.meta.totalPages} total={q.data.meta.total} onChange={(page) => setF({ ...f, page })} />}
      </Card>
    </>
  );
}
