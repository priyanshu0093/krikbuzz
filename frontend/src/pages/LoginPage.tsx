import { useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, LogIn } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ResponsiveContainer } from '@/components/ui/ResponsiveContainer';
import { ApiClientError } from '@/services/apiClient';
import { login } from '@/services/authApi';
import { useUiStore } from '@/store/uiStore';
import { loginFormSchema } from '@/validation/authValidation';

export default function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const addToast = useUiStore((s) => s.addToast);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({});
  const [apiError, setApiError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const redirectTo = (location.state as { from?: string } | null)?.from ?? '/';

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (isSubmitting) return;

    setApiError(null);
    const parsed = loginFormSchema.safeParse({ email, password });
    if (!parsed.success) {
      const nextErrors: { email?: string; password?: string } = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0];
        if (key === 'email' && !nextErrors.email) nextErrors.email = issue.message;
        if (key === 'password' && !nextErrors.password) nextErrors.password = issue.message;
      }
      setFieldErrors(nextErrors);
      return;
    }

    setFieldErrors({});
    setIsSubmitting(true);

    try {
      const res = await login(parsed.data);
      addToast({
        title: `Welcome back, ${res.user.name}`,
        variant: 'success',
      });
      navigate(redirectTo, { replace: true });
    } catch (err) {
      if (err instanceof ApiClientError) {
        setApiError(err.message);
      } else {
        setApiError('Unable to reach server. Please check your connection and try again.');
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <ResponsiveContainer className="py-8 sm:py-12">
      <div className="mx-auto max-w-md">
        <Card className="p-5 sm:p-7 space-y-6">
          <div className="space-y-1.5">
            <h1 className="font-display text-xl sm:text-2xl font-bold text-text-primary">
              Sign in to Krikbuzz Live
            </h1>
            <p className="text-xs sm:text-sm text-text-secondary">
              Access live predictions, fan chat, and match Q&amp;A.
            </p>
          </div>

          {apiError && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-accent-live/10 border border-accent-live/30 text-xs text-accent-live"
            >
              {apiError}
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="login-email" className="block text-xs font-medium text-text-primary">
                Email address
              </label>
              <input
                id="login-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="fan@example.com"
                aria-invalid={Boolean(fieldErrors.email)}
                className="w-full h-11 px-3.5 rounded-xl bg-bg-primary border border-border-subtle text-sm text-text-primary placeholder:text-text-muted focus:border-accent-cyan focus:outline-none"
              />
              {fieldErrors.email && (
                <p className="text-xs text-accent-live">{fieldErrors.email}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="login-password"
                className="block text-xs font-medium text-text-primary"
              >
                Password
              </label>
              <div className="relative">
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  aria-invalid={Boolean(fieldErrors.password)}
                  className="w-full h-11 pl-3.5 pr-10 rounded-xl bg-bg-primary border border-border-subtle text-sm text-text-primary placeholder:text-text-muted focus:border-accent-cyan focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-text-muted hover:text-text-primary"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
              {fieldErrors.password && (
                <p className="text-xs text-accent-live">{fieldErrors.password}</p>
              )}
            </div>

            <Button type="submit" variant="primary" size="lg" disabled={isSubmitting} className="w-full">
              <LogIn className="h-4 w-4" aria-hidden="true" />
              <span>{isSubmitting ? 'Signing in...' : 'Sign In'}</span>
            </Button>
          </form>

          <p className="text-center text-xs text-text-secondary">
            New to Krikbuzz Live?{' '}
            <Link to="/signup" className="text-accent-cyan font-medium hover:underline">
              Create a fan account
            </Link>
          </p>
        </Card>
      </div>
    </ResponsiveContainer>
  );
}

