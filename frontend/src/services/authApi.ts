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

export async function signup(payload: SignupRequest): Promise<AuthResponse> {
  const data = await apiFetch<AuthResponse>('/api/auth/signup', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  useAuthStore.getState().setSession(data.user, data.token);
  return data;
}

export async function login(payload: LoginRequest): Promise<AuthResponse> {
  const data = await apiFetch<AuthResponse>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  useAuthStore.getState().setSession(data.user, data.token);
  return data;
}

export async function refreshSession(): Promise<AuthResponse | null> {
  try {
    const data = await apiFetch<AuthResponse>('/api/auth/refresh', {
      method: 'POST',
      body: JSON.stringify({}),
    });
    useAuthStore.getState().setSession(data.user, data.token);
    return data;
  } catch {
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
    useAuthStore.getState().setUnauthenticated();
  }
}

