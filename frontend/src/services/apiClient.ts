import { frontendEnv } from '@/config/env';
import { useAuthStore, type AuthUser } from '@/store/authStore';

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;

  constructor(message: string, status: number, code = 'API_ERROR') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const SESSION_HINT_KEY = 'krikbuzz_has_session';
let refreshInFlight: Promise<string | null> | null = null;

function canAttemptTokenRefresh(path: string, token: string | null): boolean {
  if (
    path.startsWith('/api/auth/login') ||
    path.startsWith('/api/auth/signup') ||
    path.startsWith('/api/auth/refresh') ||
    path.startsWith('/api/auth/logout')
  ) {
    return false;
  }
  if (token) return true;
  try {
    return typeof window !== 'undefined' && window.sessionStorage.getItem(SESSION_HINT_KEY) === '1';
  } catch {
    return false;
  }
}

async function refreshAccessTokenSingleFlight(): Promise<string | null> {
  if (refreshInFlight) {
    return refreshInFlight;
  }

  refreshInFlight = (async () => {
    try {
      const res = await fetch(`${frontendEnv.VITE_API_BASE_URL}/api/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({}),
      });
      if (!res.ok) {
        try {
          window.sessionStorage.removeItem(SESSION_HINT_KEY);
        } catch {
          // ignore
        }
        useAuthStore.getState().setUnauthenticated();
        return null;
      }
      const data = (await res.json()) as { token: string; user: AuthUser };
      if (data?.token && data?.user) {
        try {
          window.sessionStorage.setItem(SESSION_HINT_KEY, '1');
        } catch {
          // ignore
        }
        useAuthStore.getState().setSession(data.user, data.token);
        return data.token;
      }
      return null;
    } catch {
      return null;
    } finally {
      refreshInFlight = null;
    }
  })();

  return refreshInFlight;
}

export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const url = `${frontendEnv.VITE_API_BASE_URL}${path}`;
  const token = useAuthStore.getState().accessToken;

  const doFetch = (bearerToken: string | null) =>
    fetch(url, {
      ...init,
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        ...(bearerToken ? { Authorization: `Bearer ${bearerToken}` } : {}),
        ...(init?.headers ?? {}),
      },
    });

  let response = await doFetch(token);

  if (response.status === 401 && canAttemptTokenRefresh(path, token)) {
    const refreshedToken = await refreshAccessTokenSingleFlight();
    if (refreshedToken) {
      response = await doFetch(refreshedToken);
    }
  }

  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    let code = 'API_ERROR';
    try {
      const body = (await response.json()) as {
        error?: { code?: string; message?: string };
      };
      if (body.error?.message) {
        message = body.error.message;
      }
      if (body.error?.code) {
        code = body.error.code;
      }
    } catch {
      // ignore non-JSON error body
    }
    throw new ApiClientError(message, response.status, code);
  }

  return (await response.json()) as T;
}
