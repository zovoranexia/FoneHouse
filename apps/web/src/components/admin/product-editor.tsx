'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowLeft, ArrowUp, ImagePlus, Loader2, Plus, Star, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { toast } from 'sonner';
import { Card, ErrorNote, PageHeader, StatusPill, Switch } from '@/components/admin/ui';
import { Button } from '@/components/ui/button';
import { Field, Input, Select } from '@/components/ui/form';
import { Skeleton } from '@/components/ui/misc';
import { api, errorMessage } from '@/lib/api-client';
import { resolveLocalized } from '@fonehaus/shared';
import { FormActions, Grid, LocalizedInput, NumberInput, cleanLoc, type Loc } from './fields';
import { useCan } from './shell';

interface ApiVariant { id: string; sku: string; name: Loc | null; attributes: Record<string, string> | null; price: string; compareAtPrice: string | null; costPrice?: string | null; stock: number; reservedStock: number; lowStockThreshold: number; weightGrams: number | null; barcode: string | null; isDefault: boolean; isActive: boolean }
interface ApiImage { id: string; variantId: string | null; url: string; alt: Loc | null; isPrimary: boolean }
interface ApiProduct { id: string; slug: string; name: Loc; shortDescription: Loc | null; description: Loc | null; categoryId: string; brandId: string | null; status: 'DRAFT' | 'ACTIVE' | 'ARCHIVED'; isFeatured: boolean; isSpotlight: boolean; isNewArrival: boolean; isHot: boolean; specs: Array<{ label: Loc; value: Loc }> | null; tags: string[]; seo: { title?: Loc; description?: Loc } | null; variants: ApiVariant[]; images: ApiImage[] }

interface VariantState { key: string; id?: string; sku: string; name: Loc; attrs: Array<{ k: string; v: string }>; price: number | null; compareAtPrice: number | null; costPrice: number | null; hasCost: boolean; stock: number; origStock: number; reserved: number; lowStockThreshold: number; weightGrams: number | null; barcode: string; isDefault: boolean; isActive: boolean }
interface ImageState { key: string; id?: string; url: string; alt: Loc; variantSku: string }

let seq = 0;
const nextKey = () => `k${++seq}`;

const blankVariant = (first: boolean): VariantState => ({ key: nextKey(), sku: '', name: { en: '' }, attrs: [], price: null, compareAtPrice: null, costPrice: null, hasCost: true, stock: 0, origStock: 0, reserved: 0, lowStockThreshold: 5, weightGrams: null, barcode: '', isDefault: first, isActive: true });

function fromApi(p: ApiProduct | null) {
  const skuById = new Map(p?.variants.map((v) => [v.id, v.sku]));
  return {
    name: p?.name ?? { en: '' }, shortDescription: p?.shortDescription ?? { en: '' }, description: p?.description ?? { en: '' }, slug: p?.slug ?? '',
    categoryId: p?.categoryId ?? '', brandId: p?.brandId ?? '', status: p?.status ?? 'DRAFT',
    isFeatured: p?.isFeatured ?? false, isSpotlight: p?.isSpotlight ?? false, isNewArrival: p?.isNewArrival ?? false, isHot: p?.isHot ?? false,
    specs: (p?.specs ?? []).map((s) => ({ key: nextKey(), label: s.label, value: s.value })),
    tags: (p?.tags ?? []).join(', '),
    seoTitle: p?.seo?.title ?? { en: '' }, seoDescription: p?.seo?.description ?? { en: '' },
    variants: p ? p.variants.map<VariantState>((v) => ({ key: nextKey(), id: v.id, sku: v.sku, name: v.name ?? { en: '' }, attrs: Object.entries(v.attributes ?? {}).map(([k, val]) => ({ k, v: val })), price: Number(v.price), compareAtPrice: v.compareAtPrice === null ? null : Number(v.compareAtPrice), costPrice: v.costPrice == null ? null : Number(v.costPrice), hasCost: v.costPrice !== undefined, stock: v.stock, origStock: v.stock, reserved: v.reservedStock, lowStockThreshold: v.lowStockThreshold, weightGrams: v.weightGrams, barcode: v.barcode ?? '', isDefault: v.isDefault, isActive: v.isActive })) : [blankVariant(true)],
    images: (p?.images ?? []).map<ImageState>((i) => ({ key: nextKey(), id: i.id, url: i.url, alt: i.alt ?? { en: '' }, variantSku: i.variantId ? (skuById.get(i.variantId) ?? '') : '' })),
    primaryKey: '',
  };
}
type FormState = ReturnType<typeof fromApi>;

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return <Card title={title}>{hint && <p className="-mt-1 mb-4 text-sm text-muted-foreground">{hint}</p>}<div className="space-y-4">{children}</div></Card>;
}

