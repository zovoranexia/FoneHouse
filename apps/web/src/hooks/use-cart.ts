'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocale } from 'next-intl';
import { api } from '@/lib/api-client';
import type { CartData } from '@/lib/api-types';
import { useAuthStore } from '@/stores/auth-store';

export function useCartKey() {
  const locale = useLocale();
  const userId = useAuthStore((s) => s.user?.id ?? 'guest');
  return ['cart', locale, userId] as const;
}

export function useCart() {
  const key = useCartKey();
  const ready = useAuthStore((s) => s.ready);
  return useQuery({ queryKey: key, queryFn: () => api<CartData>('/cart'), enabled: ready, staleTime: 10_000 });
}

/** Every cart endpoint returns the fresh cart, so mutations write it straight into the cache. */
export function useCartActions() {
  const queryClient = useQueryClient();
  const key = useCartKey();
  const put = (cart: CartData) => queryClient.setQueryData(key, cart);

  const add = useMutation({
    mutationFn: ({ variantId, quantity }: { variantId: string; quantity: number }) => api<CartData>('/cart/items', { method: 'POST', body: { variantId, quantity } }),
    onSuccess: put,
  });
  const setQuantity = useMutation({
    mutationFn: ({ variantId, quantity }: { variantId: string; quantity: number }) => api<CartData>(`/cart/items/${variantId}`, { method: 'PATCH', body: { quantity } }),
    onSuccess: put,
  });
  const remove = useMutation({
    mutationFn: (variantId: string) => api<CartData>(`/cart/items/${variantId}`, { method: 'DELETE' }),
    onSuccess: put,
  });
  const applyCoupon = useMutation({
    mutationFn: (code: string) => api<CartData>('/cart/coupon', { method: 'POST', body: { code } }),
    onSuccess: put,
  });
  const removeCoupon = useMutation({
    mutationFn: () => api<CartData>('/cart/coupon', { method: 'DELETE' }),
    onSuccess: put,
  });

  return { add, setQuantity, remove, applyCoupon, removeCoupon, invalidate: () => queryClient.invalidateQueries({ queryKey: ['cart'] }) };
}
