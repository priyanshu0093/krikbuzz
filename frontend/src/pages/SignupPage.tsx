import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, UserPlus } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ResponsiveContainer } from '@/components/ui/ResponsiveContainer';
import { ApiClientError } from '@/services/apiClient';
import { signup } from '@/services/authApi';
import { useUiStore } from '@/store/uiStore';
import { signupFormSchema } from '@/validation/authValidation';

export default function SignupPage() {
  const navigate = useNavigate();
  const addToast = useUiStore((s) => s.addToast);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<{
    name?: string;
    email?: string;
    password?: string;
  }>({});
  const [apiError, setApiError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (isSubmitting) return;

    setApiError(null);
    const parsed = signupFormSchema.safeParse({ name, email, password });
    if (!parsed.success) {
      const nextErrors: { name?: string; email?: string; password?: string } = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0];
        if (key === 'name' && !nextErrors.name) nextErrors.name = issue.message;
        if (key === 'email' && !nextErrors.email) nextErrors.email = issue.message;
        if (key === 'password' && !nextErrors.password) nextErrors.password = issue.message;
      }
      setFieldErrors(nextErrors);
      return;
    }

    setFieldErrors({});
    setIsSubmitting(true);

    try {
      const res = await signup(parsed.data);
      addToast({
        title: `Welcome to Krikbuzz Live, ${res.user.name}!`,
        variant: 'success',
      });
      navigate('/', { replace: true });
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
              Create your Fan Account
            </h1>
            <p className="text-xs sm:text-sm text-text-secondary">
              Join live cricket matches, predict overs, and climb the leaderboard.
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
              <label htmlFor="signup-name" className="block text-xs font-medium text-text-primary">
                Display name
              </label>
              <input
                id="signup-name"
                type="text"
                autoComplete="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Cricket Fan"
                aria-invalid={Boolean(fieldErrors.name)}
                className="w-full h-11 px-3.5 rounded-xl bg-bg-primary border border-border-subtle text-sm text-text-primary placeholder:text-text-muted focus:border-accent-cyan focus:outline-none"
              />
              {fieldErrors.name && (
                <p className="text-xs text-accent-live">{fieldErrors.name}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <label htmlFor="signup-email" className="block text-xs font-medium text-text-primary">
                Email address
              </label>
              <input
                id="signup-email"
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
                htmlFor="signup-password"
                className="block text-xs font-medium text-text-primary"
              >
                Password
              </label>
              <div className="relative">
                <input
                  id="signup-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Min 8 chars, upper/lower/number/symbol"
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
              <UserPlus className="h-4 w-4" aria-hidden="true" />
              <span>{isSubmitting ? 'Creating account...' : 'Create Account'}</span>
            </Button>
          </form>

          <p className="text-center text-xs text-text-secondary">
            Already have an account?{' '}
            <Link to="/login" className="text-accent-cyan font-medium hover:underline">
              Sign in
            </Link>
          </p>
        </Card>
      </div>
    </ResponsiveContainer>
  );
}

