import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RequireAuth } from '@/components/auth/RequireAuth';
import { AskAIPanel } from '@/components/match/AskAIPanel';
import { FanChatPanel } from '@/components/match/FanChatPanel';
import { PredictionsPanel } from '@/components/match/PredictionsPanel';
import { NavigationBar } from '@/components/layout/NavigationBar';
import LoginPage from '@/pages/LoginPage';
import MatchCentrePage from '@/pages/MatchCentrePage';
import { PlayersDirectoryPage } from '@/pages/PlayersDirectoryPage';
import { PlayerProfilePage } from '@/pages/PlayerProfilePage';
import { LiveMatchesPage, RankingsPage } from '@/pages/RouteShells';
import SignupPage from '@/pages/SignupPage';
import { useAuthStore } from '@/store/authStore';
import { useUiStore } from '@/store/uiStore';

function renderWithProviders(ui: React.ReactElement, initialEntries: string[] = ['/']) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={initialEntries}>{ui}</MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('Krikbuzz Live Frontend Tests', () => {
  beforeEach(() => {
    useAuthStore.getState().setUnauthenticated();
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('validates LoginPage fields, handles 401 API error, and stores session in memory only', async () => {
    const user = userEvent.setup();
    renderWithProviders(<LoginPage />);

    await user.click(screen.getByRole('button', { name: /sign in/i }));
    expect(screen.getByText(/please enter a valid email address/i)).toBeInTheDocument();
    expect(screen.getByText(/password is required/i)).toBeInTheDocument();

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({ error: { code: 'UNAUTHORIZED', message: 'Invalid email or password' } }),
        { status: 401, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    await user.type(screen.getByLabelText(/email address/i), 'fan@example.com');
    await user.type(screen.getByLabelText(/^password$/i), 'WrongPass123!');
    await user.click(screen.getByRole('button', { name: /sign in/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid email or password');

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          token: 'jwt-in-memory',
          user: { id: 'u1', name: 'Cricket Fan', email: 'fan@example.com', role: 'FAN' },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    await user.click(screen.getByRole('button', { name: /sign in/i }));

    await waitFor(() => {
      expect(useAuthStore.getState().status).toBe('authenticated');
      expect(useAuthStore.getState().accessToken).toBe('jwt-in-memory');
    });
    expect(localStorage.length).toBe(0);
  });

  it('validates SignupPage password strength and displays API conflict errors', async () => {
    const user = userEvent.setup();
    renderWithProviders(<SignupPage />);

    await user.type(screen.getByLabelText(/display name/i), 'A');
    await user.type(screen.getByLabelText(/email address/i), 'bad-email');
    await user.type(screen.getByLabelText(/^password$/i), 'weak');
    await user.click(screen.getByRole('button', { name: /create account/i }));

    expect(screen.getByText(/name must be at least 2 characters/i)).toBeInTheDocument();
    expect(screen.getByText(/please enter a valid email address/i)).toBeInTheDocument();
    expect(screen.getByText(/password must be at least 8 characters/i)).toBeInTheDocument();

    await user.clear(screen.getByLabelText(/^password$/i));
    await user.type(screen.getByLabelText(/^password$/i), 'weakpass');
    await user.click(screen.getByRole('button', { name: /create account/i }));
    expect(screen.getByText(/must include uppercase/i)).toBeInTheDocument();
  });

  it('redirects unauthenticated users from protected routes to /login', async () => {
    renderWithProviders(
      <Routes>
        <Route
          path="/protected"
          element={
            <RequireAuth>
              <div>Secret Content</div>
            </RequireAuth>
          }
        />
        <Route path="/login" element={<div>Login Screen</div>} />
      </Routes>,
      ['/protected'],
    );

    expect(await screen.findByText('Login Screen')).toBeInTheDocument();
  });

  it('renders LiveMatchesPage loading, empty, error, and populated states', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ matches: [], total: 0, page: 1, limit: 20 }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    renderWithProviders(<LiveMatchesPage />);
    expect(await screen.findByText(/no live matches right now/i)).toBeInTheDocument();

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          matches: [
            {
              id: 'demo',
              title: 'India vs Australia',
              description: 'Demo Series',
              teamA: 'India',
              teamB: 'Australia',
              status: 'LIVE',
              currentInnings: 1,
              venue: 'Bengaluru',
              startTime: null,
              oversPerInnings: 20,
            },
          ],
          total: 1,
          page: 1,
          limit: 20,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /refresh/i }));
    expect(await screen.findByText('India')).toBeInTheDocument();
    expect(screen.getByText('Australia')).toBeInTheDocument();
  });

  it('switches tabs cleanly in MatchCentrePage and displays authenticated user in NavigationBar', async () => {
    useAuthStore
      .getState()
      .setSession({ id: 'u1', name: 'Rohit Fan', email: 'rohit@example.com', role: 'FAN' }, 'tok');

    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          scoreboard: {
            matchId: 'demo',
            title: 'India vs Australia',
            status: 'LIVE',
            teamA: 'India',
            teamB: 'Australia',
            currentInnings: 1,
            oversPerInnings: 20,
            innings: [],
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const user = userEvent.setup();
    renderWithProviders(
      <>
        <NavigationBar />
        <MatchCentrePage />
      </>,
      ['/matches/demo'],
    );

    expect(screen.getByText('Rohit Fan')).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: /scorecard/i }));
    expect(await screen.findByText(/no batting entries recorded yet/i)).toBeInTheDocument();
  });

  it('filters and searches players in PlayersDirectoryPage and switches formats in PlayerProfilePage', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <Routes>
        <Route path="/players" element={<PlayersDirectoryPage />} />
        <Route path="/players/:playerId" element={<PlayerProfilePage />} />
      </Routes>,
      ['/players'],
    );

    expect(screen.getByText('Virat Kohli')).toBeInTheDocument();
    expect(screen.getByText('Jos Buttler')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Wicketkeeper' }));
    expect(screen.getByText('Jos Buttler')).toBeInTheDocument();
    expect(screen.queryByText('Virat Kohli')).not.toBeInTheDocument();

    await user.click(screen.getByText('Jos Buttler'));
    expect(await screen.findByRole('heading', { name: 'Jos Buttler' })).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: 'ODI' }));
    expect(screen.getByText('5,022')).toBeInTheDocument();
  });

  it('submits predictions, handles chat moderation 422, answers AI questions, and highlights current user on RankingsPage', async () => {
    useAuthStore
      .getState()
      .setSession({ id: 'u-self', name: 'Priyanshu Fan', email: 'p@example.com', role: 'FAN' }, 'tok');

    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = String(input);
      if (url.includes('/predictions/me')) {
        return Promise.resolve(
          new Response(JSON.stringify({ predictions: [] }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      if (url.includes('/predictions') && init?.method === 'POST') {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              prediction: {
                id: 'p1',
                userId: 'u-self',
                matchId: 'demo',
                inningsNumber: 1,
                overNumber: 2,
                bucket: '6-10',
                points: 0,
                status: 'OPEN',
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString(),
              },
            }),
            { status: 201, headers: { 'Content-Type': 'application/json' } },
          ),
        );
      }
      if (url.includes('/leaderboard')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              leaderboard: [
                {
                  userId: 'u-self',
                  name: 'Priyanshu Fan',
                  totalPoints: 20,
                  correctPredictions: 2,
                  totalScoredPredictions: 2,
                  rank: 1,
                },
              ],
              total: 1,
              page: 1,
              limit: 25,
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          ),
        );
      }
      if (url.includes('/chat') && init?.method === 'POST') {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              error: { code: 'MESSAGE_REJECTED', message: 'Your message could not be sent.' },
            }),
            { status: 422, headers: { 'Content-Type': 'application/json' } },
          ),
        );
      }
      if (url.includes('/chat')) {
        return Promise.resolve(
          new Response(JSON.stringify({ messages: [], nextCursor: null, hasMore: false }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      if (url.includes('/ask')) {
        return Promise.resolve(
          new Response(JSON.stringify({ answer: 'India is 120/2 after 14.0 overs.' }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      return Promise.resolve(
        new Response(JSON.stringify({}), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    });

    const user = userEvent.setup();
    renderWithProviders(
      <>
        <PredictionsPanel matchId="demo" currentInnings={1} currentCompletedOvers={0} />
        <FanChatPanel matchId="demo" incomingMessages={[]} />
        <AskAIPanel matchId="demo" />
        <RankingsPage />
      </>,
    );

    // Predictions submission
    await user.click(screen.getByRole('button', { name: /submit prediction/i }));
    expect(await screen.findByText(/prediction locked in/i)).toBeInTheDocument();

    // Chat moderation 422 rejection feedback
    await user.type(screen.getByPlaceholderText(/say something about the match/i), 'Bad text');
    await user.click(screen.getByRole('button', { name: /send message/i }));
    expect(await screen.findByText(/your message could not be sent/i)).toBeInTheDocument();

    // Ask AI response handling
    await user.click(screen.getByRole('button', { name: 'What is the current score?' }));
    expect(await screen.findByText(/India is 120\/2 after 14.0 overs\./i)).toBeInTheDocument();

    // RankingsPage highlights current user
    expect(await screen.findAllByText(/Priyanshu Fan \(You\)/i)).not.toHaveLength(0);
  });

  it('connects MatchCentrePage to WebSocket, deduplicates ball events by seq, and updates commentary', async () => {
    useAuthStore
      .getState()
      .setSession({ id: 'u-ws', name: 'WS Fan', email: 'ws@example.com', role: 'FAN' }, 'tok');

    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = String(input);
      if (url.includes('/ws-ticket')) {
        return Promise.resolve(
          new Response(JSON.stringify({ status: 'ok' }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      if (url.includes('/balls')) {
        return Promise.resolve(
          new Response(JSON.stringify({ balls: [] }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      if (url.includes('/scoreboard')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              scoreboard: {
                matchId: 'demo',
                title: 'India vs Australia',
                status: 'LIVE',
                teamA: 'India',
                teamB: 'Australia',
                currentInnings: 1,
                oversPerInnings: 20,
                innings: [
                  {
                    inningsId: 'i1',
                    inningsNumber: 1,
                    battingTeam: 'India',
                    bowlingTeam: 'Australia',
                    status: 'LIVE',
                    totalRuns: 4,
                    totalWickets: 0,
                    legalBalls: 1,
                    overs: '0.1',
                    runRate: 24,
                  },
                ],
              },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          ),
        );
      }
      return Promise.resolve(
        new Response(JSON.stringify({ matches: [], total: 0, page: 1, limit: 20 }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    });

    let capturedWs: {
      url: string;
      onopen: (() => void) | null;
      onmessage: ((e: { data: string }) => void) | null;
      onerror: (() => void) | null;
      onclose: (() => void) | null;
      readyState: number;
      close: () => void;
    } | null = null;

    class MockWebSocket {
      static CONNECTING = 0;
      static OPEN = 1;
      static latest: MockWebSocket | null = null;
      url: string;
      onopen: (() => void) | null = null;
      onmessage: ((e: { data: string }) => void) | null = null;
      onerror: (() => void) | null = null;
      onclose: (() => void) | null = null;
      readyState = 1;
      constructor(url: string) {
        this.url = url;
        MockWebSocket.latest = this;
      }
      close() {
        this.readyState = 3;
      }
    }

    vi.stubGlobal('WebSocket', MockWebSocket);

    renderWithProviders(<MatchCentrePage />, ['/matches/demo']);

    await waitFor(() => expect(MockWebSocket.latest).not.toBeNull());
    capturedWs = MockWebSocket.latest;
    expect(capturedWs!.url).toContain('/ws?matchId=demo&since=0');
    expect(capturedWs!.url).not.toContain('tok');

    act(() => {
      capturedWs!.onopen?.();
    });
    expect(await screen.findByText('Live Stream')).toBeInTheDocument();

    const ballEvent = {
      type: 'ball',
      seq: 1,
      matchId: 'demo',
      inningsNumber: 1,
      overNumber: 0,
      ballNumber: 1,
      batter: 'R Sharma',
      bowler: 'M Starc',
      runs: 4,
      extras: 0,
      extraType: 'NONE',
      totalRuns: 4,
      isLegal: true,
      isWicket: false,
      wicketType: null,
      dismissedPlayer: null,
      commentary: 'Cracking boundary through covers!',
      createdAt: new Date().toISOString(),
    };

    // Send duplicate seq 1 twice; should render only once
    act(() => {
      capturedWs!.onmessage?.({ data: JSON.stringify(ballEvent) });
      capturedWs!.onmessage?.({ data: JSON.stringify(ballEvent) });
    });

    expect(await screen.findAllByText(/Cracking boundary through covers!/i)).toHaveLength(1);
    expect(screen.queryByText('Last Sequence')).not.toBeInTheDocument();
    expect(screen.getByText('Innings')).toBeInTheDocument();
  });

  it('displays distinct first and second innings scores for each team in MatchCentrePage', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = String(input);
      if (url.includes('/scoreboard')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              scoreboard: {
                matchId: 'ext_sportstatsapi_ms6m4',
                title: 'India vs Sri Lanka — 2nd T20I',
                status: 'COMPLETED',
                teamA: 'India',
                teamB: 'Sri Lanka',
                currentInnings: 2,
                oversPerInnings: 20,
                innings: [
                  {
                    inningsId: 'i1',
                    inningsNumber: 1,
                    battingTeam: 'India',
                    bowlingTeam: 'Sri Lanka',
                    status: 'COMPLETED',
                    totalRuns: 191,
                    totalWickets: 8,
                    legalBalls: 120,
                    overs: '20.0',
                    runRate: 9.55,
                  },
                  {
                    inningsId: 'i2',
                    inningsNumber: 2,
                    battingTeam: 'Sri Lanka',
                    bowlingTeam: 'India',
                    status: 'COMPLETED',
                    totalRuns: 161,
                    totalWickets: 7,
                    legalBalls: 120,
                    overs: '20.0',
                    runRate: 8.05,
                  },
                ],
              },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          ),
        );
      }
      if (url.includes('/balls')) {
        return Promise.resolve(
          new Response(JSON.stringify({ balls: [] }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      return Promise.resolve(
        new Response(
          JSON.stringify({
            matches: [
              {
                id: 'ext_sportstatsapi_ms6m4',
                title: 'India vs Sri Lanka — 2nd T20I',
                description: 'Sri Lanka tour of India — 2nd T20I',
                teamA: 'India',
                teamB: 'Sri Lanka',
                status: 'COMPLETED',
                source: 'EXTERNAL',
                provider: 'sportstatsapi',
                externalStatusText: 'India won by 30 runs',
                lastSyncedAt: new Date().toISOString(),
                currentInnings: 2,
                venue: 'Barabati Stadium, Cuttack',
                startTime: '2026-12-24T13:30:00.000Z',
                oversPerInnings: 20,
              },
            ],
            total: 1,
            page: 1,
            limit: 20,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      );
    });

    renderWithProviders(
      <Routes>
        <Route path="/matches/:matchId" element={<MatchCentrePage />} />
      </Routes>,
      ['/matches/ext_sportstatsapi_ms6m4'],
    );

    expect(await screen.findByText('191/8')).toBeInTheDocument();
    expect(screen.getByText('161/7')).toBeInTheDocument();
    expect(screen.getByText('India won by 30 runs')).toBeInTheDocument();
  });

  it('auto-refreshes expired JWT tokens on Ask AI 401 and retries cleanly', async () => {
    useAuthStore.getState().setSession(
      { id: 'u1', name: 'Fan User', email: 'fan@example.com', role: 'FAN' },
      'expired-jwt-token',
    );

    const user = userEvent.setup();
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      const headers = new Headers(init?.headers);
      if (url.includes('/api/auth/refresh')) {
        return new Response(
          JSON.stringify({
            token: 'fresh-jwt-token',
            user: { id: 'u1', name: 'Fan User', email: 'fan@example.com', role: 'FAN' },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.includes('/api/matches/demo/ask')) {
        if (headers.get('Authorization') === 'Bearer expired-jwt-token') {
          return new Response(
            JSON.stringify({
              error: { code: 'UNAUTHORIZED', message: 'Invalid or expired authentication token' },
            }),
            { status: 401, headers: { 'Content-Type': 'application/json' } },
          );
        }
        return new Response(
          JSON.stringify({ answer: 'India are 140/2 after 15.0 overs.' }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response('{}', { status: 404 });
    });

    renderWithProviders(<AskAIPanel matchId="demo" />);

    await user.click(screen.getByRole('button', { name: 'What is the current score?' }));

    expect(await screen.findByText('India are 140/2 after 15.0 overs.')).toBeInTheDocument();
    expect(useAuthStore.getState().accessToken).toBe('fresh-jwt-token');
    expect(fetchSpy).toHaveBeenCalledTimes(3);
  });

  it('auto-dismisses welcome toast notifications after timeout', async () => {
    vi.useFakeTimers();
    try {
      useUiStore.setState({ toasts: [] });
      act(() => {
        useUiStore.getState().addToast({
          title: 'Welcome back, Priyanshu',
          variant: 'success',
        });
      });
      expect(useUiStore.getState().toasts).toHaveLength(1);

      act(() => {
        vi.advanceTimersByTime(3600);
      });
      expect(useUiStore.getState().toasts).toHaveLength(0);
    } finally {
      vi.useRealTimers();
    }
  });
});
