import { lazy, Suspense, useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MotionConfig } from 'framer-motion';
import { AppShell } from '@/components/layout/AppShell';
import { LoadingSkeleton } from '@/components/ui/LoadingSkeleton';
import { ResponsiveContainer } from '@/components/ui/ResponsiveContainer';
import { hasStoredSessionHint, refreshSession } from '@/services/authApi';

const HomePage = lazy(() => import('@/pages/HomePage'));
const MatchCentrePage = lazy(() => import('@/pages/MatchCentrePage'));
const PlayerProfilePage = lazy(() => import('@/pages/PlayerProfilePage'));
const LoginPage = lazy(() => import('@/pages/LoginPage'));
const SignupPage = lazy(() => import('@/pages/SignupPage'));

const LiveMatchesPage = lazy(() =>
  import('@/pages/RouteShells').then((m) => ({ default: m.LiveMatchesPage })),
);
const UpcomingMatchesPage = lazy(() =>
  import('@/pages/RouteShells').then((m) => ({ default: m.UpcomingMatchesPage })),
);
const PlayersDirectoryPage = lazy(() => import('@/pages/PlayersDirectoryPage'));
const NewsPage = lazy(() => import('@/pages/NewsPage'));
const VenuesPage = lazy(() =>
  import('@/pages/RouteShells').then((m) => ({ default: m.VenuesPage })),
);
const RankingsPage = lazy(() =>
  import('@/pages/RouteShells').then((m) => ({ default: m.RankingsPage })),
);

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

function PageFallback() {
  return (
    <ResponsiveContainer className="py-8 space-y-4">
      <LoadingSkeleton className="h-12 w-64" />
      <LoadingSkeleton className="h-56 w-full" />
    </ResponsiveContainer>
  );
}

function AuthBootstrap() {
  useEffect(() => {
    if (hasStoredSessionHint()) {
      void refreshSession();
    }
  }, []);
  return null;
}

export function App() {
  return (
    <MotionConfig reducedMotion="user">
      <QueryClientProvider client={queryClient}>
        <AuthBootstrap />
        <BrowserRouter>
          <AppShell>
            <Suspense fallback={<PageFallback />}>
              <Routes>
                <Route path="/" element={<HomePage />} />
                <Route path="/live" element={<LiveMatchesPage />} />
                <Route path="/matches/:matchId" element={<MatchCentrePage />} />
                <Route path="/upcoming" element={<UpcomingMatchesPage />} />
                <Route path="/players" element={<PlayersDirectoryPage />} />
                <Route path="/news" element={<NewsPage />} />
                <Route path="/players/:playerId" element={<PlayerProfilePage />} />
                <Route path="/venues" element={<VenuesPage />} />
                <Route path="/rankings" element={<RankingsPage />} />
                <Route path="/login" element={<LoginPage />} />
                <Route path="/signup" element={<SignupPage />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </Suspense>
          </AppShell>
        </BrowserRouter>
      </QueryClientProvider>
    </MotionConfig>
  );
}

export default App;
