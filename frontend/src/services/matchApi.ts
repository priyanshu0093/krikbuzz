import { apiFetch } from './apiClient';

export interface BackendMatchInningsSummaryDto {
  inningsNumber: number;
  battingTeam: string;
  totalRuns: number;
  totalWickets: number;
  legalBalls: number;
  status: string;
}

export interface BackendMatchDto {
  id: string;
  title: string;
  description: string | null;
  teamA: string;
  teamB: string;
  teamAPlayers?: string[] | null;
  teamBPlayers?: string[] | null;
  status: 'SCHEDULED' | 'LIVE' | 'COMPLETED';
  source?: 'SIMULATOR' | 'EXTERNAL';
  provider?: string | null;
  externalStatusText?: string | null;
  lastSyncedAt?: string | null;
  currentInnings: number;
  venue: string | null;
  startTime: string | null;
  oversPerInnings: number;
  innings?: BackendMatchInningsSummaryDto[];
}

export interface BackendMatchesResponse {
  matches: BackendMatchDto[];
  total: number;
  page: number;
  limit: number;
}

export interface BackendBatterScoreDto {
  batter: string;
  runs: number;
  ballsFaced: number;
  fours: number;
  sixes: number;
  strikeRate: number;
  isOut: boolean;
  dismissal?: string | null;
}

export interface BackendBowlerScoreDto {
  bowler: string;
  legalBalls: number;
  overs: string;
  runsConceded: number;
  wickets: number;
  economyRate: number;
}

export interface BackendExtrasScoreDto {
  total: number;
  wides: number;
  noBalls: number;
  byes: number;
  legByes: number;
  penalty: number;
}

export interface BackendInningsScoreboardDto {
  inningsId: string;
  inningsNumber: number;
  battingTeam: string;
  bowlingTeam: string;
  status: string;
  totalRuns: number;
  totalWickets: number;
  legalBalls: number;
  overs: string;
  runRate: number;
  extras?: BackendExtrasScoreDto;
  batters?: BackendBatterScoreDto[];
  bowlers?: BackendBowlerScoreDto[];
}

export interface BackendScoreboardDto {
  matchId: string;
  title: string;
  status: string;
  teamA: string;
  teamB: string;
  currentInnings: number;
  oversPerInnings: number;
  innings: BackendInningsScoreboardDto[];
}

export interface BackendLeaderboardEntry {
  userId: string;
  name: string;
  totalPoints: number;
  correctPredictions: number;
  totalScoredPredictions: number;
  rank: number;
}

export interface BackendLeaderboardResponse {
  leaderboard: BackendLeaderboardEntry[];
  total: number;
  page: number;
  limit: number;
}

export type PredictionBucket = '0-5' | '6-10' | '11+';
export type PredictionStatus = 'OPEN' | 'LOCKED' | 'SCORED';

export interface BackendBallDto {
  seq: number;
  matchId: string;
  inningsId?: string;
  inningsNumber: number;
  overNumber: number;
  ballNumber: number;
  batter: string;
  nonStriker?: string | null;
  bowler: string;
  runs: number;
  extras: number;
  extraType: string;
  totalRuns: number;
  isLegal: boolean;
  isWicket: boolean;
  wicketType: string | null;
  dismissedPlayer: string | null;
  commentary: string | null;
  createdAt: string;
}

export interface CricketNewsArticleDto {
  id: string;
  title: string;
  summary: string;
  url: string;
  publishedAt: string;
  imageUrl: string | null;
  source: string;
}

export interface CricketNewsResponse {
  articles: CricketNewsArticleDto[];
  updatedAt: string;
  source: string;
}

export async function fetchCricketNews(): Promise<CricketNewsResponse> {
  return apiFetch<CricketNewsResponse>('/api/news');
}

export interface BackendPredictionDto {
  id: string;
  userId: string;
  matchId: string;
  inningsNumber: number;
  overNumber: number;
  bucket: PredictionBucket;
  points: number;
  status: PredictionStatus;
  createdAt: string;
  updatedAt: string;
}

export interface BackendChatMessageDto {
  id: string;
  matchId: string;
  user: {
    id: string;
    name: string;
  };
  text: string;
  createdAt: string;
}

export interface BackendChatHistoryResponse {
  messages: BackendChatMessageDto[];
  nextCursor: string | null;
  hasMore: boolean;
}

export interface FetchMatchesParams {
  status?: 'SCHEDULED' | 'LIVE' | 'COMPLETED';
  team?: string;
  page?: number;
  limit?: number;
}

export async function fetchHealth(): Promise<{ status: string }> {
  return apiFetch<{ status: string }>('/api/health');
}

const IS_TEST_ENV = import.meta.env.MODE === 'test';

export function readCachedMatches(keySuffix = 'all'): BackendMatchesResponse | undefined {
  if (IS_TEST_ENV || typeof window === 'undefined') return undefined;
  try {
    const raw = window.localStorage.getItem(`krikbuzz_cache_matches_${keySuffix}`);
    return raw ? (JSON.parse(raw) as BackendMatchesResponse) : undefined;
  } catch {
    return undefined;
  }
}

function writeCachedMatches(keySuffix: string, data: BackendMatchesResponse): void {
  if (IS_TEST_ENV || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`krikbuzz_cache_matches_${keySuffix}`, JSON.stringify(data));
  } catch {
    // Ignore storage quota errors
  }
}

