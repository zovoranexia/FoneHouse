'use client';

import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { resolveLocalized } from '@fonehaus/shared';
import { Badge } from '@/components/ui/misc';
import { Card, DataTable, ErrorNote, PageHeader, Pagination, SearchInput, StatusPill, type Column } from '@/components/admin/ui';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/form';
import { api, errorMessage } from '@/lib/api-client';
import { money, qs, type Paginated } from '@/lib/admin/utils';
import { DeleteButton } from './crud';
import type { Loc } from './fields';
import { useCan } from './shell';

export interface ProductRow { id: string; slug: string; name: Loc; status: string; category: { id: string; name: Loc }; brand: { id: string; name: string } | null; imageUrl: string | null; minPrice: number | null; maxPrice: number | null; variantCount: number; stock: number; reserved: number; lowStock: boolean; isFeatured: boolean; isHot: boolean; isNewArrival: boolean; isSpotlight: boolean }

export function ProductsList() {
  const can = useCan();
  const router = useRouter();
  const qc = useQueryClient();
  const [f, setF] = useState({ search: '', status: '', categoryId: '', brandId: '', page: 1 });
  const cats = useQuery({ queryKey: ['admin', 'categories'], queryFn: () => api<Array<{ id: string; name: Loc }>>('/admin/categories'), enabled: can('categories:read') });
  const brands = useQuery({ queryKey: ['admin', 'brands'], queryFn: () => api<Array<{ id: string; name: string }>>('/admin/brands'), enabled: can('brands:read') });
  const q = useQuery({ queryKey: ['admin', 'products', f], queryFn: () => api<Paginated<ProductRow>>(`/admin/products${qs({ ...f, limit: 20 })}`), placeholderData: keepPreviousData });
  const del = useMutation({ mutationFn: (id: string) => api(`/admin/products/${id}`, { method: 'DELETE' }), onSuccess: () => { toast.success('Product archived'); void qc.invalidateQueries({ queryKey: ['admin', 'products'] }); }, onError: (e) => toast.error(errorMessage(e)) });
  const set = (p: Partial<typeof f>) => setF({ ...f, page: 1, ...p });

  const columns: Column<ProductRow>[] = [
    { key: 'img', header: '', className: 'w-16', cell: (p) => p.imageUrl ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={p.imageUrl} alt="" className="size-12 rounded-lg border border-border bg-muted object-cover" /> : <div className="size-12 rounded-lg bg-muted" /> },
    { key: 'n', header: 'Product', cell: (p) => (
      <div className="min-w-0">
        <Link href={`/admin/products/${p.id}`} className="font-semibold hover:underline">{resolveLocalized(p.name, 'en')}</Link>
        <div className="mt-0.5 flex flex-wrap gap-1">{p.isFeatured && <Badge tone="gold">Featured</Badge>}{p.isHot && <Badge tone="promo">Hot</Badge>}{p.isNewArrival && <Badge tone="success">New</Badge>}{p.isSpotlight && <Badge tone="solid">Spotlight</Badge>}</div>
      </div>) },
    { key: 'c', header: 'Category', cell: (p) => <span className="text-muted-foreground">{resolveLocalized(p.category.name, 'en')}{p.brand ? ` · ${p.brand.name}` : ''}</span> },
    { key: 's', header: 'Status', cell: (p) => <StatusPill value={p.status} /> },
    { key: 'pr', header: 'Price', align: 'right', cell: (p) => (p.minPrice === p.maxPrice ? money(p.minPrice) : `${money(p.minPrice)} – ${money(p.maxPrice)}`) },
    { key: 'st', header: 'Stock', align: 'right', cell: (p) => <span className={p.lowStock ? 'font-semibold text-promo' : undefined}>{p.stock - p.reserved}{p.lowStock && ' ⚠'}</span> },
    { key: 'a', header: '', align: 'right', cell: (p) => (
      <div className="flex justify-end gap-1">
        {(can('products:update') || can('translations:update')) && <Button asChild variant="ghost" size="icon-sm"><Link href={`/admin/products/${p.id}`} aria-label={`Edit ${resolveLocalized(p.name, 'en')}`}><Pencil /></Link></Button>}
        {can('products:delete') && <DeleteButton label={resolveLocalized(p.name, 'en')} what="product" busy={del.isPending} description="The product is archived and disappears from the store. Existing orders keep their copy of it." onConfirm={() => del.mutateAsync(p.id)} />}
      </div>) },
  ];

  return (
    <>
      <PageHeader title="Products" description="Everything in the catalog, drafts included." actions={can('products:create') ? <Button onClick={() => router.push('/admin/products/new')}><Plus />New product</Button> : undefined} />
      <Card padded={false}>
        <div className="flex flex-wrap items-center gap-3 border-b border-border p-4">
          <SearchInput className="w-full sm:w-72" value={f.search} onChange={(search) => set({ search })} placeholder="Name, brand, SKU or tag" />
          <Select aria-label="Status" className="w-40" value={f.status} onChange={(e) => set({ status: e.target.value })}><option value="">All statuses</option><option value="ACTIVE">Active</option><option value="DRAFT">Draft</option><option value="ARCHIVED">Archived</option></Select>
          <Select aria-label="Category" className="w-52" value={f.categoryId} onChange={(e) => set({ categoryId: e.target.value })}><option value="">All categories</option>{cats.data?.map((c) => <option key={c.id} value={c.id}>{resolveLocalized(c.name, 'en')}</option>)}</Select>
          <Select aria-label="Brand" className="w-44" value={f.brandId} onChange={(e) => set({ brandId: e.target.value })}><option value="">All brands</option>{brands.data?.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Select>
        </div>
        {q.isError ? <div className="p-4"><ErrorNote error={q.error} retry={() => void q.refetch()} /></div> : <DataTable columns={columns} rows={q.data?.items} loading={q.isLoading} rowKey={(p) => p.id} />}
        {q.data && <Pagination page={q.data.meta.page} pages={q.data.meta.totalPages} total={q.data.meta.total} onChange={(page) => setF({ ...f, page })} />}
      </Card>
    </>
  );
}
