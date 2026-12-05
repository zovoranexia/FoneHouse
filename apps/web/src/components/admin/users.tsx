'use client';

import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { LOCALES } from '@fonehaus/shared';
import { Card, DataTable, ErrorNote, Modal, PageHeader, Pagination, SearchInput, StatusPill, type Column } from '@/components/admin/ui';
import { Button } from '@/components/ui/button';
import { Field, Input, Select } from '@/components/ui/form';
import { api, errorMessage } from '@/lib/api-client';
import { qs, when, type Paginated } from '@/lib/admin/utils';
import { useAuthStore } from '@/stores/auth-store';
import { DeleteButton } from './crud';
import { FormActions, Grid } from './fields';
import { useCan } from './shell';

interface UserView { id: string; email: string; firstName: string; lastName: string; phone: string | null; locale: string; status: 'ACTIVE' | 'SUSPENDED' | 'PENDING_VERIFICATION'; lastLoginAt: string | null; lockedUntil: string | null; createdAt: string; role: { id: string; key: string; name: string; isStaff: boolean } }
interface RoleLite { id: string; key: string; name: string; isStaff: boolean }

function UserForm({ user, roles, onDone }: { user: UserView | null; roles: RoleLite[]; onDone: () => void }) {
  const qc = useQueryClient();
  const can = useCan();
  const [f, setF] = useState({ email: user?.email ?? '', password: '', firstName: user?.firstName ?? '', lastName: user?.lastName ?? '', phone: user?.phone ?? '', locale: user?.locale ?? 'en', roleId: user?.role.id ?? '', status: user?.status === 'SUSPENDED' ? 'SUSPENDED' : 'ACTIVE' });
  const save = useMutation({
    mutationFn: async () => {
      if (!user) return api('/admin/users', { method: 'POST', body: { email: f.email.trim(), password: f.password, firstName: f.firstName.trim(), lastName: f.lastName.trim(), ...(f.phone.trim() ? { phone: f.phone.trim() } : {}), roleId: f.roleId, locale: f.locale } });
      await api(`/admin/users/${user.id}`, { method: 'PATCH', body: { firstName: f.firstName.trim(), lastName: f.lastName.trim(), ...(f.phone.trim() ? { phone: f.phone.trim() } : {}), locale: f.locale, ...(user.status !== 'PENDING_VERIFICATION' || f.status === 'SUSPENDED' ? { status: f.status } : {}), ...(f.password ? { password: f.password } : {}) } });
      if (f.roleId !== user.role.id && can('users:manage_roles')) await api(`/admin/users/${user.id}/role`, { method: 'PATCH', body: { roleId: f.roleId } });
    },
    onSuccess: () => { toast.success('User saved'); void qc.invalidateQueries({ queryKey: ['admin', 'users'] }); onDone(); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const self = useAuthStore.getState().user?.id === user?.id;
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
      <Grid>
        <Field label="First name" htmlFor="u-fn"><Input id="u-fn" required maxLength={80} value={f.firstName} onChange={(e) => setF({ ...f, firstName: e.target.value })} /></Field>
        <Field label="Last name" htmlFor="u-ln"><Input id="u-ln" required maxLength={80} value={f.lastName} onChange={(e) => setF({ ...f, lastName: e.target.value })} /></Field>
        <Field label="Email" htmlFor="u-em" hint={user ? 'Email cannot be changed' : undefined}><Input id="u-em" type="email" required disabled={!!user} value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
        <Field label="Phone" htmlFor="u-ph"><Input id="u-ph" type="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
        <Field label="Role" htmlFor="u-role" hint={self ? 'You cannot change your own role' : undefined}><Select id="u-role" required disabled={self || (!!user && !can('users:manage_roles'))} value={f.roleId} onChange={(e) => setF({ ...f, roleId: e.target.value })}><option value="">Select…</option>{roles.map((r) => <option key={r.id} value={r.id}>{r.name}{r.isStaff ? ' (staff)' : ''}</option>)}</Select></Field>
        <Field label="Language" htmlFor="u-loc"><Select id="u-loc" value={f.locale} onChange={(e) => setF({ ...f, locale: e.target.value })}>{LOCALES.map((l) => <option key={l} value={l}>{l.toUpperCase()}</option>)}</Select></Field>
        <Field label={user ? 'New password' : 'Password'} htmlFor="u-pw" hint={user ? 'Leave empty to keep. Setting one signs the user out everywhere.' : '10+ characters with a letter and a digit'}><Input id="u-pw" type="password" autoComplete="new-password" required={!user} minLength={10} maxLength={128} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></Field>
        {user && <Field label="Account status" htmlFor="u-st"><Select id="u-st" disabled={self} value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}><option value="ACTIVE">Active</option><option value="SUSPENDED">Suspended (cannot sign in)</option></Select></Field>}
      </Grid>
      <FormActions onCancel={onDone} busy={save.isPending} />
    </form>
  );
}

export function UsersAdmin() {
  const can = useCan();
  const qc = useQueryClient();
  const [f, setF] = useState({ search: '', roleId: '', status: '', isStaff: '', page: 1 });
  const [editing, setEditing] = useState<UserView | 'new' | null>(null);
  const roles = useQuery({ queryKey: ['admin', 'roles'], queryFn: () => api<RoleLite[]>('/admin/roles'), enabled: can('roles:read') });
  const q = useQuery({ queryKey: ['admin', 'users', f], queryFn: () => api<Paginated<UserView>>(`/admin/users${qs({ ...f, limit: 20 })}`), placeholderData: keepPreviousData });
  const del = useMutation({ mutationFn: (id: string) => api(`/admin/users/${id}`, { method: 'DELETE' }), onSuccess: () => { toast.success('User deleted'); void qc.invalidateQueries({ queryKey: ['admin', 'users'] }); }, onError: (e) => toast.error(errorMessage(e)) });
  const set = (p: Partial<typeof f>) => setF({ ...f, page: 1, ...p });
  const me = useAuthStore((s) => s.user?.id);
  const columns: Column<UserView>[] = [
    { key: 'n', header: 'User', cell: (u) => <div><p className="font-semibold">{u.firstName} {u.lastName}</p><p className="text-xs text-muted-foreground">{u.email}</p></div> },
    { key: 'r', header: 'Role', cell: (u) => <StatusPill value={u.role.name} tone={u.role.isStaff ? 'gold' : 'muted'} /> },
    { key: 's', header: 'Status', cell: (u) => <StatusPill value={u.lockedUntil && new Date(u.lockedUntil) > new Date() ? 'Locked' : u.status} tone={u.status === 'ACTIVE' ? 'success' : 'promo'} /> },
    { key: 'l', header: 'Last sign-in', cell: (u) => <span className="text-xs text-muted-foreground">{when(u.lastLoginAt)}</span> },
    { key: 'c', header: 'Joined', cell: (u) => <span className="text-xs text-muted-foreground">{when(u.createdAt, false)}</span> },
    { key: 'a', header: '', align: 'right', cell: (u) => (
      <div className="flex justify-end gap-1">
        {can('users:update') && <Button size="icon-sm" variant="ghost" aria-label={`Edit ${u.email}`} onClick={() => setEditing(u)}><Pencil /></Button>}
        {can('users:delete') && u.id !== me && <DeleteButton label={u.email} what="user" description="The account is closed and its personal data anonymised. Order history is kept." busy={del.isPending} onConfirm={() => del.mutateAsync(u.id)} />}
      </div>) },
  ];
  return (
    <>
      <PageHeader title="Users" description="Customers and staff. Give someone backoffice access by assigning a staff role." actions={can('users:create') ? <Button onClick={() => setEditing('new')}><Plus />New user</Button> : undefined} />
      <Card padded={false}>
        <div className="flex flex-wrap items-center gap-3 border-b border-border p-4">
          <SearchInput className="w-full sm:w-72" value={f.search} onChange={(search) => set({ search })} placeholder="Name, email or phone" />
          <Select aria-label="Role" className="w-48" value={f.roleId} onChange={(e) => set({ roleId: e.target.value })}><option value="">All roles</option>{roles.data?.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</Select>
          <Select aria-label="Type" className="w-36" value={f.isStaff} onChange={(e) => set({ isStaff: e.target.value })}><option value="">Everyone</option><option value="true">Staff</option><option value="false">Customers</option></Select>
          <Select aria-label="Status" className="w-40" value={f.status} onChange={(e) => set({ status: e.target.value })}><option value="">Any status</option><option value="ACTIVE">Active</option><option value="SUSPENDED">Suspended</option><option value="PENDING_VERIFICATION">Unverified</option></Select>
        </div>
        {q.isError ? <div className="p-4"><ErrorNote error={q.error} retry={() => void q.refetch()} /></div> : <DataTable columns={columns} rows={q.data?.items} loading={q.isLoading} rowKey={(u) => u.id} />}
        {q.data && <Pagination page={q.data.meta.page} pages={q.data.meta.totalPages} total={q.data.meta.total} onChange={(page) => setF({ ...f, page })} />}
      </Card>
      <Modal wide open={!!editing} onOpenChange={(o) => !o && setEditing(null)} title={editing === 'new' ? 'New user' : 'Edit user'}>
        {editing && <UserForm key={editing === 'new' ? 'new' : editing.id} user={editing === 'new' ? null : editing} roles={roles.data ?? []} onDone={() => setEditing(null)} />}
      </Modal>
    </>
  );
}
