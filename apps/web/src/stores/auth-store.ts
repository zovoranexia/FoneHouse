'use client';

import { create } from 'zustand';
import type { UserData } from '@/lib/api-types';

/** The browser keeps the short-lived access token in memory only; the refresh token is an HttpOnly cookie. */
interface AuthState {
  token: string | null;
  user: UserData | null;
  /** true once the first silent sign-in attempt has finished, so pages can avoid flashing "signed out". */
  ready: boolean;
  setSession: (token: string, user: UserData) => void;
  setUser: (user: UserData) => void;
  clear: () => void;
  setReady: () => void;
}

const FLAG = 'fonehaus_session';

export const hasSessionFlag = () => {
  try {
    return localStorage.getItem(FLAG) === '1';
  } catch {
    return false;
  }
};

export const useAuthStore = create<AuthState>((set) => ({
  token: null,
  user: null,
  ready: false,
  setSession: (token, user) => {
    try {
      localStorage.setItem(FLAG, '1');
    } catch {
      /* private mode */
    }
    set({ token, user, ready: true });
  },
  setUser: (user) => set({ user }),
  clear: () => {
    try {
      localStorage.removeItem(FLAG);
    } catch {
      /* private mode */
    }
    set({ token: null, user: null, ready: true });
  },
  setReady: () => set({ ready: true }),
}));
