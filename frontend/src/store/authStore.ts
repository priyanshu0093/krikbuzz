import { create } from 'zustand';

export type UserRole = 'FAN' | 'ADMIN';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
}

export type AuthStatus = 'loading' | 'authenticated' | 'unauthenticated';

interface AuthState {
  user: AuthUser | null;
  accessToken: string | null;
  status: AuthStatus;
  setSession: (user: AuthUser, accessToken: string) => void;
  setUnauthenticated: () => void;
  setLoading: () => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  accessToken: null,
  status: 'loading',
  setSession: (user, accessToken) =>
    set({
      user,
      accessToken,
      status: 'authenticated',
    }),
  setUnauthenticated: () =>
    set({
      user: null,
      accessToken: null,
      status: 'unauthenticated',
    }),
  setLoading: () => set({ status: 'loading' }),
}));

