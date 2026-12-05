'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, Pencil, Plus } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { resolveLocalized } from '@fonehaus/shared';
import { ICON_KEYS } from '@/lib/site';
import { Card, EmptyState, ErrorNote, Modal, PageHeader, StatusPill, Switch } from '@/components/admin/ui';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/misc';
import { Field, Input } from '@/components/ui/form';
import { api, errorMessage } from '@/lib/api-client';
import { isoToLocalInput, localInputToIso, when } from '@/lib/admin/utils';
import { DeleteButton, useCrud } from './crud';
import { FormActions, Grid, ImageField, LocalizedInput, cleanLoc, type Loc } from './fields';
import { useCan } from './shell';

interface Feature { icon: string; label: Loc; caption?: Loc }
interface Badge { value: string; label: Loc; caption?: Loc }
interface Slide { id: string; eyebrow: Loc | null; headline: Loc; description: Loc | null; features: Feature[]; ctaLabel: Loc | null; ctaUrl: string | null; discountBadge: Badge | null; accentTagline: Loc | null; imageUrl: string; imageDarkUrl: string | null; imageMobileUrl: string | null; imageAlt: Loc | null; isActive: boolean; sortOrder: number; startsAt: string | null; endsAt: string | null }


function SlideForm({ slide, save, onDone }: { slide: Slide | null; save: ReturnType<typeof useCrud<Slide>>['save']; onDone: () => void }) {
  const [f, setF] = useState({
    eyebrow: slide?.eyebrow ?? { en: '' }, headline: slide?.headline ?? { en: '' }, description: slide?.description ?? { en: '' },
    features: slide?.features ?? [] as Feature[], ctaLabel: slide?.ctaLabel ?? { en: '' }, ctaUrl: slide?.ctaUrl ?? '',
    badgeOn: !!slide?.discountBadge, badge: slide?.discountBadge ?? { value: '', label: { en: '' }, caption: { en: '' } } as Badge,
    accentTagline: slide?.accentTagline ?? { en: '' }, imageUrl: slide?.imageUrl ?? null as string | null, imageDarkUrl: slide?.imageDarkUrl ?? null as string | null, imageMobileUrl: slide?.imageMobileUrl ?? null as string | null,
    imageAlt: slide?.imageAlt ?? { en: '' }, isActive: slide?.isActive ?? true, startsAt: isoToLocalInput(slide?.startsAt), endsAt: isoToLocalInput(slide?.endsAt),
  });
  const setFeature = (i: number, patch: Partial<Feature>) => setF({ ...f, features: f.features.map((x, j) => (j === i ? { ...x, ...patch } : x)) });

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!f.imageUrl) return void toast.error('Upload a slide image first');
    const body = {
      eyebrow: cleanLoc(f.eyebrow), headline: cleanLoc(f.headline), description: cleanLoc(f.description),
      features: f.features.map((x) => ({ icon: x.icon, label: cleanLoc(x.label), caption: cleanLoc(x.caption) })),
      ctaLabel: cleanLoc(f.ctaLabel), ctaUrl: f.ctaUrl.trim() || null,
      discountBadge: f.badgeOn ? { value: f.badge.value.trim(), label: cleanLoc(f.badge.label), caption: cleanLoc(f.badge.caption) } : null,
      accentTagline: cleanLoc(f.accentTagline), imageUrl: f.imageUrl,
      imageDarkUrl: f.imageDarkUrl || null, imageMobileUrl: f.imageMobileUrl || null,
      imageAlt: cleanLoc(f.imageAlt), isActive: f.isActive, startsAt: localInputToIso(f.startsAt), endsAt: localInputToIso(f.endsAt),
    };
    save.mutate({ id: slide?.id, body }, { onSuccess: onDone });
  }

  return (
    <form className="space-y-5" onSubmit={submit}>
      <LocalizedInput label="Eyebrow pill" maxLength={40} value={f.eyebrow} onChange={(eyebrow) => setF({ ...f, eyebrow })} hint="Small label above the headline, e.g. NEW • PREMIUM AUDIO" />
      <LocalizedInput label="Headline" required multiline maxLength={80} value={f.headline} onChange={(headline) => setF({ ...f, headline })} hint="Press Enter for a new line — the last line is shown in gold." />
      <LocalizedInput label="Description" multiline maxLength={240} value={f.description} onChange={(description) => setF({ ...f, description })} />
      <LocalizedInput label="Script tagline" maxLength={40} value={f.accentTagline} onChange={(accentTagline) => setF({ ...f, accentTagline })} hint="Handwritten accent over the image" />

      <fieldset className="space-y-3 rounded-lg border border-border p-4">
        <legend className="px-1 text-sm font-semibold">Feature chips (max 3)</legend>
        {f.features.map((ft, i) => (
          <div key={i} className="grid gap-3 rounded-lg bg-muted/50 p-3 sm:grid-cols-[140px_1fr_1fr_auto]">
            <Field label="Icon" htmlFor={`ft-icon-${i}`}><Input id={`ft-icon-${i}`} list="hero-icons" value={ft.icon} onChange={(e) => setFeature(i, { icon: e.target.value })} pattern="[a-z0-9-]{2,30}" required /></Field>
            <LocalizedInput label="Label" required maxLength={24} value={ft.label} onChange={(label) => setFeature(i, { label })} />
            <LocalizedInput label="Caption" maxLength={40} value={ft.caption} onChange={(caption) => setFeature(i, { caption })} />
            <Button type="button" variant="ghost" size="sm" className="self-end" onClick={() => setF({ ...f, features: f.features.filter((_, j) => j !== i) })}>Remove</Button>
          </div>
        ))}
        <datalist id="hero-icons">{ICON_KEYS.map((i) => <option key={i} value={i} />)}</datalist>
        {f.features.length < 3 && <Button type="button" size="sm" variant="outline" onClick={() => setF({ ...f, features: [...f.features, { icon: 'zap', label: { en: '' }, caption: { en: '' } }] })}><Plus />Add chip</Button>}
      </fieldset>

      <Grid>
        <LocalizedInput label="Button label" maxLength={30} value={f.ctaLabel} onChange={(ctaLabel) => setF({ ...f, ctaLabel })} />
        <Field label="Button link" htmlFor="h-cta" hint="/store, /deals or an https:// address"><Input id="h-cta" value={f.ctaUrl} onChange={(e) => setF({ ...f, ctaUrl: e.target.value })} placeholder="/store" /></Field>
      </Grid>

      <fieldset className="space-y-3 rounded-lg border border-border p-4">
        <legend className="px-1"><Switch label="Discount badge (round gold seal)" checked={f.badgeOn} onChange={(badgeOn) => setF({ ...f, badgeOn })} /></legend>
        {f.badgeOn && (
          <Grid cols={3}>
            <Field label="Value" htmlFor="hb-val" hint="e.g. -30%"><Input id="hb-val" required maxLength={12} value={f.badge.value} onChange={(e) => setF({ ...f, badge: { ...f.badge, value: e.target.value } })} /></Field>
            <LocalizedInput label="Label" required maxLength={20} value={f.badge.label} onChange={(label) => setF({ ...f, badge: { ...f.badge, label } })} />
            <LocalizedInput label="Caption" maxLength={24} value={f.badge.caption} onChange={(caption) => setF({ ...f, badge: { ...f.badge, caption } })} />
          </Grid>
        )}
      </fieldset>

      <Grid cols={3}>
        <ImageField label="Image (light theme) *" kind="banner" value={f.imageUrl} onChange={(imageUrl) => setF({ ...f, imageUrl })} hint="Wide, about 1200×900" />
        <ImageField label="Image (dark theme)" kind="banner" value={f.imageDarkUrl} onChange={(imageDarkUrl) => setF({ ...f, imageDarkUrl })} hint="Optional — falls back to the light image" />
        <ImageField label="Image (mobile)" kind="banner" value={f.imageMobileUrl} onChange={(imageMobileUrl) => setF({ ...f, imageMobileUrl })} hint="Optional" />
      </Grid>
      <LocalizedInput label="Image description (alt text)" maxLength={160} value={f.imageAlt} onChange={(imageAlt) => setF({ ...f, imageAlt })} />

      <Grid cols={3}>
        <Field label="Starts (Dili time)" htmlFor="h-s"><Input id="h-s" type="datetime-local" value={f.startsAt} onChange={(e) => setF({ ...f, startsAt: e.target.value })} /></Field>
        <Field label="Ends (Dili time)" htmlFor="h-e"><Input id="h-e" type="datetime-local" value={f.endsAt} onChange={(e) => setF({ ...f, endsAt: e.target.value })} /></Field>
        <div className="flex items-end pb-2"><Switch label="Active" checked={f.isActive} onChange={(isActive) => setF({ ...f, isActive })} /></div>
      </Grid>
      <FormActions onCancel={onDone} busy={save.isPending} />
    </form>
  );
}

