import { useAuthStore, type AuthUser } from '@/store/authStore';
import { apiFetch } from './apiClient';

export interface AuthResponse {
  token: string;
  user: AuthUser;
}

export interface SignupRequest {
  email: string;
  password: string;
  name: string;
}

export interface LoginRequest {
  email: string;
  password: string;
}

const SESSION_HINT_KEY = 'krikbuzz_has_session';

export function hasStoredSessionHint(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.sessionStorage.getItem(SESSION_HINT_KEY) === '1';
  } catch {
    return false;
  }
}

function setSessionHint(active: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    if (active) {
      window.sessionStorage.setItem(SESSION_HINT_KEY, '1');
    } else {
      window.sessionStorage.removeItem(SESSION_HINT_KEY);
    }
  } catch {
    // Ignore storage quota errors
  }
}

export async function signup(payload: SignupRequest): Promise<AuthResponse> {
  const data = await apiFetch<AuthResponse>('/api/auth/signup', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  setSessionHint(true);
  useAuthStore.getState().setSession(data.user, data.token);
  return data;
}

export async function login(payload: LoginRequest): Promise<AuthResponse> {
  const data = await apiFetch<AuthResponse>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  setSessionHint(true);
  useAuthStore.getState().setSession(data.user, data.token);
  return data;
}

export async function refreshSession(): Promise<AuthResponse | null> {
  try {
    const data = await apiFetch<AuthResponse>('/api/auth/refresh', {
      method: 'POST',
      body: JSON.stringify({}),
    });
    setSessionHint(true);
    useAuthStore.getState().setSession(data.user, data.token);
    return data;
  } catch {
    setSessionHint(false);
    useAuthStore.getState().setUnauthenticated();
    return null;
  }
}

export async function logout(): Promise<void> {
  try {
    await apiFetch<{ status: string }>('/api/auth/logout', {
      method: 'POST',
      body: JSON.stringify({}),
    });
  } finally {
    setSessionHint(false);
    useAuthStore.getState().setUnauthenticated();
  }
}

