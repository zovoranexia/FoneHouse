'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Lock, Plus, ShieldCheck, Users } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Card, ErrorNote, PageHeader, StatusPill, Switch } from '@/components/admin/ui';
import { Button } from '@/components/ui/button';
import { Checkbox, Field, Input, Textarea } from '@/components/ui/form';
import { Skeleton } from '@/components/ui/misc';
import { api, errorMessage } from '@/lib/api-client';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/stores/auth-store';
import { DeleteButton } from './crud';
import { useCan } from './shell';

interface RoleView { id: string; key: string; name: string; description: string | null; isSystem: boolean; isStaff: boolean; userCount: number; permissions: string[] }
interface PermGroup { group: string; permissions: Array<{ key: string; resource: string; action: string; description: string | null }> }

function RoleEditor({ role, groups, onSaved }: { role: RoleView | null; groups: PermGroup[]; onSaved: (id: string) => void }) {
  const qc = useQueryClient();
  const can = useCan();
  const granted = useAuthStore((s) => s.user?.permissions ?? []);
  const isSuper = granted.includes('*');
  const [f, setF] = useState({ name: role?.name ?? '', description: role?.description ?? '', isStaff: role?.isStaff ?? true, permissions: new Set(role?.permissions ?? []) });
  const locked = role?.key === 'SUPER_ADMIN';
  const readOnly = locked || !can(role ? 'roles:update' : 'roles:create');
  const holds = (key: string) => isSuper || granted.includes(key);

  const save = useMutation({
    mutationFn: () => {
      const body = { name: f.name.trim(), description: f.description.trim() || undefined, ...(role?.isSystem ? {} : { isStaff: f.isStaff }), permissions: [...f.permissions].sort() };
      return role ? api<RoleView>(`/admin/roles/${role.id}`, { method: 'PATCH', body }) : api<RoleView>('/admin/roles', { method: 'POST', body });
    },
    onSuccess: (r) => { toast.success('Role saved'); void qc.invalidateQueries({ queryKey: ['admin', 'roles'] }); onSaved(r.id); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const toggle = (key: string, on: boolean) => { const s = new Set(f.permissions); if (on) s.add(key); else s.delete(key); setF({ ...f, permissions: s }); };
  const toggleGroup = (g: PermGroup, on: boolean) => { const s = new Set(f.permissions); for (const p of g.permissions) if (holds(p.key)) (on ? s.add(p.key) : s.delete(p.key)); setF({ ...f, permissions: s }); };

  return (
    <form className="space-y-6" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
      {locked && <p className="flex items-center gap-2 rounded-lg bg-muted p-3 text-sm"><Lock className="size-4" />The Super Admin role always has every permission and cannot be edited.</p>}
      {role && !locked && !can('roles:update') && <p className="rounded-lg bg-muted p-3 text-sm">You can view this role but not change it.</p>}
      <Card title="Role">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Name" htmlFor="r-name"><Input id="r-name" required minLength={2} maxLength={60} disabled={readOnly || role?.isSystem} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
          <div className="flex items-end pb-2"><Switch label="Can sign in to the backoffice" checked={f.isStaff} disabled={readOnly || role?.isSystem} onChange={(isStaff) => setF({ ...f, isStaff })} /></div>
        </div>
        <Field className="mt-4" label="Description" htmlFor="r-desc"><Textarea id="r-desc" rows={2} maxLength={300} disabled={readOnly} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
      </Card>

      <Card title={`Permissions (${locked ? 'all' : f.permissions.size})`}>
        <div className="space-y-6">
          {groups.map((g) => {
            const usable = g.permissions.filter((p) => holds(p.key));
            const all = usable.length > 0 && usable.every((p) => locked || f.permissions.has(p.key));
            return (
              <fieldset key={g.group}>
                <legend className="mb-2 flex w-full items-center justify-between border-b border-border pb-1.5">
                  <span className="text-sm font-bold">{g.group}</span>
                  {!readOnly && usable.length > 0 && <button type="button" className="text-xs font-semibold text-primary hover:underline dark:text-gold-light" onClick={() => toggleGroup(g, !all)}>{all ? 'Clear group' : 'Select group'}</button>}
                </legend>
                <div className="grid gap-x-6 gap-y-1.5 sm:grid-cols-2">
                  {g.permissions.map((p) => {
                    const disabled = readOnly || !holds(p.key);
                    return (
                      <label key={p.key} className={cn('flex items-start gap-2.5 rounded-md p-1.5 text-sm', disabled ? 'opacity-60' : 'cursor-pointer hover:bg-muted')} title={!holds(p.key) && !locked ? 'You cannot grant a permission you do not hold yourself' : undefined}>
                        <Checkbox className="mt-0.5" disabled={disabled} checked={locked || f.permissions.has(p.key)} onChange={(e) => toggle(p.key, e.target.checked)} />
                        <span><span className="font-medium">{p.description ?? p.key}</span><span className="block font-mono text-[11px] text-muted-foreground">{p.key}</span></span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>
            );
          })}
        </div>
      </Card>
      {!readOnly && <div className="flex justify-end"><Button type="submit" size="lg" loading={save.isPending}>{role ? 'Save role' : 'Create role'}</Button></div>}
    </form>
  );
}

export function RolesAdmin() {
  const can = useCan();
  const qc = useQueryClient();
  const roles = useQuery({ queryKey: ['admin', 'roles'], queryFn: () => api<RoleView[]>('/admin/roles') });
  const perms = useQuery({ queryKey: ['admin', 'permissions'], queryFn: () => api<PermGroup[]>('/admin/permissions'), staleTime: 300_000 });
  const [sel, setSel] = useState<string | 'new' | null>(null);
  const del = useMutation({ mutationFn: (id: string) => api(`/admin/roles/${id}`, { method: 'DELETE' }), onSuccess: () => { toast.success('Role deleted'); setSel(null); void qc.invalidateQueries({ queryKey: ['admin', 'roles'] }); }, onError: (e) => toast.error(errorMessage(e)) });

  if (roles.isError || perms.isError) return <><PageHeader title="Roles & permissions" /><ErrorNote error={roles.error ?? perms.error} /></>;
  if (!roles.data || !perms.data) return <><PageHeader title="Roles & permissions" /><Skeleton className="h-96" /></>;
  const current = sel === 'new' ? null : roles.data.find((r) => r.id === (sel ?? roles.data[0]?.id)) ?? null;
  const activeId = sel === 'new' ? 'new' : current?.id;

  return (
    <>
      <PageHeader title="Roles & permissions" description="A role is a set of permissions. Changes apply the next time the person's session refreshes (within minutes)." actions={can('roles:create') ? <Button onClick={() => setSel('new')}><Plus />New role</Button> : undefined} />
      <div className="grid gap-6 lg:grid-cols-[280px_1fr]">
        <nav aria-label="Roles" className="space-y-2">
          {roles.data.map((r) => (
            <button key={r.id} type="button" onClick={() => setSel(r.id)} aria-current={activeId === r.id} className={cn('w-full rounded-xl border bg-card p-3.5 text-left transition hover:border-gold/60', activeId === r.id ? 'border-gold ring-1 ring-gold/40' : 'border-border')}>
              <span className="flex items-center justify-between gap-2"><span className="flex items-center gap-2 font-bold"><ShieldCheck className="size-4 text-gold" aria-hidden />{r.name}</span>{r.isSystem && <StatusPill value="System" tone="muted" />}</span>
              <span className="mt-1 flex items-center gap-3 text-xs text-muted-foreground"><span>{r.key === 'SUPER_ADMIN' ? 'All' : r.permissions.length} permissions</span><span className="inline-flex items-center gap-1"><Users className="size-3" />{r.userCount}</span></span>
            </button>
          ))}
        </nav>
        <div className="min-w-0">
          {activeId === 'new' ? <RoleEditor key="new" role={null} groups={perms.data} onSaved={setSel} /> : current && (
            <>
              <RoleEditor key={`${current.id}-${current.permissions.join()}`} role={current} groups={perms.data} onSaved={setSel} />
              {!current.isSystem && can('roles:delete') && <div className="mt-4 flex justify-end"><DeleteButton label={current.name} what="role" description={current.userCount ? 'People are still assigned to this role. Move them to another role first.' : undefined} busy={del.isPending} onConfirm={() => del.mutateAsync(current.id)} /></div>}
            </>
          )}
        </div>
      </div>
    </>
  );
}
