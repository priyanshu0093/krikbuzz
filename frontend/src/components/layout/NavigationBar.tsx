import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import {
  Activity,
  Bell,
  Calendar,
  Home,
  LogOut,
  Menu,
  Moon,
  Newspaper,
  Search,
  Sun,
  Trophy,
  User,
  X,
} from 'lucide-react';
import { logout } from '@/services/authApi';
import { useAuthStore } from '@/store/authStore';
import { useUiStore } from '@/store/uiStore';
import { Avatar } from '@/components/ui/Avatar';
import { Modal } from '@/components/ui/Modal';
import { NotificationItem } from '@/components/ui/NotificationItem';
import { ResponsiveContainer } from '@/components/ui/ResponsiveContainer';
import { SearchInput } from '@/components/ui/SearchInput';

const NAV_ITEMS = [
  { label: 'Home', to: '/', icon: Home },
  { label: 'Live', to: '/live', icon: Activity },
  { label: 'Schedule', to: '/upcoming', icon: Calendar },
  { label: 'News', to: '/news', icon: Newspaper },
  { label: 'Rankings', to: '/rankings', icon: Trophy },
] as const;

export function NavigationBar() {
  const navigate = useNavigate();
  const [searchQuery, setSearchQuery] = useState('');
  const [isProfileOpen, setProfileOpen] = useState(false);
  const notificationRef = useRef<HTMLDivElement | null>(null);
  const profileRef = useRef<HTMLDivElement | null>(null);

  const user = useAuthStore((s) => s.user);
  const authStatus = useAuthStore((s) => s.status);

  const {
    theme,
    isSearchOpen,
    isNotificationOpen,
    isMobileMenuOpen,
    notifications,
    toggleTheme,
    setSearchOpen,
    setNotificationOpen,
    setMobileMenuOpen,
    addToast,
  } = useUiStore();

  useEffect(() => {
    if (!isNotificationOpen && !isProfileOpen) return;

    function handlePointerDown(event: PointerEvent) {
      const target = event.target as Node | null;
      if (!target) return;
      if (isNotificationOpen && notificationRef.current && !notificationRef.current.contains(target)) {
        setNotificationOpen(false);
      }
      if (isProfileOpen && profileRef.current && !profileRef.current.contains(target)) {
        setProfileOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setNotificationOpen(false);
        setProfileOpen(false);
      }
    }

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isNotificationOpen, isProfileOpen, setNotificationOpen]);

  async function handleLogout() {
    setProfileOpen(false);
    await logout();
    addToast({ title: 'Signed out', variant: 'info' });
    navigate('/');
  }

  return (
    <>
      <header className="fixed top-0 inset-x-0 z-40 kb-header backdrop-blur-xl shadow-[0_6px_24px_-6px_rgba(0,0,0,0.25)]">
        <ResponsiveContainer className="h-14 sm:h-16 flex items-center justify-between gap-3">
          <Link to="/" className="flex items-center gap-2.5 shrink-0 focus-visible:outline-none">
            <img
              src="/images/krikbuzz-logo.jpg"
              alt="Krikbuzz Live logo"
              className="h-8 w-8 sm:h-9 sm:w-9 rounded-full object-cover border border-white/15 shadow-[0_4px_14px_rgba(79,125,248,0.4)] shrink-0"
            />
            <span className="font-display font-semibold text-base sm:text-lg tracking-tight text-text-primary">
              Krikbuzz <span className="text-accent-cyan">Live</span>
            </span>
          </Link>

          <nav aria-label="Primary" className="hidden lg:flex items-center gap-1 rounded-full kb-pill border border-border-subtle p-1">
            {NAV_ITEMS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                className={({ isActive }) =>
                  `px-3.5 py-1.5 rounded-full text-xs font-medium transition-all ${
                    isActive
                      ? 'bg-gradient-to-r from-[#5B86FF] to-[#3456D1] text-white shadow-[0_4px_12px_rgba(79,125,248,0.35)]'
                      : 'text-text-secondary hover:text-text-primary'
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>

          <div className="flex items-center gap-2 relative">
            <div className="hidden lg:flex items-center gap-2">
              <button
                type="button"
                onClick={toggleTheme}
                aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
                title={theme === 'dark' ? 'Light mode' : 'Dark mode'}
                className="h-9 w-9 sm:h-10 sm:w-10 rounded-full kb-pill border border-border-subtle backdrop-blur-md text-text-secondary hover:text-text-primary flex items-center justify-center transition-colors"
              >
                {theme === 'dark' ? (
                  <Sun className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Moon className="h-4 w-4" aria-hidden="true" />
                )}
              </button>

              <button
                type="button"
                onClick={() => setSearchOpen(true)}
                aria-label="Search"
                className="h-9 w-9 sm:h-10 sm:w-10 rounded-full kb-pill border border-border-subtle backdrop-blur-md text-text-secondary hover:text-text-primary flex items-center justify-center transition-colors"
              >
                <Search className="h-4 w-4" aria-hidden="true" />
              </button>

              <div ref={notificationRef} className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setProfileOpen(false);
                    setNotificationOpen(!isNotificationOpen);
                  }}
                  aria-label="Notifications"
                  aria-expanded={isNotificationOpen}
                  className="h-9 w-9 sm:h-10 sm:w-10 rounded-full kb-pill border border-border-subtle backdrop-blur-md text-text-secondary hover:text-text-primary flex items-center justify-center transition-colors"
                >
                  <Bell className="h-4 w-4" aria-hidden="true" />
                </button>

              {isNotificationOpen && (
                <div
                  role="region"
                  aria-label="Notifications panel"
                  className="absolute right-0 mt-2 w-72 sm:w-80 rounded-card bg-bg-elevated border border-border-strong shadow-elevated p-3 z-50"
                >
                  <div className="pb-2 mb-2 border-b border-border-subtle">
                    <span className="text-xs font-bold text-text-primary">Notifications</span>
                  </div>
                  {notifications.length === 0 ? (
                    <p className="text-xs text-text-muted py-4 text-center">
                      No notifications yet.
                    </p>
                  ) : (
                    <div className="space-y-2 max-h-64 overflow-y-auto">
                      {notifications.map((item) => (
                        <NotificationItem key={item.id} item={item} />
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div ref={profileRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  setNotificationOpen(false);
                  setProfileOpen((prev) => !prev);
                }}
                aria-label="User menu"
                aria-expanded={isProfileOpen}
                className="h-9 sm:h-10 px-2 rounded-xl bg-bg-surface border border-border-subtle text-text-secondary hover:text-text-primary flex items-center gap-2 transition-colors"
              >
                {authStatus === 'authenticated' && user ? (
                  <>
                    <Avatar name={user.name} size="sm" className="h-6 w-6 text-[10px]" />
                    <span className="hidden sm:inline text-xs font-medium text-text-primary max-w-[100px] truncate">
                      {user.name}
                    </span>
                  </>
                ) : (
                  <User className="h-4 w-4" aria-hidden="true" />
                )}
              </button>

              {isProfileOpen && (
                <div className="absolute right-0 mt-2 w-52 rounded-card bg-bg-elevated border border-border-strong shadow-elevated p-2 z-50">
                  {authStatus === 'authenticated' && user ? (
                    <>
                      <div className="px-3 py-2 border-b border-border-subtle mb-1">
                        <p className="text-xs font-semibold text-text-primary truncate">
                          {user.name}
                        </p>
                        <p className="text-[11px] text-text-muted truncate">{user.email}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleLogout()}
                        className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-accent-live hover:bg-bg-surface text-left"
                      >
                        <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Sign Out</span>
                      </button>
                    </>
                  ) : (
                    <>
                      <Link
                        to="/login"
                        onClick={() => setProfileOpen(false)}
                        className="block px-3 py-2 rounded-lg text-xs font-medium text-text-primary hover:bg-bg-surface"
                      >
                        Sign In
                      </Link>
                      <Link
                        to="/signup"
                        onClick={() => setProfileOpen(false)}
                        className="block px-3 py-2 rounded-lg text-xs font-medium text-accent-cyan hover:bg-bg-surface"
                      >
                        Create Fan Account
                      </Link>
                    </>
                  )}
                </div>
              )}
              </div>
            </div>

            <button
              type="button"
              onClick={() => setMobileMenuOpen(!isMobileMenuOpen)}
              aria-label="Toggle navigation menu"
              aria-expanded={isMobileMenuOpen}
              className="lg:hidden h-9 w-9 sm:h-10 sm:w-10 rounded-full kb-pill border border-border-subtle backdrop-blur-md text-text-secondary hover:text-text-primary flex items-center justify-center"
            >
              {isMobileMenuOpen ? (
                <X className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Menu className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>
        </ResponsiveContainer>

        {isMobileMenuOpen && (
          <nav
            aria-label="Mobile drawer"
            className="lg:hidden border-t border-border-subtle bg-bg-elevated/95 backdrop-blur-xl px-4 py-4 space-y-3 shadow-elevated"
          >
            <div className="space-y-1">
              {NAV_ITEMS.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.to === '/'}
                  onClick={() => setMobileMenuOpen(false)}
                  className={({ isActive }) =>
                    `flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium ${
                      isActive
                        ? 'bg-bg-surface text-accent-cyan'
                        : 'text-text-secondary hover:text-text-primary'
                    }`
                  }
                >
                  <item.icon className="h-4 w-4" aria-hidden="true" />
                  <span>{item.label}</span>
                </NavLink>
              ))}
            </div>

            <div className="pt-3 border-t border-border-subtle grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setSearchOpen(true);
                }}
                className="flex items-center gap-2 px-3 py-2.5 rounded-xl kb-pill border border-border-subtle text-xs font-medium text-text-primary"
              >
                <Search className="h-4 w-4 text-accent-cyan" aria-hidden="true" />
                <span>Search</span>
              </button>

              <button
                type="button"
                onClick={toggleTheme}
                className="flex items-center gap-2 px-3 py-2.5 rounded-xl kb-pill border border-border-subtle text-xs font-medium text-text-primary"
              >
                {theme === 'dark' ? (
                  <Sun className="h-4 w-4 text-accent-cyan" aria-hidden="true" />
                ) : (
                  <Moon className="h-4 w-4 text-accent-cyan" aria-hidden="true" />
                )}
                <span>{theme === 'dark' ? 'Light Mode' : 'Dark Mode'}</span>
              </button>
            </div>

            <div className="pt-3 border-t border-border-subtle space-y-2">
              <div className="flex items-center justify-between px-1">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-text-primary">
                  <Bell className="h-3.5 w-3.5 text-accent-cyan" aria-hidden="true" />
                  Notifications
                </span>
                <span className="text-[11px] text-text-muted">{notifications.length}</span>
              </div>
              {notifications.length === 0 ? (
                <p className="text-xs text-text-muted px-1">No notifications yet.</p>
              ) : (
                <div className="space-y-1.5 max-h-40 overflow-y-auto">
                  {notifications.map((item) => (
                    <NotificationItem key={item.id} item={item} />
                  ))}
                </div>
              )}
            </div>

            <div className="pt-3 border-t border-border-subtle">
              {authStatus === 'authenticated' && user ? (
                <div className="flex items-center justify-between gap-3 px-1">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Avatar name={user.name} size="sm" className="h-7 w-7 text-[10px]" />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-text-primary truncate">{user.name}</p>
                      <p className="text-[11px] text-text-muted truncate">{user.email}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      void handleLogout();
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-accent-live bg-accent-live/10"
                  >
                    <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Sign Out</span>
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <Link
                    to="/login"
                    onClick={() => setMobileMenuOpen(false)}
                    className="text-center px-3 py-2 rounded-xl kb-pill border border-border-subtle text-xs font-medium text-text-primary"
                  >
                    Sign In
                  </Link>
                  <Link
                    to="/signup"
                    onClick={() => setMobileMenuOpen(false)}
                    className="text-center px-3 py-2 rounded-xl bg-accent-cyan text-xs font-semibold text-white"
                  >
                    Sign Up
                  </Link>
                </div>
              )}
            </div>
          </nav>
        )}
      </header>

      <nav
        aria-label="Mobile bottom navigation"
        className="md:hidden fixed bottom-3 inset-x-4 z-40 mx-auto max-w-sm rounded-full border border-border-strong kb-dock backdrop-blur-2xl shadow-elevated px-2 py-1.5"
      >
        <div className="grid grid-cols-5 items-center">
          {NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              aria-label={item.label}
              className={({ isActive }) =>
                `mx-auto flex h-10 w-10 items-center justify-center rounded-full transition-all duration-200 ${
                  isActive
                    ? 'bg-gradient-to-br from-[#6B93FF] to-[#3456D1] text-white shadow-[0_0_18px_rgba(79,125,248,0.55)]'
                    : 'text-text-secondary hover:text-text-primary'
                }`
              }
            >
              <item.icon className="h-4 w-4" aria-hidden="true" />
            </NavLink>
          ))}
        </div>
      </nav>

      <Modal open={isSearchOpen} onClose={() => setSearchOpen(false)} title="Search Matches">
        <div className="space-y-4">
          <SearchInput
            value={searchQuery}
            onChange={setSearchQuery}
            autoFocus
            placeholder="Search by team or match ID (e.g. demo)..."
          />
          <div className="flex flex-wrap gap-2 text-xs">
            <Link
              to={`/live${searchQuery.trim() ? `?team=${encodeURIComponent(searchQuery.trim())}` : ''}`}
              onClick={() => setSearchOpen(false)}
              className="px-3 py-1.5 rounded-lg bg-accent-cyan text-[#10151B] font-semibold"
            >
              Search Live Matches
            </Link>
            <Link
              to="/matches/demo"
              onClick={() => setSearchOpen(false)}
              className="px-3 py-1.5 rounded-lg bg-bg-surface border border-border-subtle text-text-primary"
            >
              Open Featured Match
            </Link>
          </div>
        </div>
      </Modal>
    </>
  );
}
