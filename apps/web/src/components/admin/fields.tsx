'use client';

import { ImagePlus, Loader2, Trash2 } from 'lucide-react';
import { useId, useRef, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { LOCALES, LOCALE_META, type Locale } from '@fonehaus/shared';
import { Button } from '@/components/ui/button';
import { Input, Label, Textarea } from '@/components/ui/form';
import { api, errorMessage } from '@/lib/api-client';
import { cn } from '@/lib/utils';

export type Loc = Partial<Record<Locale, string>>;

/** Strip empties before sending; the API drops blank non-English entries anyway but this keeps payloads tidy. */
export const cleanLoc = (v: Loc | null | undefined): Loc => Object.fromEntries(Object.entries(v ?? {}).filter(([k, val]) => k === 'en' || (val ?? '').trim() !== '')) as Loc;

export const emptyLoc = (): Loc => ({ en: '' });

/** One text field in four languages. English is the required fallback; a dot marks languages that are still empty. */
export function LocalizedInput({ label, value, onChange, multiline, maxLength, required, hint }: { label: string; value: Loc | null | undefined; onChange: (v: Loc) => void; multiline?: boolean; maxLength?: number; required?: boolean; hint?: string }) {
  const [tab, setTab] = useState<Locale>('en');
  const id = useId();
  const v = value ?? {};
  const Control = multiline ? Textarea : Input;
  return (
    <div>
      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
        <Label htmlFor={id} className="mb-0">{label}{required && <span className="text-promo"> *</span>}</Label>
        <div role="tablist" aria-label={`${label} language`} className="flex gap-0.5 rounded-lg bg-muted p-0.5">
          {LOCALES.map((l) => (
            <button key={l} type="button" role="tab" aria-selected={tab === l} onClick={() => setTab(l)} className={cn('relative rounded-md px-2 py-0.5 text-xs font-bold uppercase', tab === l ? 'bg-card shadow-sm' : 'text-muted-foreground hover:text-foreground')}>
              {l}
              {!(v[l] ?? '').trim() && <span className={cn('absolute -right-0.5 -top-0.5 size-1.5 rounded-full', l === 'en' && required ? 'bg-promo' : 'bg-warning')} aria-label="empty" />}
            </button>
          ))}
        </div>
      </div>
      <Control id={id} lang={LOCALE_META[tab].htmlLang} value={v[tab] ?? ''} maxLength={maxLength} onChange={(e) => onChange({ ...v, [tab]: e.target.value })} placeholder={tab === 'en' ? '' : `${LOCALE_META[tab].nativeName} — falls back to English if empty`} />
      {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function ImageField({ label, value, onChange, kind, hint }: { label: string; value: string | null | undefined; onChange: (url: string | null) => void; kind: 'product' | 'category' | 'brand' | 'banner' | 'content'; hint?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  async function pick(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    try {
      const form = new FormData();
      form.append('kind', kind);
      form.append('file', file);
      const res = await api<{ url: string }>('/admin/uploads/image', { method: 'POST', form });
      onChange(res.url);
    } catch (e) {
      toast.error(errorMessage(e, 'Upload failed'));
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  }

  return (
    <div>
      <Label>{label}</Label>
      <div className="flex items-center gap-3">
        <div className="grid size-20 shrink-0 place-items-center overflow-hidden rounded-lg border border-dashed border-border bg-muted">
          {busy ? <Loader2 className="size-5 animate-spin text-muted-foreground" /> : value ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={value} alt="" className="size-full object-cover" /> : <ImagePlus className="size-5 text-muted-foreground" aria-hidden />}
        </div>
        <div className="space-y-1.5">
          <div className="flex gap-2">
            <Button type="button" size="sm" variant="outline" onClick={() => input.current?.click()} disabled={busy}>{value ? 'Replace' : 'Upload'}</Button>
            {value && <Button type="button" size="sm" variant="ghost" onClick={() => onChange(null)} aria-label={`Remove ${label}`}><Trash2 /></Button>}
          </div>
          <p className="text-xs text-muted-foreground">{hint ?? 'JPEG, PNG, WebP or GIF, up to 8 MB'}</p>
        </div>
        <input ref={input} type="file" accept="image/jpeg,image/png,image/webp,image/gif" className="sr-only" tabIndex={-1} onChange={(e) => void pick(e.target.files?.[0])} />
      </div>
    </div>
  );
}

export function Grid({ cols = 2, children }: { cols?: 1 | 2 | 3; children: ReactNode }) {
  return <div className={cn('grid gap-4', cols === 2 && 'sm:grid-cols-2', cols === 3 && 'sm:grid-cols-3')}>{children}</div>;
}

export function FormActions({ onCancel, busy, label = 'Save', extra }: { onCancel?: () => void; busy?: boolean; label?: string; extra?: ReactNode }) {
  return (
    <div className="sticky bottom-0 -mx-5 -mb-5 mt-6 flex items-center justify-end gap-2 border-t border-border bg-card px-5 py-3">
      {extra}
      {onCancel && <Button type="button" variant="ghost" onClick={onCancel} disabled={busy}>Cancel</Button>}
      <Button type="submit" loading={busy}>{label}</Button>
    </div>
  );
}

/** Number input that keeps '' as "unset" (→ null) instead of coercing it to 0. */
export function NumberInput({ value, onChange, ...rest }: { value: number | null | undefined; onChange: (v: number | null) => void } & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'>) {
  return <Input type="number" inputMode="decimal" value={value ?? ''} onChange={(e) => onChange(e.target.value === '' ? null : Number(e.target.value))} {...rest} />;
}
