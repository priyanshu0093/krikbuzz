import { create } from 'zustand';
import type { NotificationItemData } from '@/types/cricket';

export type ThemeMode = 'dark' | 'light';

export interface ToastItem {
  id: string;
  title: string;
  description?: string;
  variant: 'info' | 'success' | 'warning' | 'error';
  durationMs?: number;
}

const DEFAULT_TOAST_DURATION_MS = 3500;
const toastTimers = new Map<string, ReturnType<typeof setTimeout>>();

function clearToastTimer(id: string): void {
  const timer = toastTimers.get(id);
  if (timer) {
    clearTimeout(timer);
    toastTimers.delete(id);
  }
}

interface UiState {
  theme: ThemeMode;
  isSearchOpen: boolean;
  isNotificationOpen: boolean;
  isMobileMenuOpen: boolean;
  notifications: NotificationItemData[];
  toasts: ToastItem[];
  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
  setSearchOpen: (open: boolean) => void;
  setNotificationOpen: (open: boolean) => void;
  setMobileMenuOpen: (open: boolean) => void;
  markAllNotificationsRead: () => void;
  addToast: (toast: Omit<ToastItem, 'id'>) => void;
  dismissToast: (id: string) => void;
}

function getInitialTheme(): ThemeMode {
  if (typeof window === 'undefined') return 'light';
  try {
    const saved = window.localStorage.getItem('kb-theme');
    if (saved === 'light' || saved === 'dark') {
      document.documentElement.setAttribute('data-theme', saved);
      document.documentElement.classList.toggle('dark', saved === 'dark');
      return saved;
    }
  } catch {
    // Ignore storage access errors in restricted contexts
  }
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute('data-theme', 'light');
    document.documentElement.classList.remove('dark');
  }
  return 'light';
}

function persistTheme(theme: ThemeMode) {
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute('data-theme', theme);
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem('kb-theme', theme);
    } catch {
      // Ignore storage access errors
    }
  }
}

const INITIAL_DEMO_NOTIFICATIONS: NotificationItemData[] = [];

export const useUiStore = create<UiState>((set) => ({
  theme: getInitialTheme(),
  isSearchOpen: false,
  isNotificationOpen: false,
  isMobileMenuOpen: false,
  notifications: INITIAL_DEMO_NOTIFICATIONS,
  toasts: [],
  setTheme: (theme) => {
    persistTheme(theme);
    set({ theme });
  },
  toggleTheme: () =>
    set((state) => {
      const next: ThemeMode = state.theme === 'dark' ? 'light' : 'dark';
      persistTheme(next);
      return { theme: next };
    }),
  setSearchOpen: (open) => set({ isSearchOpen: open, isNotificationOpen: false }),
  setNotificationOpen: (open) => set({ isNotificationOpen: open, isSearchOpen: false }),
  setMobileMenuOpen: (open) => set({ isMobileMenuOpen: open }),
  markAllNotificationsRead: () =>
    set((state) => ({
      notifications: state.notifications.map((n) => ({ ...n, isRead: true })),
    })),
  addToast: (toast) => {
    const id = `${Date.now()}-${Math.random()}`;
    const durationMs = toast.durationMs ?? DEFAULT_TOAST_DURATION_MS;
    if (durationMs > 0 && typeof setTimeout === 'function') {
      const timer = setTimeout(() => {
        toastTimers.delete(id);
        useUiStore.getState().dismissToast(id);
      }, durationMs);
      toastTimers.set(id, timer);
    }
    set((state) => ({
      toasts: [...state.toasts.slice(-2), { ...toast, id }],
    }));
  },
  dismissToast: (id) => {
    clearToastTimer(id);
    set((state) => ({
      toasts: state.toasts.filter((t) => t.id !== id),
    }));
  },
}));
