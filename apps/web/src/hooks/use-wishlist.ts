'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api-client';
import { useAuthStore } from '@/stores/auth-store';

/** Ids of wishlisted products (cheap) — lets every product card paint its heart without a request per card. */
export function useWishlistIds() {
  const userId = useAuthStore((s) => s.user?.id);
  return useQuery({ queryKey: ['wishlist-ids', userId], queryFn: () => api<string[]>('/account/wishlist/ids'), enabled: !!userId, staleTime: 60_000 });
}

export function useToggleWishlist() {
  const queryClient = useQueryClient();
  const userId = useAuthStore((s) => s.user?.id);
  return useMutation({
    mutationFn: async ({ productId, wished }: { productId: string; wished: boolean }) => {
      await api(`/account/wishlist/${productId}`, { method: wished ? 'DELETE' : 'PUT' });
    },
    // Optimistic: flip the heart immediately, roll back if the server refuses.
    onMutate: async ({ productId, wished }) => {
      const key = ['wishlist-ids', userId];
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<string[]>(key) ?? [];
      queryClient.setQueryData<string[]>(key, wished ? previous.filter((id) => id !== productId) : [...previous, productId]);
      return { previous, key };
    },
    onError: (_e, _v, ctx) => ctx && queryClient.setQueryData(ctx.key, ctx.previous),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ['wishlist-ids'] });
      void queryClient.invalidateQueries({ queryKey: ['account', 'wishlist'] });
    },
  });
}
