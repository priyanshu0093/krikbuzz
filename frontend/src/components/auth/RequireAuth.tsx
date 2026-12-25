import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { LoadingSkeleton } from '@/components/ui/LoadingSkeleton';
import { ResponsiveContainer } from '@/components/ui/ResponsiveContainer';
import { useAuthStore } from '@/store/authStore';

export function RequireAuth({ children }: { children: ReactNode }) {
  const status = useAuthStore((s) => s.status);
  const location = useLocation();

  if (status === 'loading') {
    return (
      <ResponsiveContainer className="py-8">
        <LoadingSkeleton className="h-48 w-full max-w-xl mx-auto" />
      </ResponsiveContainer>
    );
  }

  if (status !== 'authenticated') {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  return <>{children}</>;
}