export function HeroAdmin() {
  const can = useCan();
  const qc = useQueryClient();
  const { list, save, remove, invalidate } = useCrud<Slide>('/admin/hero-slides', 'hero');
  const [editing, setEditing] = useState<Slide | 'new' | null>(null);
  const reorder = useMutation({ mutationFn: (ids: string[]) => api<Slide[]>('/admin/hero-slides/order', { method: 'PUT', body: { ids } }), onSuccess: (d) => qc.setQueryData(['admin', 'hero'], d), onError: (e) => { toast.error(errorMessage(e)); void invalidate(); } });
  const toggle = useMutation({ mutationFn: (v: { id: string; isActive: boolean }) => api(`/admin/hero-slides/${v.id}/active`, { method: 'PATCH', body: { isActive: v.isActive } }), onSuccess: () => void invalidate(), onError: (e) => toast.error(errorMessage(e)) });
  const slides = list.data;
  const move = (i: number, d: -1 | 1) => { if (!slides) return; const ids = slides.map((s) => s.id); const [x] = ids.splice(i, 1); ids.splice(i + d, 0, x!); reorder.mutate(ids); };
  const canEdit = can('hero_slides:update');

  return (
    <>
      <PageHeader title="Hero slider" description="Slides appear on the home page in this order. Inactive or out-of-schedule slides are hidden." actions={can('hero_slides:create') ? <Button onClick={() => setEditing('new')}><Plus />New slide</Button> : undefined} />
      {list.isError ? <ErrorNote error={list.error} retry={() => void list.refetch()} /> : !slides ? <Skeleton className="h-64" /> : slides.length === 0 ? <Card><EmptyState title="No slides yet" hint="The home page shows a built-in placeholder until you add one." /></Card> : (
        <ol className="space-y-3">
          {slides.map((s, i) => (
            <li key={s.id}>
              <Card padded={false}>
                <div className="flex flex-wrap items-center gap-4 p-4">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={s.imageUrl} alt="" className="h-20 w-32 shrink-0 rounded-lg border border-border bg-muted object-cover" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-bold">{resolveLocalized(s.headline, 'en').replace(/\n/g, ' ')}</p>
                    <p className="truncate text-sm text-muted-foreground">{resolveLocalized(s.description, 'en')}</p>
                    <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground"><StatusPill value={s.isActive ? 'ACTIVE' : 'DRAFT'} />{(s.startsAt || s.endsAt) && <span>{when(s.startsAt, false)} → {when(s.endsAt, false)}</span>}</p>
                  </div>
                  <div className="flex items-center gap-1">
                    {canEdit && <><Button variant="ghost" size="icon-sm" aria-label="Move up" disabled={i === 0 || reorder.isPending} onClick={() => move(i, -1)}><ArrowUp /></Button><Button variant="ghost" size="icon-sm" aria-label="Move down" disabled={i === slides.length - 1 || reorder.isPending} onClick={() => move(i, 1)}><ArrowDown /></Button><Switch label="Active" hideLabel checked={s.isActive} onChange={(isActive) => toggle.mutate({ id: s.id, isActive })} /></>}
                    {canEdit && <Button variant="ghost" size="icon-sm" aria-label="Edit slide" onClick={() => setEditing(s)}><Pencil /></Button>}
                    {can('hero_slides:delete') && <DeleteButton label={resolveLocalized(s.headline, 'en').replace(/\n/g, ' ')} what="slide" busy={remove.isPending} onConfirm={() => remove.mutateAsync(s.id)} />}
                  </div>
                </div>
              </Card>
            </li>
          ))}
        </ol>
      )}
      <Modal wide open={!!editing} onOpenChange={(v) => !v && setEditing(null)} title={editing === 'new' ? 'New hero slide' : 'Edit hero slide'}>
        {editing && <SlideForm key={editing === 'new' ? 'new' : editing.id} slide={editing === 'new' ? null : editing} save={save} onDone={() => setEditing(null)} />}
      </Modal>
    </>
  );
}
