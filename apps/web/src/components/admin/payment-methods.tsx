'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, KeyRound, Plus, Settings2, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Card, ErrorNote, Modal, PageHeader, StatusPill, Switch } from '@/components/admin/ui';
import { Button } from '@/components/ui/button';
import { Field, Input, Select } from '@/components/ui/form';
import { Skeleton } from '@/components/ui/misc';
import { api, errorMessage } from '@/lib/api-client';
import { PAYMENT_METHOD_LABEL } from '@/lib/admin/utils';
import { FormActions, Grid, ImageField, LocalizedInput, NumberInput, cleanLoc, type Loc } from './fields';

type Method = 'BANK_TRANSFER' | 'PAYPAL' | 'TPAY' | 'MOSAN' | 'CASH_AT_OFFICE';
interface PM {
  method: Method; isEnabled: boolean; integrationMode: 'MANUAL' | 'API'; environment: 'SANDBOX' | 'LIVE'; displayName: Loc; instructions: Loc | null;
  config: Record<string, unknown>; secretsSet: Record<string, boolean>; secretsAvailable: boolean; minAmount: number | null; maxAmount: number | null; sortOrder: number; missing: string[];
}
interface Account { bankName: string; accountName: string; accountNumber: string; branch?: string; swift?: string }

const SECRET_LABEL: Record<string, string> = { clientSecret: 'Client secret', webhookId: 'Webhook ID', webhookSecret: 'Webhook secret', apiKey: 'API key' };
const FIXED_MODE: Partial<Record<Method, 'MANUAL' | 'API'>> = { PAYPAL: 'API', BANK_TRANSFER: 'MANUAL', CASH_AT_OFFICE: 'MANUAL' };