export async function fetchMatches(
  params: FetchMatchesParams = {},
): Promise<BackendMatchesResponse> {
  const search = new URLSearchParams();
  if (params.status) search.set('status', params.status);
  if (params.team) search.set('team', params.team);
  if (params.page) search.set('page', String(params.page));
  if (params.limit) search.set('limit', String(params.limit));

  const qs = search.toString();
  const data = await apiFetch<BackendMatchesResponse>(`/api/matches${qs ? `?${qs}` : ''}`);
  if (!params.team && (!params.page || params.page === 1)) {
    writeCachedMatches(params.status ?? 'all', data);
  }
  return data;
}

export function readCachedScoreboard(
  matchId: string,
): { scoreboard: BackendScoreboardDto } | undefined {
  if (IS_TEST_ENV || typeof window === 'undefined' || !matchId) return undefined;
  try {
    const raw = window.localStorage.getItem(`krikbuzz_offline_scoreboard_${matchId}`);
    if (!raw) return undefined;
    const scoreboard = JSON.parse(raw) as BackendScoreboardDto;
    return scoreboard && scoreboard.matchId ? { scoreboard } : undefined;
  } catch {
    return undefined;
  }
}

export function readCachedBalls(matchId: string): { balls: BackendBallDto[] } | undefined {
  if (IS_TEST_ENV || typeof window === 'undefined' || !matchId) return undefined;
  try {
    const raw = window.localStorage.getItem(`krikbuzz_offline_balls_${matchId}`);
    if (!raw) return undefined;
    const balls = JSON.parse(raw) as BackendBallDto[];
    return Array.isArray(balls) ? { balls } : undefined;
  } catch {
    return undefined;
  }
}

export async function fetchMatchScoreboard(
  matchId: string,
): Promise<{ scoreboard: BackendScoreboardDto }> {
  const data = await apiFetch<{ scoreboard: BackendScoreboardDto }>(
    `/api/matches/${matchId}/scoreboard`,
  );
  if (!IS_TEST_ENV && typeof window !== 'undefined' && data.scoreboard) {
    try {
      window.localStorage.setItem(
        `krikbuzz_offline_scoreboard_${matchId}`,
        JSON.stringify(data.scoreboard),
      );
    } catch {
      // Ignore storage quota errors
    }
  }
  return data;
}

export async function fetchMatchLeaderboard(
  matchId: string,
  page = 1,
  limit = 10,
): Promise<BackendLeaderboardResponse> {
  return apiFetch<BackendLeaderboardResponse>(
    `/api/matches/${matchId}/leaderboard?page=${page}&limit=${limit}`,
  );
}

export async function fetchMatchBalls(
  matchId: string,
  since = 0,
): Promise<{ balls: BackendBallDto[] }> {
  const data = await apiFetch<{ balls: BackendBallDto[] }>(
    `/api/matches/${matchId}/balls?since=${since}`,
  );
  if (!IS_TEST_ENV && typeof window !== 'undefined' && since === 0 && Array.isArray(data.balls)) {
    try {
      window.localStorage.setItem(
        `krikbuzz_offline_balls_${matchId}`,
        JSON.stringify(data.balls.slice(-200)),
      );
    } catch {
      // Ignore storage quota errors
    }
  }
  return data;
}

export async function fetchMyPredictions(
  matchId: string,
): Promise<{ predictions: BackendPredictionDto[] }> {
  return apiFetch<{ predictions: BackendPredictionDto[] }>(
    `/api/matches/${matchId}/predictions/me`,
  );
}

export async function submitPrediction(
  matchId: string,
  payload: { innings: number; over: number; bucket: PredictionBucket },
): Promise<{ prediction: BackendPredictionDto }> {
  return apiFetch<{ prediction: BackendPredictionDto }>(
    `/api/matches/${matchId}/predictions`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
  );
}

export async function fetchChatHistory(
  matchId: string,
  cursor?: string,
  limit = 50,
): Promise<BackendChatHistoryResponse> {
  const qs = new URLSearchParams({ limit: String(limit) });
  if (cursor) qs.set('cursor', cursor);
  return apiFetch<BackendChatHistoryResponse>(`/api/matches/${matchId}/chat?${qs.toString()}`);
}

export async function sendChatMessage(
  matchId: string,
  text: string,
): Promise<{ message: BackendChatMessageDto }> {
  return apiFetch<{ message: BackendChatMessageDto }>(`/api/matches/${matchId}/chat`, {
    method: 'POST',
    body: JSON.stringify({ text }),
  });
}

export async function askMatchQuestion(
  matchId: string,
  question: string,
): Promise<{ answer: string }> {
  return apiFetch<{ answer: string }>(`/api/matches/${matchId}/ask`, {
    method: 'POST',
    body: JSON.stringify({ question }),
  });
}

export async function requestWsTicket(): Promise<{ status: string }> {
  return apiFetch<{ status: string }>('/api/auth/ws-ticket', {
    method: 'POST',
  });
}

export interface InningsSummaryDto {
  inningsNumber: number;
  summary: string;
  highlights: string[];
}

export async function fetchInningsSummary(
  matchId: string,
  inningsNumber: number,
): Promise<{ summary: InningsSummaryDto }> {
  return apiFetch<{ summary: InningsSummaryDto }>(
    `/api/matches/${matchId}/innings/${inningsNumber}/summary`,
  );
}