function ImagesEditor({ images, primary, skus, onChange, setPrimary }: { images: ImageState[]; primary: number; skus: string[]; onChange: (v: ImageState[]) => void; setPrimary: (i: number) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  async function upload(files: FileList | null) {
    if (!files?.length) return;
    setBusy(true);
    const added: ImageState[] = [];
    for (const file of Array.from(files)) {
      try {
        const form = new FormData();
        form.append('kind', 'product');
        form.append('file', file);
        const r = await api<{ url: string }>('/admin/uploads/image', { method: 'POST', form });
        added.push({ key: nextKey(), url: r.url, alt: { en: '' }, variantSku: '' });
      } catch (e) {
        toast.error(`${file.name}: ${errorMessage(e, 'upload failed')}`);
      }
    }
    onChange([...images, ...added]);
    setBusy(false);
    if (input.current) input.current.value = '';
  }
  const move = (i: number, d: -1 | 1) => { const a = [...images]; const [x] = a.splice(i, 1); a.splice(i + d, 0, x!); onChange(a); if (primary === i) setPrimary(i + d); else if (primary === i + d) setPrimary(i); };
  return (
    <div className="space-y-3">
      <ul className="grid gap-3 sm:grid-cols-2">
        {images.map((im, i) => (
          <li key={im.key} className="flex gap-3 rounded-lg border border-border p-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={im.url} alt="" className="size-20 shrink-0 rounded-md border border-border bg-muted object-cover" />
            <div className="min-w-0 flex-1 space-y-2">
              <Input aria-label="Image description" placeholder="Describe the image (alt text, English)" value={im.alt.en ?? ''} maxLength={200} onChange={(e) => onChange(images.map((x, j) => (j === i ? { ...x, alt: { ...x.alt, en: e.target.value } } : x)))} />
              <div className="flex flex-wrap items-center gap-2">
                <Select aria-label="Shown for variant" className="h-8 w-40 text-xs" value={im.variantSku} onChange={(e) => onChange(images.map((x, j) => (j === i ? { ...x, variantSku: e.target.value } : x)))}><option value="">All variants</option>{skus.filter(Boolean).map((s) => <option key={s} value={s}>{s}</option>)}</Select>
                <Button type="button" size="icon-sm" variant={primary === i ? 'primary' : 'ghost'} aria-label={primary === i ? 'Main image' : 'Make main image'} aria-pressed={primary === i} onClick={() => setPrimary(i)}><Star /></Button>
                <Button type="button" size="icon-sm" variant="ghost" aria-label="Move earlier" disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp /></Button>
                <Button type="button" size="icon-sm" variant="ghost" aria-label="Move later" disabled={i === images.length - 1} onClick={() => move(i, 1)}><ArrowDown /></Button>
                <Button type="button" size="icon-sm" variant="ghost" aria-label="Remove image" onClick={() => { onChange(images.filter((_, j) => j !== i)); if (primary === i) setPrimary(0); else if (primary > i) setPrimary(primary - 1); }}><Trash2 className="text-promo" /></Button>
              </div>
            </div>
          </li>
        ))}
      </ul>
      <Button type="button" variant="outline" onClick={() => input.current?.click()} disabled={busy}>{busy ? <Loader2 className="animate-spin" /> : <ImagePlus />}Upload images</Button>
      <input ref={input} type="file" multiple accept="image/jpeg,image/png,image/webp,image/gif" className="sr-only" tabIndex={-1} onChange={(e) => void upload(e.target.files)} />
      <p className="text-xs text-muted-foreground">The star marks the main image shown in listings. Up to 30 images, 8 MB each.</p>
    </div>
  );
}

function VariantCard({ v, index, canStock, canCost, onChange, onRemove, only }: { v: VariantState; index: number; canStock: boolean; canCost: boolean; onChange: (p: Partial<VariantState>) => void; onRemove: () => void; only: boolean }) {
  const setAttr = (i: number, p: Partial<{ k: string; v: string }>) => onChange({ attrs: v.attrs.map((a, j) => (j === i ? { ...a, ...p } : a)) });
  return (
    <div className="space-y-4 rounded-xl border border-border p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-bold">Variant {index + 1}{v.id ? '' : ' (new)'}</p>
        <div className="flex items-center gap-4"><Switch label="Default" checked={v.isDefault} onChange={(isDefault) => onChange({ isDefault })} /><Switch label="Active" checked={v.isActive} onChange={(isActive) => onChange({ isActive })} />{!only && <Button type="button" size="sm" variant="ghost" onClick={onRemove}><Trash2 className="text-promo" />Remove</Button>}</div>
      </div>
      <Grid cols={3}>
        <Field label="SKU" htmlFor={`${v.key}-sku`} hint="3–40 chars: A–Z, 0–9, . _ -"><Input id={`${v.key}-sku`} required className="font-mono uppercase" value={v.sku} maxLength={40} onChange={(e) => onChange({ sku: e.target.value.toUpperCase() })} /></Field>
        <Field label="Price (USD)" htmlFor={`${v.key}-price`}><NumberInput id={`${v.key}-price`} required min={0} step="0.01" value={v.price} onChange={(price) => onChange({ price })} /></Field>
        <Field label="Compare-at price" htmlFor={`${v.key}-cmp`} hint="Original price, shown struck through"><NumberInput id={`${v.key}-cmp`} min={0} step="0.01" value={v.compareAtPrice} onChange={(compareAtPrice) => onChange({ compareAtPrice })} /></Field>
      </Grid>
      <LocalizedInput label="Variant name" maxLength={120} value={v.name} onChange={(name) => onChange({ name })} hint="Optional, e.g. “44mm Black”" />
      <div>
        <p className="mb-1.5 text-sm font-medium">Attributes</p>
        <div className="space-y-2">
          {v.attrs.map((a, i) => (
            <div key={i} className="flex gap-2">
              <Input aria-label="Attribute name" list="attr-keys" placeholder="color" className="w-36" maxLength={30} value={a.k} onChange={(e) => setAttr(i, { k: e.target.value })} />
              <Input aria-label="Attribute value" placeholder="Black" maxLength={60} value={a.v} onChange={(e) => setAttr(i, { v: e.target.value })} />
              {a.k === 'colorHex' && <input aria-label="Pick colour" type="color" className="h-10 w-12 cursor-pointer rounded-lg border border-input bg-card" value={/^#[0-9a-f]{6}$/i.test(a.v) ? a.v : '#000000'} onChange={(e) => setAttr(i, { v: e.target.value })} />}
              <Button type="button" variant="ghost" size="icon-sm" aria-label="Remove attribute" className="self-center" onClick={() => onChange({ attrs: v.attrs.filter((_, j) => j !== i) })}><Trash2 /></Button>
            </div>
          ))}
          <datalist id="attr-keys">{['color', 'colorHex', 'storage', 'memory', 'size', 'edition'].map((k) => <option key={k} value={k} />)}</datalist>
          {v.attrs.length < 12 && <Button type="button" size="sm" variant="outline" onClick={() => onChange({ attrs: [...v.attrs, { k: '', v: '' }] })}><Plus />Add attribute</Button>}
        </div>
      </div>
      <Grid cols={3}>
        <Field label={canStock ? 'Stock on hand' : 'Stock on hand (read-only)'} htmlFor={`${v.key}-stock`} hint={v.reserved ? `${v.reserved} reserved by unpaid orders` : 'Use Inventory to log receipts'}><NumberInput id={`${v.key}-stock`} min={v.reserved} step="1" disabled={!canStock} value={v.stock} onChange={(stock) => onChange({ stock: stock ?? 0 })} /></Field>
        <Field label="Low-stock alert at" htmlFor={`${v.key}-low`}><NumberInput id={`${v.key}-low`} min={0} step="1" value={v.lowStockThreshold} onChange={(n) => onChange({ lowStockThreshold: n ?? 0 })} /></Field>
        {canCost && v.hasCost ? <Field label="Cost price (USD)" htmlFor={`${v.key}-cost`} hint="Never shown to customers"><NumberInput id={`${v.key}-cost`} min={0} step="0.01" value={v.costPrice} onChange={(costPrice) => onChange({ costPrice })} /></Field> : <span />}
        <Field label="Barcode" htmlFor={`${v.key}-bc`}><Input id={`${v.key}-bc`} maxLength={64} value={v.barcode} onChange={(e) => onChange({ barcode: e.target.value })} /></Field>
        <Field label="Weight (grams)" htmlFor={`${v.key}-w`}><NumberInput id={`${v.key}-w`} min={0} step="1" value={v.weightGrams} onChange={(weightGrams) => onChange({ weightGrams })} /></Field>
      </Grid>
    </div>
  );
}

function Editor({ product }: { product: ApiProduct | null }) {
  const router = useRouter();
  const qc = useQueryClient();
  const can = useCan();
  const full = product ? can('products:update') : can('products:create');
  const translationsOnly = !!product && !full && can('translations:update');
  const [f, setF] = useState<FormState>(() => {
    const s = fromApi(product);
    return { ...s, primaryKey: s.images[0]?.key ?? '' };
  });
  const [primary, setPrimary] = useState(() => Math.max(0, product?.images.findIndex((i) => i.isPrimary) ?? 0));
  const cats = useQuery({ queryKey: ['admin', 'categories'], queryFn: () => api<Array<{ id: string; name: Loc; parentId: string | null }>>('/admin/categories'), enabled: can('categories:read') });
  const brands = useQuery({ queryKey: ['admin', 'brands'], queryFn: () => api<Array<{ id: string; name: string }>>('/admin/brands'), enabled: can('brands:read') });
  const patchV = (i: number, p: Partial<VariantState>) => setF((s) => ({ ...s, variants: s.variants.map((v, j) => (j === i ? { ...v, ...p } : p.isDefault ? { ...v, isDefault: false } : v)) }));

  const save = useMutation({
    mutationFn: () => {
      const specs = f.specs.map((s) => ({ label: cleanLoc(s.label), value: cleanLoc(s.value) }));
      const seo = { title: cleanLoc(f.seoTitle), description: cleanLoc(f.seoDescription) };
      if (translationsOnly && product) return api<ApiProduct>(`/admin/products/${product.id}/translations`, { method: 'PATCH', body: { name: cleanLoc(f.name), shortDescription: cleanLoc(f.shortDescription), description: cleanLoc(f.description), specs, seo } });
      const body = {
        name: cleanLoc(f.name), shortDescription: cleanLoc(f.shortDescription), description: cleanLoc(f.description), ...(f.slug ? { slug: f.slug.trim() } : {}),
        categoryId: f.categoryId, brandId: f.brandId || null, status: f.status, isFeatured: f.isFeatured, isSpotlight: f.isSpotlight, isNewArrival: f.isNewArrival, isHot: f.isHot,
        specs, tags: f.tags.split(',').map((t) => t.trim()).filter(Boolean), seo,
        variants: f.variants.map((v, i) => ({
          ...(v.id ? { id: v.id } : {}), sku: v.sku.trim(), name: cleanLoc(v.name), attributes: Object.fromEntries(v.attrs.filter((a) => a.k.trim() && a.v.trim()).map((a) => [a.k.trim(), a.v.trim()])),
          price: v.price, compareAtPrice: v.compareAtPrice, ...(v.hasCost && can('products:update') ? { costPrice: v.costPrice } : {}), ...(can('inventory:adjust') && (!v.id || v.stock !== v.origStock) ? { stock: v.stock } : {}), // untouched stock is not sent: sales since the form opened must not be overwritten
          lowStockThreshold: v.lowStockThreshold, weightGrams: v.weightGrams, barcode: v.barcode.trim() || null, isDefault: v.isDefault, isActive: v.isActive, sortOrder: i,
        })),
        images: f.images.map((im, i) => ({ ...(im.id ? { id: im.id } : {}), url: im.url, alt: cleanLoc(im.alt), sortOrder: i, isPrimary: i === primary, ...(im.variantSku ? { variantSku: im.variantSku } : {}) })),
      };
      return product ? api<ApiProduct>(`/admin/products/${product.id}`, { method: 'PATCH', body }) : api<ApiProduct>('/admin/products', { method: 'POST', body });
    },
    onSuccess: (saved) => {
      toast.success('Product saved');
      void qc.invalidateQueries({ queryKey: ['admin', 'products'] });
      qc.setQueryData(['admin', 'product', saved.id], saved);
      if (!product) router.replace(`/admin/products/${saved.id}`);
      else { const s = fromApi(saved); setF({ ...s, primaryKey: '' }); setPrimary(Math.max(0, saved.images.findIndex((i) => i.isPrimary))); }
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const skus = f.variants.map((v) => v.sku.trim());
  const flat = (cats.data ?? []).map((c) => ({ id: c.id, label: resolveLocalized(c.name, 'en') }));

  return (
    <form onSubmit={(e) => { e.preventDefault(); if (!translationsOnly && !f.categoryId) return void toast.error('Choose a category'); save.mutate(); }} className="space-y-6">
      <Link href="/admin/products" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" />Products</Link>
      <PageHeader title={product ? resolveLocalized(product.name, 'en') : 'New product'} description={translationsOnly ? 'You can edit the text and translations of this product.' : product ? `Slug: /product/${product.slug}` : 'Add the details in English first, then translate.'} actions={product && <StatusPill value={product.status} />} />

      <Section title="Basics" hint="English is the fallback — other languages show it when left empty.">
        <LocalizedInput label="Name" required maxLength={160} value={f.name} onChange={(name) => setF({ ...f, name })} />
        <LocalizedInput label="Short description" multiline maxLength={300} value={f.shortDescription} onChange={(shortDescription) => setF({ ...f, shortDescription })} />
        <LocalizedInput label="Description" multiline maxLength={8000} value={f.description} onChange={(description) => setF({ ...f, description })} />
      </Section>

      {!translationsOnly && (
        <Section title="Organisation">
          <Grid cols={3}>
            <Field label="Category" htmlFor="p-cat"><Select id="p-cat" required value={f.categoryId} onChange={(e) => setF({ ...f, categoryId: e.target.value })}><option value="">Select…</option>{flat.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</Select></Field>
            <Field label="Brand" htmlFor="p-brand"><Select id="p-brand" value={f.brandId} onChange={(e) => setF({ ...f, brandId: e.target.value })}><option value="">No brand</option>{brands.data?.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Select></Field>
            <Field label="Status" htmlFor="p-status" hint="Active needs at least one active variant"><Select id="p-status" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value as FormState['status'] })}><option value="DRAFT">Draft (hidden)</option><option value="ACTIVE">Active (in store)</option><option value="ARCHIVED">Archived</option></Select></Field>
          </Grid>
          <Grid>
            <Field label="URL slug" htmlFor="p-slug" hint="Empty = generated from the English name"><Input id="p-slug" value={f.slug} onChange={(e) => setF({ ...f, slug: e.target.value })} pattern="[a-z0-9]+(-[a-z0-9]+)*" /></Field>
            <Field label="Tags" htmlFor="p-tags" hint="Comma-separated, used by search"><Input id="p-tags" value={f.tags} onChange={(e) => setF({ ...f, tags: e.target.value })} /></Field>
          </Grid>
          <div className="flex flex-wrap gap-x-6 gap-y-3">
            <Switch label="Featured (home page)" checked={f.isFeatured} onChange={(isFeatured) => setF({ ...f, isFeatured })} />
            <Switch label="Spotlight" checked={f.isSpotlight} onChange={(isSpotlight) => setF({ ...f, isSpotlight })} />
            <Switch label="New arrival" checked={f.isNewArrival} onChange={(isNewArrival) => setF({ ...f, isNewArrival })} />
            <Switch label="Hot" checked={f.isHot} onChange={(isHot) => setF({ ...f, isHot })} />
          </div>
        </Section>
      )}

      {!translationsOnly && (
        <Section title="Variants & pricing" hint="Each variant has its own SKU, price and stock. A product with one variant is the common case.">
          {f.variants.map((v, i) => <VariantCard key={v.key} v={v} index={i} only={f.variants.length === 1} canStock={can('inventory:adjust')} canCost={can('products:update')} onChange={(p) => patchV(i, p)} onRemove={() => setF({ ...f, variants: f.variants.filter((_, j) => j !== i) })} />)}
          {f.variants.length < 100 && <Button type="button" variant="outline" onClick={() => setF({ ...f, variants: [...f.variants, blankVariant(false)] })}><Plus />Add variant</Button>}
        </Section>
      )}

      {!translationsOnly && (
        <Section title="Images">
          <ImagesEditor images={f.images} primary={primary} skus={skus} onChange={(images) => setF({ ...f, images })} setPrimary={setPrimary} />
        </Section>
      )}

      <Section title="Specifications" hint="Shown as a table on the product page.">
        {f.specs.map((s, i) => (
          <div key={s.key} className="grid gap-3 rounded-lg bg-muted/50 p-3 sm:grid-cols-[1fr_1fr_auto]">
            <LocalizedInput label="Label" required maxLength={80} value={s.label} onChange={(label) => setF({ ...f, specs: f.specs.map((x, j) => (j === i ? { ...x, label } : x)) })} />
            <LocalizedInput label="Value" required maxLength={200} value={s.value} onChange={(value) => setF({ ...f, specs: f.specs.map((x, j) => (j === i ? { ...x, value } : x)) })} />
            <Button type="button" variant="ghost" size="icon-sm" className="self-end" aria-label="Remove specification" onClick={() => setF({ ...f, specs: f.specs.filter((_, j) => j !== i) })}><Trash2 className="text-promo" /></Button>
          </div>
        ))}
        {f.specs.length < 40 && <Button type="button" variant="outline" onClick={() => setF({ ...f, specs: [...f.specs, { key: nextKey(), label: { en: '' }, value: { en: '' } }] })}><Plus />Add specification</Button>}
      </Section>

      <Section title="Search engine listing">
        <LocalizedInput label="Page title" maxLength={70} value={f.seoTitle} onChange={(seoTitle) => setF({ ...f, seoTitle })} hint="Empty = the product name" />
        <LocalizedInput label="Meta description" multiline maxLength={200} value={f.seoDescription} onChange={(seoDescription) => setF({ ...f, seoDescription })} />
      </Section>

      <Card padded={false}><div className="px-5 pb-5"><FormActions busy={save.isPending} label={product ? 'Save changes' : 'Create product'} onCancel={() => router.push('/admin/products')} /></div></Card>
    </form>
  );
}

export function ProductEditor({ id }: { id: string | null }) {
  const q = useQuery({ queryKey: ['admin', 'product', id], enabled: !!id, queryFn: () => api<ApiProduct>(`/admin/products/${id}`), staleTime: 0, gcTime: 0 }); // never seed the form from a cached copy
  if (id && q.isError) return <ErrorNote error={q.error} retry={() => void q.refetch()} />;
  if (id && !q.data) return <Skeleton className="h-[40rem]" />;
  return <Editor key={q.data?.id ?? 'new'} product={q.data ?? null} />;
}