function MethodForm({ pm, onDone }: { pm: PM; onDone: () => void }) {
  const qc = useQueryClient();
  const c = pm.config as Record<string, never>;
  const [f, setF] = useState({
    isEnabled: pm.isEnabled, integrationMode: pm.integrationMode, environment: pm.environment, displayName: pm.displayName, instructions: pm.instructions ?? { en: '' },
    minAmount: pm.minAmount, maxAmount: pm.maxAmount, sortOrder: pm.sortOrder,
    accounts: ((c.accounts as Account[] | undefined) ?? []).map((a) => ({ ...a })) as Account[], referenceHint: (c.referenceHint as string) ?? '',
    merchantNumber: (c.merchantNumber as string) ?? '', merchantName: (c.merchantName as string) ?? '', qrImageUrl: (c.qrImageUrl as string | undefined) ?? null, apiBaseUrl: (c.apiBaseUrl as string) ?? '',
    clientId: (c.clientId as string) ?? '', brandName: (c.brandName as string) ?? '', pickupWindowHours: (c.pickupWindowHours as number) ?? 72,
  });
  const [secrets, setSecrets] = useState<Record<string, string>>({});
  const [clear, setClear] = useState<Record<string, boolean>>({});
  const m = pm.method;
  const secretKeys = Object.keys(pm.secretsSet);

  const save = useMutation({
    mutationFn: () => {
      let config: Record<string, unknown> = {};
      if (m === 'BANK_TRANSFER') config = { accounts: f.accounts.map((a) => ({ bankName: a.bankName.trim(), accountName: a.accountName.trim(), accountNumber: a.accountNumber.trim(), ...(a.branch?.trim() ? { branch: a.branch.trim() } : {}), ...(a.swift?.trim() ? { swift: a.swift.trim() } : {}) })), ...(f.referenceHint.trim() ? { referenceHint: f.referenceHint.trim() } : {}) };
      if (m === 'TPAY' || m === 'MOSAN') config = { merchantNumber: f.merchantNumber.trim(), merchantName: f.merchantName.trim(), ...(f.qrImageUrl ? { qrImageUrl: f.qrImageUrl } : {}), ...(f.apiBaseUrl.trim() ? { apiBaseUrl: f.apiBaseUrl.trim() } : {}) };
      if (m === 'PAYPAL') config = { clientId: f.clientId.trim(), currency: 'USD', ...(f.brandName.trim() ? { brandName: f.brandName.trim() } : {}) };
      if (m === 'CASH_AT_OFFICE') config = { pickupWindowHours: f.pickupWindowHours };
      const sec: Record<string, string | null> = {};
      for (const k of secretKeys) { if (clear[k]) sec[k] = null; else if (secrets[k]?.trim()) sec[k] = secrets[k]!.trim(); }
      return api<PM>(`/admin/payment-methods/${m}`, { method: 'PUT', body: { integrationMode: f.integrationMode, environment: f.environment, displayName: cleanLoc(f.displayName), instructions: cleanLoc(f.instructions), config, ...(Object.keys(sec).length ? { secrets: sec } : {}), minAmount: f.minAmount, maxAmount: f.maxAmount, sortOrder: f.sortOrder, isEnabled: f.isEnabled } });
    },
    onSuccess: () => { toast.success(`${PAYMENT_METHOD_LABEL[m]} saved`); void qc.invalidateQueries({ queryKey: ['admin', 'payment-methods'] }); onDone(); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const setAcc = (i: number, p: Partial<Account>) => setF({ ...f, accounts: f.accounts.map((a, j) => (j === i ? { ...a, ...p } : a)) });
  const wallet = m === 'TPAY' || m === 'MOSAN';

  return (
    <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
      {pm.missing.length > 0 && <p className="flex items-start gap-2 rounded-lg bg-warning/10 p-3 text-sm text-warning"><AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />Needed before this method can be enabled: {pm.missing.join(', ')}.</p>}
      <div className="flex flex-wrap items-center gap-6">
        <Switch label="Enabled at checkout" checked={f.isEnabled} onChange={(isEnabled) => setF({ ...f, isEnabled })} />
        {!FIXED_MODE[m] && <Field label="Mode" htmlFor="pm-mode" className="w-56"><Select id="pm-mode" value={f.integrationMode} onChange={(e) => setF({ ...f, integrationMode: e.target.value as PM['integrationMode'] })}><option value="MANUAL">Manual — customer uploads a receipt</option><option value="API">API — gateway confirms automatically</option></Select></Field>}
        {(m === 'PAYPAL' || (wallet && f.integrationMode === 'API')) && <Field label="Environment" htmlFor="pm-env" className="w-44"><Select id="pm-env" value={f.environment} onChange={(e) => setF({ ...f, environment: e.target.value as PM['environment'] })}><option value="SANDBOX">Sandbox (test)</option><option value="LIVE">Live</option></Select></Field>}
      </div>
      <LocalizedInput label="Name shown at checkout" maxLength={60} value={f.displayName} onChange={(displayName) => setF({ ...f, displayName })} />
      <LocalizedInput label="Instructions shown to the customer" multiline maxLength={800} value={f.instructions} onChange={(instructions) => setF({ ...f, instructions })} />

      {m === 'BANK_TRANSFER' && (
        <fieldset className="space-y-3 rounded-lg border border-border p-4">
          <legend className="px-1 text-sm font-semibold">Receiving bank accounts (1–6)</legend>
          {f.accounts.map((a, i) => (
            <div key={i} className="space-y-3 rounded-lg bg-muted/50 p-3">
              <Grid>
                <Field label="Bank" htmlFor={`ba-b-${i}`}><Input id={`ba-b-${i}`} required maxLength={80} value={a.bankName} onChange={(e) => setAcc(i, { bankName: e.target.value })} /></Field>
                <Field label="Account name" htmlFor={`ba-n-${i}`}><Input id={`ba-n-${i}`} required maxLength={80} value={a.accountName} onChange={(e) => setAcc(i, { accountName: e.target.value })} /></Field>
                <Field label="Account number" htmlFor={`ba-a-${i}`}><Input id={`ba-a-${i}`} required maxLength={40} value={a.accountNumber} onChange={(e) => setAcc(i, { accountNumber: e.target.value })} /></Field>
                <Field label="Branch" htmlFor={`ba-r-${i}`}><Input id={`ba-r-${i}`} maxLength={80} value={a.branch ?? ''} onChange={(e) => setAcc(i, { branch: e.target.value })} /></Field>
                <Field label="SWIFT / BIC" htmlFor={`ba-s-${i}`}><Input id={`ba-s-${i}`} maxLength={20} value={a.swift ?? ''} onChange={(e) => setAcc(i, { swift: e.target.value })} /></Field>
              </Grid>
              {f.accounts.length > 1 && <Button type="button" size="sm" variant="ghost" onClick={() => setF({ ...f, accounts: f.accounts.filter((_, j) => j !== i) })}><Trash2 className="text-promo" />Remove account</Button>}
            </div>
          ))}
          {f.accounts.length < 6 && <Button type="button" size="sm" variant="outline" onClick={() => setF({ ...f, accounts: [...f.accounts, { bankName: '', accountName: '', accountNumber: '' }] })}><Plus />Add account</Button>}
          <Field label="Reference hint" htmlFor="ba-hint" hint="Tells customers what to write in the transfer reference"><Input id="ba-hint" maxLength={200} value={f.referenceHint} onChange={(e) => setF({ ...f, referenceHint: e.target.value })} /></Field>
        </fieldset>
      )}

      {wallet && (
        <fieldset className="space-y-3 rounded-lg border border-border p-4">
          <legend className="px-1 text-sm font-semibold">{PAYMENT_METHOD_LABEL[m]} merchant</legend>
          <Grid>
            <Field label="Merchant number" htmlFor="w-num"><Input id="w-num" required maxLength={30} value={f.merchantNumber} onChange={(e) => setF({ ...f, merchantNumber: e.target.value })} /></Field>
            <Field label="Merchant name" htmlFor="w-name"><Input id="w-name" required maxLength={80} value={f.merchantName} onChange={(e) => setF({ ...f, merchantName: e.target.value })} /></Field>
          </Grid>
          <ImageField label="QR code" kind="content" value={f.qrImageUrl} onChange={(qrImageUrl) => setF({ ...f, qrImageUrl })} hint="Shown to customers so they can scan and pay" />
          {f.integrationMode === 'API' && <Field label="API base URL" htmlFor="w-api" hint="https:// only"><Input id="w-api" type="url" maxLength={300} value={f.apiBaseUrl} onChange={(e) => setF({ ...f, apiBaseUrl: e.target.value })} /></Field>}
        </fieldset>
      )}

      {m === 'PAYPAL' && (
        <fieldset className="space-y-3 rounded-lg border border-border p-4">
          <legend className="px-1 text-sm font-semibold">PayPal app</legend>
          <Grid>
            <Field label="Client ID" htmlFor="pp-id" hint="Public key from the PayPal developer dashboard"><Input id="pp-id" required maxLength={200} value={f.clientId} onChange={(e) => setF({ ...f, clientId: e.target.value })} /></Field>
            <Field label="Brand name" htmlFor="pp-brand"><Input id="pp-brand" maxLength={60} value={f.brandName} onChange={(e) => setF({ ...f, brandName: e.target.value })} /></Field>
          </Grid>
          <p className="text-xs text-muted-foreground">Payments are taken in USD.</p>
        </fieldset>
      )}

      {m === 'CASH_AT_OFFICE' && <Field label="Hold the order for (hours)" htmlFor="c-win" hint="After this the reservation is released"><NumberInput id="c-win" required min={1} max={720} step="1" className="max-w-40" value={f.pickupWindowHours} onChange={(v) => setF({ ...f, pickupWindowHours: v ?? 72 })} /></Field>}

      {secretKeys.length > 0 && (
        <fieldset className="space-y-3 rounded-lg border border-border p-4">
          <legend className="flex items-center gap-1.5 px-1 text-sm font-semibold"><KeyRound className="size-4" aria-hidden />Secrets (write-only)</legend>
          {!pm.secretsAvailable && <p className="rounded-lg bg-promo/10 p-3 text-sm text-promo">The server has no PAYMENT_SECRETS_KEY configured, so secrets cannot be stored. Set it in the API environment first.</p>}
          <p className="text-xs text-muted-foreground">Stored encrypted and never shown again. Leave a field empty to keep the current value.</p>
          <Grid>
            {secretKeys.map((k) => (
              <div key={k}>
                <Field label={`${SECRET_LABEL[k] ?? k} — ${pm.secretsSet[k] ? 'set' : 'not set'}`} htmlFor={`sec-${k}`}><Input id={`sec-${k}`} type="password" autoComplete="off" disabled={!pm.secretsAvailable || clear[k]} placeholder={pm.secretsSet[k] ? '•••••••• (unchanged)' : ''} value={secrets[k] ?? ''} onChange={(e) => setSecrets({ ...secrets, [k]: e.target.value })} /></Field>
                {pm.secretsSet[k] && <label className="mt-1 flex items-center gap-2 text-xs text-muted-foreground"><input type="checkbox" checked={!!clear[k]} onChange={(e) => setClear({ ...clear, [k]: e.target.checked })} />Remove the stored value</label>}
              </div>
            ))}
          </Grid>
        </fieldset>
      )}

      <Grid cols={3}>
        <Field label="Minimum order (USD)" htmlFor="pm-min"><NumberInput id="pm-min" min={0} step="0.01" value={f.minAmount} onChange={(minAmount) => setF({ ...f, minAmount })} /></Field>
        <Field label="Maximum order (USD)" htmlFor="pm-max"><NumberInput id="pm-max" min={0} step="0.01" value={f.maxAmount} onChange={(maxAmount) => setF({ ...f, maxAmount })} /></Field>
        <Field label="Order in checkout" htmlFor="pm-sort"><NumberInput id="pm-sort" min={0} max={99} step="1" value={f.sortOrder} onChange={(v) => setF({ ...f, sortOrder: v ?? 0 })} /></Field>
      </Grid>
      <FormActions onCancel={onDone} busy={save.isPending} />
    </form>
  );
}

export function PaymentMethodsAdmin() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['admin', 'payment-methods'], queryFn: () => api<PM[]>('/admin/payment-methods') });
  const [editing, setEditing] = useState<PM | null>(null);
  const toggle = useMutation({ mutationFn: (v: { m: Method; on: boolean }) => api(`/admin/payment-methods/${v.m}`, { method: 'PUT', body: { isEnabled: v.on } }), onSuccess: () => void qc.invalidateQueries({ queryKey: ['admin', 'payment-methods'] }), onError: (e) => toast.error(errorMessage(e)) });

  if (q.isError) return <><PageHeader title="Payment methods" /><ErrorNote error={q.error} retry={() => void q.refetch()} /></>;
  if (!q.data) return <><PageHeader title="Payment methods" /><Skeleton className="h-96" /></>;
  return (
    <>
      <PageHeader title="Payment methods" description="Choose what customers can pay with. Manual methods ask for a receipt you approve; PayPal and API-mode wallets confirm automatically." />
      <div className="grid gap-4 lg:grid-cols-2">
        {q.data.map((pm) => (
          <Card key={pm.method} className={pm.isEnabled ? 'border-success/40' : undefined}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold">{PAYMENT_METHOD_LABEL[pm.method]}</h2>
                <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground"><StatusPill value={pm.integrationMode} tone="muted" />{(pm.method === 'PAYPAL' || pm.integrationMode === 'API') && <StatusPill value={pm.environment} tone={pm.environment === 'LIVE' ? 'success' : 'warning'} />}</p>
              </div>
              <Switch label={pm.isEnabled ? 'On' : 'Off'} checked={pm.isEnabled} disabled={toggle.isPending || (!pm.isEnabled && pm.missing.length > 0)} onChange={(on) => toggle.mutate({ m: pm.method, on })} />
            </div>
            {pm.missing.length > 0 && <p className="mt-3 flex items-start gap-2 text-sm text-warning"><AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />Setup needed: {pm.missing.join(', ')}</p>}
            <div className="mt-4"><Button variant="outline" size="sm" onClick={() => setEditing(pm)}><Settings2 />Configure</Button></div>
          </Card>
        ))}
      </div>
      <Modal wide open={!!editing} onOpenChange={(o) => !o && setEditing(null)} title={editing ? `${PAYMENT_METHOD_LABEL[editing.method]} settings` : ''}>{editing && <MethodForm key={editing.method} pm={editing} onDone={() => setEditing(null)} />}</Modal>
    </>
  );
}
