'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Trash2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { api, errorMessage } from '@/lib/api-client';
import { ConfirmDialog } from './ui';

/** List + create/update + delete against a plain-array admin endpoint, with toasts and cache invalidation. */
export function useCrud<T extends { id: string }>(path: string, key: string, opts?: { enabled?: boolean }) {
  const qc = useQueryClient();
  const list = useQuery({ queryKey: ['admin', key], queryFn: () => api<T[]>(path), enabled: opts?.enabled ?? true });
  const invalidate = () => qc.invalidateQueries({ queryKey: ['admin', key] });
  const save = useMutation({
    mutationFn: ({ id, body }: { id?: string; body: unknown }) => api<T>(id ? `${path}/${id}` : path, { method: id ? 'PATCH' : 'POST', body }),
    onSuccess: (_d, v) => { toast.success(v.id ? 'Saved' : 'Created'); return invalidate(); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const remove = useMutation({
    mutationFn: (id: string) => api(`${path}/${id}`, { method: 'DELETE' }),
    onSuccess: () => { toast.success('Deleted'); return invalidate(); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  return { list, save, remove, invalidate };
}

/** Trash button with a confirmation dialog. */
export function DeleteButton({ label, what, onConfirm, busy, description }: { label: string; what: string; onConfirm: () => Promise<unknown> | void; busy?: boolean; description?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="ghost" size="icon-sm" aria-label={`Delete ${label}`} onClick={(e) => { e.stopPropagation(); setOpen(true); }}><Trash2 className="text-promo" /></Button>
      <ConfirmDialog open={open} onOpenChange={setOpen} title={`Delete ${what}?`} description={description ?? `“${label}” will be removed. This cannot be undone.`} confirmLabel="Delete" danger busy={busy}
        onConfirm={async () => { try { await onConfirm(); setOpen(false); } catch { /* toast already shown */ } }} />
    </>
  );
}
