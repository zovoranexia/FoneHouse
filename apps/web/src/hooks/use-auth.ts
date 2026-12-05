'use client';

import { useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api-client';
import type { UserData } from '@/lib/api-types';
import { useAuthStore } from '@/stores/auth-store';

interface SessionResponse {
  accessToken: string;
  user: UserData;
}

export function useAuth() {
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const ready = useAuthStore((s) => s.ready);
  const setSession = useAuthStore((s) => s.setSession);

  // After the identity changes, cart (guest cart merges into the account) and account data must be re-read.
  const refreshData = () => {
    void queryClient.invalidateQueries({ queryKey: ['cart'] });
    void queryClient.invalidateQueries({ queryKey: ['wishlist-ids'] });
    queryClient.removeQueries({ queryKey: ['account'] });
  };

  return {
    user,
    ready,
    isSignedIn: !!user,
    async login(email: string, password: string): Promise<UserData> {
      const res = await api<SessionResponse>('/auth/login', { method: 'POST', body: { email, password }, noRetry: true });
      setSession(res.accessToken, res.user);
      refreshData();
      return res.user;
    },
    /** Resolves to the signed-in user, or null when the e-mail address must be confirmed before the first sign-in. */
    async register(input: { email: string; password: string; firstName: string; lastName: string; phone?: string; locale?: string }): Promise<UserData | null> {
      const res = await api<SessionResponse | { pendingVerification: true; email: string }>('/auth/register', { method: 'POST', body: input, noRetry: true });
      if ('pendingVerification' in res) return null;
      setSession(res.accessToken, res.user);
      refreshData();
      return res.user;
    },
    /** Finish registration from the e-mailed link: token + the password chosen at sign-up. Signs the customer in. */
    async confirmEmail(token: string, password: string): Promise<UserData> {
      const res = await api<SessionResponse>('/auth/verify-email', { method: 'POST', body: { token, password }, noRetry: true });
      setSession(res.accessToken, res.user);
      refreshData();
      return res.user;
    },
    async logout(): Promise<void> {
      try {
        await api('/auth/logout', { method: 'POST', noRetry: true });
      } finally {
        useAuthStore.getState().clear();
        refreshData();
      }
    },
  };
}
