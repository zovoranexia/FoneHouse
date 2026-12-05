'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Download, X } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { resolveLocalized } from '@fonehaus/shared';
import { Card, DataTable, ErrorNote, PageHeader, Pagination, StatusPill, Tabs, type Column } from '@/components/admin/ui';
import { Button } from '@/components/ui/button';
import { Stars } from '@/components/ui/misc';
import { api, errorMessage } from '@/lib/api-client';
import { downloadFile, qs, when, type Paginated } from '@/lib/admin/utils';
import { DeleteButton } from './crud';
import type { Loc } from './fields';
import { useCan } from './shell';

interface Review { id: string; rating: number; title: string | null; body: string | null; locale: string; status: 'PENDING' | 'APPROVED' | 'REJECTED'; isVerifiedPurchase: boolean; createdAt: string; user: { email: string; firstName: string; lastName: string }; product: { slug: string; name: Loc } }

export function ReviewsAdmin() {
  const can = useCan();
  const qc = useQueryClient();
  const [status, setStatus] = useState<'PENDING' | 'APPROVED' | 'REJECTED' | ''>('PENDING');
  const [page, setPage] = useState(1);
  const q = useQuery({ queryKey: ['admin', 'reviews', status, page], queryFn: () => api<Paginated<Review>>(`/admin/reviews${qs({ status, page, limit: 20 })}`) });
  const refresh = () => { void qc.invalidateQueries({ queryKey: ['admin', 'reviews'] }); void qc.invalidateQueries({ queryKey: ['admin', 'dashboard'] }); };
  const moderate = useMutation({ mutationFn: (v: { id: string; status: Review['status'] }) => api(`/admin/reviews/${v.id}`, { method: 'PATCH', body: { status: v.status } }), onSuccess: () => { toast.success('Review updated'); refresh(); }, onError: (e) => toast.error(errorMessage(e)) });
  const del = useMutation({ mutationFn: (id: string) => api(`/admin/reviews/${id}`, { method: 'DELETE' }), onSuccess: () => { toast.success('Review deleted'); refresh(); }, onError: (e) => toast.error(errorMessage(e)) });
  const mod = can('reviews:moderate');

  const columns: Column<Review>[] = [
    { key: 'r', header: 'Review', className: 'max-w-lg', cell: (r) => (
      <div className="space-y-1">
        <div className="flex items-center gap-2"><Stars value={r.rating} />{r.isVerifiedPurchase && <span className="text-xs text-success">Verified purchase</span>}</div>
        {r.title && <p className="font-semibold">{r.title}</p>}
        {r.body && <p className="line-clamp-3 text-sm text-muted-foreground">{r.body}</p>}
      </div>) },
    { key: 'p', header: 'Product', cell: (r) => resolveLocalized(r.product.name, 'en') },
    { key: 'u', header: 'Customer', cell: (r) => <div><p>{r.user.firstName} {r.user.lastName}</p><p className="text-xs text-muted-foreground">{r.user.email}</p></div> },
    { key: 'd', header: 'Date', cell: (r) => <span className="text-xs text-muted-foreground">{when(r.createdAt, false)}</span> },
    { key: 's', header: 'Status', cell: (r) => <StatusPill value={r.status} /> },
    { key: 'a', header: '', align: 'right', cell: (r) => mod && (
      <div className="flex justify-end gap-1">
        {r.status !== 'APPROVED' && <Button size="icon-sm" variant="ghost" aria-label="Approve review" onClick={() => moderate.mutate({ id: r.id, status: 'APPROVED' })}><Check className="text-success" /></Button>}
        {r.status !== 'REJECTED' && <Button size="icon-sm" variant="ghost" aria-label="Reject review" onClick={() => moderate.mutate({ id: r.id, status: 'REJECTED' })}><X className="text-promo" /></Button>}
        <DeleteButton label="this review" what="review" busy={del.isPending} onConfirm={() => del.mutateAsync(r.id)} />
      </div>) },
  ];
  return (
    <>
      <PageHeader title="Reviews" description="Only approved reviews are shown in the store and count towards the rating." />
      <Card padded={false}>
        <div className="px-4 pt-2"><Tabs value={status} onChange={(v) => { setStatus(v); setPage(1); }} items={[{ value: 'PENDING', label: 'Pending' }, { value: 'APPROVED', label: 'Approved' }, { value: 'REJECTED', label: 'Rejected' }, { value: '', label: 'All' }]} /></div>
        {q.isError ? <div className="p-4"><ErrorNote error={q.error} retry={() => void q.refetch()} /></div> : <DataTable columns={columns} rows={q.data?.items} loading={q.isLoading} rowKey={(r) => r.id} />}
        {q.data && <Pagination page={q.data.meta.page} pages={q.data.meta.totalPages} total={q.data.meta.total} onChange={setPage} />}
      </Card>
    </>
  );
}

interface Subscriber { id: string; email: string; locale: string; isActive: boolean; source: string | null; createdAt: string; unsubscribedAt: string | null }

export function NewsletterAdmin() {
  const can = useCan();
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(false);
  const q = useQuery({ queryKey: ['admin', 'newsletter', page], queryFn: () => api<Paginated<Subscriber>>(`/admin/newsletter${qs({ page, limit: 50 })}`) });
  const columns: Column<Subscriber>[] = [
    { key: 'e', header: 'Email', cell: (s) => <span className="font-medium">{s.email}</span> },
    { key: 'l', header: 'Language', cell: (s) => s.locale.toUpperCase() },
    { key: 'src', header: 'Source', cell: (s) => s.source ?? '—' },
    { key: 'd', header: 'Subscribed', cell: (s) => <span className="text-muted-foreground">{when(s.createdAt)}</span> },
    { key: 's', header: 'Status', cell: (s) => <StatusPill value={s.isActive ? 'ACTIVE' : 'DRAFT'} tone={s.isActive ? 'success' : 'muted'} /> },
  ];
  return (
    <>
      <PageHeader title="Newsletter" description="People who subscribed from the storefront footer." actions={can('newsletter:export') ? <Button variant="outline" loading={busy} onClick={async () => { setBusy(true); try { await downloadFile('/admin/exports/newsletter.csv', 'newsletter.csv'); } catch (e) { toast.error(errorMessage(e)); } finally { setBusy(false); } }}><Download />Export CSV</Button> : undefined} />
      <Card padded={false}>
        {q.isError ? <div className="p-4"><ErrorNote error={q.error} retry={() => void q.refetch()} /></div> : <DataTable columns={columns} rows={q.data?.items} loading={q.isLoading} rowKey={(s) => s.id} />}
        {q.data && <Pagination page={q.data.meta.page} pages={q.data.meta.totalPages} total={q.data.meta.total} onChange={setPage} />}
      </Card>
    </>
  );
}
