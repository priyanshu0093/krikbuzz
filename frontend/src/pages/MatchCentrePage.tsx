import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Bell, BellOff, MapPin, Sparkles, Wifi } from 'lucide-react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { TeamLogo } from '@/components/cricket/TeamLogo';
import { AskAIPanel } from '@/components/match/AskAIPanel';
import { FanChatPanel } from '@/components/match/FanChatPanel';
import { PartnershipCard } from '@/components/match/PartnershipCard';
import { PitchConditionsCard } from '@/components/match/PitchConditionsCard';
import { PlayerComparisonCard } from '@/components/match/PlayerComparisonCard';
import { PredictionsPanel } from '@/components/match/PredictionsPanel';
import { WinProbabilityAndWormCard } from '@/components/match/WinProbabilityAndWormCard';
import { LoadingSkeleton } from '@/components/ui/LoadingSkeleton';
import { ResponsiveContainer } from '@/components/ui/ResponsiveContainer';
import { EmptyState } from '@/components/ui/States';
import { DEMO_SQUADS } from '@/data/demoShowcase';
import { useMatchWebSocket } from '@/hooks/useMatchWebSocket';
import { useWicketNotifications } from '@/hooks/useWicketNotifications';
import {
  fetchInningsSummary,
  fetchMatchBalls,
  fetchMatches,
  fetchMatchScoreboard,
  readCachedBalls,
  readCachedMatches,
  readCachedScoreboard,
  type BackendBallDto,
  type BackendChatMessageDto,
  type BackendInningsScoreboardDto,
} from '@/services/matchApi';
import { useAuthStore } from '@/store/authStore';

type MatchTab =
  | 'overview'
  | 'info'
  | 'scorecard'
  | 'commentary'
  | 'predictions'
  | 'chat'
  | 'ask'
  | 'squads'
  | 'stats';
type CommentaryFilter = 'all' | 'boundaries' | 'wickets' | 'ai';

const TABS: { id: MatchTab; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'info', label: 'Info' },
  { id: 'scorecard', label: 'Scorecard' },
  { id: 'commentary', label: 'Commentary' },
  { id: 'predictions', label: 'Predictions' },
  { id: 'chat', label: 'Chat' },
  { id: 'ask', label: 'Ask AI' },
  { id: 'squads', label: 'Squads' },
  { id: 'stats', label: 'Stats' },
];

const COMMENTARY_FILTERS: { id: CommentaryFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'boundaries', label: 'Boundaries' },
  { id: 'wickets', label: 'Wickets' },
  { id: 'ai', label: 'AI Highlights' },
];

function toShortName(name: string): string {
  const words = name.trim().split(/\s+/);
  if (words.length === 1) return name.slice(0, 3).toUpperCase();
  return words
    .map((w) => w[0] ?? '')
    .join('')
    .slice(0, 3)
    .toUpperCase();
}

function formatBallBadge(ball: BackendBallDto): {
  label: string;
  kind: 'boundary' | 'wicket' | 'extra' | 'normal';
} {
  if (ball.isWicket) return { label: 'W', kind: 'wicket' };
  if (ball.extraType && ball.extraType !== 'NONE') {
    const suffix = ball.extraType === 'WIDE' ? 'wd' : ball.extraType === 'NO_BALL' ? 'nb' : 'b';
    return { label: `${ball.totalRuns}${suffix}`, kind: 'extra' };
  }
  if (ball.runs === 4 || ball.runs === 6) return { label: String(ball.runs), kind: 'boundary' };
  return { label: String(ball.totalRuns), kind: 'normal' };
}

function computeInningsScorecard(
  inn: Pick<
    BackendInningsScoreboardDto,
    'inningsNumber' | 'battingTeam' | 'extras' | 'batters' | 'bowlers'
  >,
  allBalls: BackendBallDto[],
  teamAName: string,
  teamAPlayers?: string[] | null,
  teamBPlayers?: string[] | null,
) {
  const inningsNumber = inn.inningsNumber;
  const battingTeamName = inn.battingTeam;
  const batters = new Map<
    string,
    { name: string; r: number; b: number; fours: number; sixes: number; out: string }
  >();
  const bowlers = new Map<
    string,
    {
      name: string;
      legalBalls: number;
      maidens: number;
      runs: number;
      wickets: number;
      nb: number;
      wd: number;
    }
  >();
  const overTracker = new Map<string, { legalBalls: number; runs: number }>();
  const extras = {
    total: inn.extras?.total ?? 0,
    b: inn.extras?.byes ?? 0,
    lb: inn.extras?.legByes ?? 0,
    w: inn.extras?.wides ?? 0,
    nb: inn.extras?.noBalls ?? 0,
  };

  const inningsBalls = allBalls.filter((ball) => ball.inningsNumber === inningsNumber);

  // Seed from authoritative backend scoreboard summary when available
  if (inn.batters && inn.batters.length > 0) {
    for (const b of inn.batters) {
      batters.set(b.batter, {
        name: b.batter,
        r: b.runs,
        b: b.ballsFaced,
        fours: b.fours,
        sixes: b.sixes,
        out: b.isOut ? (b.dismissal ? b.dismissal.toLowerCase().replace('_', ' ') : 'out') : 'not out',
      });
    }
  }

  if (inn.bowlers && inn.bowlers.length > 0) {
    for (const bw of inn.bowlers) {
      bowlers.set(bw.bowler, {
        name: bw.bowler,
        legalBalls: bw.legalBalls,
        maidens: 0,
        runs: bw.runsConceded,
        wickets: bw.wickets,
        nb: 0,
        wd: 0,
      });
    }
  }

  const hasBackendBatters = Boolean(inn.batters && inn.batters.length > 0);
  const hasBackendBowlers = Boolean(inn.bowlers && inn.bowlers.length > 0);
  const hasBackendExtras = Boolean(inn.extras);

  for (const ball of inningsBalls) {
    if (!hasBackendBatters) {
      const bat = batters.get(ball.batter) ?? {
        name: ball.batter,
        r: 0,
        b: 0,
        fours: 0,
        sixes: 0,
        out: 'not out',
      };
      bat.r += ball.runs;
      if (ball.isLegal || ball.extraType === 'NO_BALL') {
        bat.b += 1;
      }
      if (ball.runs === 4) bat.fours += 1;
      if (ball.runs === 6) bat.sixes += 1;
      if (ball.isWicket && ball.dismissedPlayer === ball.batter) {
        bat.out = ball.wicketType
          ? `${ball.wicketType.toLowerCase().replace('_', ' ')} b ${ball.bowler}`
          : `b ${ball.bowler}`;
      }
      batters.set(ball.batter, bat);
    } else if (ball.isWicket && ball.dismissedPlayer === ball.batter) {
      const existingBat = batters.get(ball.batter);
      if (existingBat) {
        existingBat.out = ball.wicketType
          ? `${ball.wicketType.toLowerCase().replace('_', ' ')} b ${ball.bowler}`
          : `b ${ball.bowler}`;
      }
    }

    if (!hasBackendExtras && ball.extras > 0) {
      extras.total += ball.extras;
      if (ball.extraType === 'BYE') extras.b += ball.extras;
      else if (ball.extraType === 'LEG_BYE') extras.lb += ball.extras;
      else if (ball.extraType === 'WIDE') extras.w += ball.extras;
      else if (ball.extraType === 'NO_BALL') extras.nb += ball.extras;
    }

    const bowl = bowlers.get(ball.bowler) ?? {
      name: ball.bowler,
      legalBalls: 0,
      maidens: 0,
      runs: 0,
      wickets: 0,
      nb: 0,
      wd: 0,
    };
    if (!hasBackendBowlers) {
      if (ball.isLegal) bowl.legalBalls += 1;
      bowl.runs += ball.totalRuns;
      if (ball.isWicket && ball.wicketType !== 'RUN_OUT') bowl.wickets += 1;
    }
    if (ball.extraType === 'NO_BALL') bowl.nb += 1;
    if (ball.extraType === 'WIDE') bowl.wd += 1;
    bowlers.set(ball.bowler, bowl);

    const overKey = `${ball.bowler}::${ball.overNumber}`;
    const overEntry = overTracker.get(overKey) ?? { legalBalls: 0, runs: 0 };
    if (ball.isLegal) overEntry.legalBalls += 1;
    overEntry.runs += ball.totalRuns;
    overTracker.set(overKey, overEntry);
  }

  const latestInningsBall = inningsBalls.at(-1);
  if (latestInningsBall?.nonStriker && !batters.has(latestInningsBall.nonStriker)) {
    batters.set(latestInningsBall.nonStriker, {
      name: latestInningsBall.nonStriker,
      r: 0,
      b: 0,
      fours: 0,
      sixes: 0,
      out: 'not out',
    });
  }

  for (const [overKey, overEntry] of overTracker.entries()) {
    if (overEntry.legalBalls >= 6 && overEntry.runs === 0) {
      const bowlerName = overKey.split('::')[0]!;
      const bowl = bowlers.get(bowlerName);
      if (bowl) bowl.maidens += 1;
    }
  }

  const isTeamABatting = battingTeamName === teamAName;
  const squadPlayers = isTeamABatting
    ? (teamAPlayers?.length ? teamAPlayers : DEMO_SQUADS.teamA.players.map((p) => p.name))
    : (teamBPlayers?.length ? teamBPlayers : DEMO_SQUADS.teamB.players.map((p) => p.name));

  const remainingBatters = squadPlayers.filter((name) => !batters.has(name));

  return {
    batterStats: Array.from(batters.values()),
    bowlerStats: Array.from(bowlers.values()),
    extrasBreakdown: extras,
    didNotBat: remainingBatters,
  };
}

export function MatchCentrePage() {
  const { matchId = 'demo' } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const initialTabParam = searchParams.get('tab') as MatchTab | null;

  const [activeTab, setActiveTab] = useState<MatchTab>(
    initialTabParam && TABS.some((t) => t.id === initialTabParam) ? initialTabParam : 'overview',
  );
  const [activeSquadTeam, setActiveSquadTeam] = useState<'teamA' | 'teamB'>('teamA');
  const [commentaryFilter, setCommentaryFilter] = useState<CommentaryFilter>('all');

  const [liveBalls, setLiveBalls] = useState<BackendBallDto[]>([]);
  const [aiCommentaryMap, setAiCommentaryMap] = useState<Record<number, string>>({});
  const [incomingChat, setIncomingChat] = useState<BackendChatMessageDto[]>([]);
  const [isWsConnected, setIsWsConnected] = useState(false);
  const [isOffline, setIsOffline] = useState<boolean>(
    () => typeof navigator !== 'undefined' && navigator.onLine === false,
  );
  const authStatus = useAuthStore((s) => s.status);

  useEffect(() => {
    const handleOnline = () => setIsOffline(false);
    const handleOffline = () => setIsOffline(true);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const cachedScoreboardInitial = readCachedScoreboard(matchId);
  const scoreboardQuery = useQuery({
    queryKey: ['match', matchId, 'scoreboard'],
    queryFn: () => fetchMatchScoreboard(matchId),
    ...(cachedScoreboardInitial
      ? { initialData: cachedScoreboardInitial, initialDataUpdatedAt: 0 }
      : {}),
    retry: 1,
    staleTime: 1_500,
    refetchInterval: isWsConnected ? false : 3_000,
    refetchIntervalInBackground: false,
  });

  const matchesQuery = useQuery({
    queryKey: ['matches', 'lookup'],
    queryFn: () => fetchMatches({ limit: 20 }),
    initialData: readCachedMatches('all'),
    initialDataUpdatedAt: 0,
    retry: 1,
    staleTime: 5_000,
    refetchInterval: 15_000,
    refetchIntervalInBackground: false,
  });

  const cachedBallsInitial = readCachedBalls(matchId);
  const ballsQuery = useQuery({
    queryKey: ['match', matchId, 'balls'],
    queryFn: () => fetchMatchBalls(matchId, 0),
    ...(cachedBallsInitial ? { initialData: cachedBallsInitial, initialDataUpdatedAt: 0 } : {}),
    retry: 1,
    staleTime: 10_000,
    refetchInterval: false,
    refetchIntervalInBackground: false,
  });

  // Merge persisted balls + live WS balls deduplicated by seq, resolving inningsNumber via inningsId
  const inningsListForBallMap = scoreboardQuery.data?.scoreboard?.innings;
  const allBalls = useMemo(() => {
    const inningsNumberById = new Map<string, number>();
    for (const inn of inningsListForBallMap ?? []) {
      inningsNumberById.set(inn.inningsId, inn.inningsNumber);
    }
    const normalizeBall = (b: BackendBallDto): BackendBallDto => ({
      ...b,
      inningsNumber:
        b.inningsNumber ?? (b.inningsId ? inningsNumberById.get(b.inningsId) : undefined) ?? 1,
    });

    const map = new Map<number, BackendBallDto>();
    for (const b of ballsQuery.data?.balls ?? []) {
      map.set(b.seq, normalizeBall(b));
    }
    for (const b of liveBalls) {
      map.set(b.seq, normalizeBall(b));
    }
    return Array.from(map.values()).sort((a, b) => a.seq - b.seq);
  }, [ballsQuery.data?.balls, inningsListForBallMap, liveBalls]);

  const highestPersistedSeq = allBalls.length > 0 ? (allBalls[allBalls.length - 1]?.seq ?? 0) : 0;
  const highestSeqRef = useRef(highestPersistedSeq);
  useEffect(() => {
    highestSeqRef.current = highestPersistedSeq;
  }, [highestPersistedSeq]);

  // Delta HTTP polling fallback (only fetches new balls since highestSeqRef when WS is disconnected)
  useEffect(() => {
    if (isWsConnected || isOffline || !matchId) return;
    const timer = window.setInterval(() => {
      const since = highestSeqRef.current;
      void fetchMatchBalls(matchId, since)
        .then((res) => {
          if (res.balls.length === 0) return;
          setLiveBalls((prev) => {
            const bySeq = new Map(prev.map((b) => [b.seq, b]));
            for (const b of res.balls) {
              bySeq.set(b.seq, b);
            }
            return Array.from(bySeq.values()).sort((a, b) => a.seq - b.seq);
          });
        })
        .catch(() => undefined);
    }, 3_000);
    return () => window.clearInterval(timer);
  }, [isOffline, isWsConnected, matchId]);

  const matchLabelRef = useRef(`Match ${matchId}`);
  const wicketAlerts = useWicketNotifications();
  const { notifyWicket } = wicketAlerts;

  const handleBall = useCallback(
    (ball: BackendBallDto) => {
      setLiveBalls((prev) => {
        if (prev.some((b) => b.seq === ball.seq)) return prev;
        return [...prev, ball];
      });
      if (ball.isWicket && ball.seq > highestSeqRef.current) {
        void notifyWicket(ball, matchLabelRef.current, matchId);
      }
      void queryClient.invalidateQueries({ queryKey: ['match', matchId, 'scoreboard'] });
    },
    [matchId, notifyWicket, queryClient],
  );

  const handleAICommentary = useCallback(
    (evt: { ballSeq: number; text: string }) => {
      setAiCommentaryMap((prev) => ({ ...prev, [evt.ballSeq]: evt.text }));
    },
    [],
  );

  const handleChatMessage = useCallback((msg: BackendChatMessageDto) => {
    setIncomingChat((prev) => {
      if (prev.some((m) => m.id === msg.id)) return prev;
      return [...prev, msg];
    });
  }, []);

  const handleLeaderboard = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ['match', matchId, 'leaderboard'] });
    void queryClient.invalidateQueries({ queryKey: ['leaderboard', matchId] });
  }, [matchId, queryClient]);

  const handleScoreUpdate = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ['match', matchId, 'scoreboard'] });
    void queryClient.invalidateQueries({ queryKey: ['matches'] });
  }, [matchId, queryClient]);

  const handleGapDetected = useCallback(
    (sinceSeq: number) => {
      void fetchMatchBalls(matchId, sinceSeq)
        .then((res) => {
          if (res.balls.length === 0) return;
          setLiveBalls((prev) => {
            const bySeq = new Map(prev.map((b) => [b.seq, b]));
            for (const b of res.balls) {
              bySeq.set(b.seq, b);
            }
            return Array.from(bySeq.values()).sort((a, b) => a.seq - b.seq);
          });
        })
        .catch(() => {
          void ballsQuery.refetch();
        });
    },
    [ballsQuery, matchId],
  );

  const ws = useMatchWebSocket({
    matchId,
    initialSince: highestPersistedSeq,
    onBall: handleBall,
    onGapDetected: handleGapDetected,
    onAICommentary: handleAICommentary,
    onChatMessage: handleChatMessage,
    onLeaderboard: handleLeaderboard,
    onScoreUpdate: handleScoreUpdate,
  });

  const wsIsConnectedNow = ws.status === 'connected';
  if (wsIsConnectedNow !== isWsConnected) {
    setIsWsConnected(wsIsConnectedNow);
  }

  const matchedItem = matchesQuery.data?.matches.find((m) => m.id === matchId);
  const liveScoreboard = scoreboardQuery.data?.scoreboard;

  useEffect(() => {
    if (!liveScoreboard) return;
    try {
      window.localStorage.setItem(
        `krikbuzz_offline_scoreboard_${matchId}`,
        JSON.stringify(liveScoreboard),
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [liveScoreboard, matchId]);

  const cachedScoreboard = useMemo(() => {
    if (liveScoreboard) return null;
    try {
      const raw = window.localStorage.getItem(`krikbuzz_offline_scoreboard_${matchId}`);
      return raw ? (JSON.parse(raw) as typeof liveScoreboard) : null;
    } catch {
      return null;
    }
  }, [liveScoreboard, matchId]);

  const scoreboard = liveScoreboard ?? cachedScoreboard ?? undefined;
  const usingOfflineScorecard = !liveScoreboard && Boolean(cachedScoreboard);
  const isExternal = matchedItem?.source === 'EXTERNAL';

  const teamAName = scoreboard?.teamA ?? matchedItem?.teamA ?? 'Team A';
  const teamBName = scoreboard?.teamB ?? matchedItem?.teamB ?? 'Team B';
  const teamAShort = toShortName(teamAName);
  const teamBShort = toShortName(teamBName);
  const tournament = matchedItem?.description || matchedItem?.title || `Match ${matchId}`;
  useEffect(() => {
    matchLabelRef.current = `${teamAName} vs ${teamBName}`;
  }, [teamAName, teamBName]);
  const venue = matchedItem?.venue || 'Venue TBA';
  const status = scoreboard?.status ?? matchedItem?.status ?? 'LIVE';

  const inningsList = useMemo(() => scoreboard?.innings ?? [], [scoreboard?.innings]);
  const activeInnings =
    inningsList.find((inn) => inn.inningsNumber === scoreboard?.currentInnings) ?? inningsList[0];

  const teamAInnings =
    inningsList.filter((inn) => inn.battingTeam === teamAName).at(-1) ?? null;
  const teamBInnings =
    inningsList.filter((inn) => inn.battingTeam === teamBName).at(-1) ?? null;

  const teamAScore = teamAInnings
    ? `${teamAInnings.totalRuns}/${teamAInnings.totalWickets}`
    : '—';
  const teamAOvers = teamAInnings ? teamAInnings.overs : '0.0';

  const teamBScore = teamBInnings
    ? `${teamBInnings.totalRuns}/${teamBInnings.totalWickets}`
    : '—';
  const teamBOvers = teamBInnings ? teamBInnings.overs : '0.0';

  const firstInnings = inningsList[0];
  const secondInnings = inningsList[1];
  const isChasing =
    Boolean(firstInnings && secondInnings) &&
    (firstInnings?.status === 'COMPLETED' || (scoreboard?.currentInnings ?? 1) >= 2);
  const targetRuns =
    isChasing && firstInnings ? firstInnings.totalRuns + 1 : null;
  const runsRequired =
    targetRuns !== null && secondInnings
      ? Math.max(0, targetRuns - secondInnings.totalRuns)
      : null;
  const isLimitedOvers = (scoreboard?.oversPerInnings ?? 20) <= 50;
  const ballsRemaining =
    targetRuns !== null && secondInnings && isLimitedOvers
      ? Math.max(0, (scoreboard?.oversPerInnings ?? 20) * 6 - secondInnings.legalBalls)
      : null;

  const currentRunRate = activeInnings ? activeInnings.runRate.toFixed(2) : '0.00';
  const completedOvers = activeInnings ? Math.floor(activeInnings.legalBalls / 6) : 0;

  const [selectedScorecardInnings, setSelectedScorecardInnings] = useState<'all' | number>('all');

  const scorecardEntries = useMemo(() => {
    const baseList =
      inningsList.length > 0
        ? inningsList
        : [
            {
              inningsId: 'fallback-1',
              inningsNumber: 1,
              battingTeam: teamAName,
              bowlingTeam: teamBName,
              totalRuns: 0,
              totalWickets: 0,
              legalBalls: 0,
              overs: '0.0',
              runRate: 0,
              status: 'IN_PROGRESS',
            },
          ];

    const filtered =
      selectedScorecardInnings === 'all'
        ? baseList
        : baseList.filter((inn) => inn.inningsNumber === selectedScorecardInnings);

    return filtered.map((inn) => ({
      innings: inn,
      ...computeInningsScorecard(
        inn,
        allBalls,
        teamAName,
        matchedItem?.teamAPlayers,
        matchedItem?.teamBPlayers,
      ),
    }));
  }, [
    inningsList,
    selectedScorecardInnings,
    teamAName,
    teamBName,
    allBalls,
    matchedItem?.teamAPlayers,
    matchedItem?.teamBPlayers,
  ]);

  const recentBalls = allBalls.slice(-8);
  const commentaryDescending = useMemo(() => [...allBalls].reverse(), [allBalls]);

  const filteredCommentary = commentaryDescending.filter((ball) => {
    if (commentaryFilter === 'boundaries') return ball.runs === 4 || ball.runs === 6;
    if (commentaryFilter === 'wickets') return ball.isWicket;
    if (commentaryFilter === 'ai') return Boolean(aiCommentaryMap[ball.seq] || ball.commentary);
    return true;
  });

  const completedInningsNumber = inningsList.find((inn) => inn.status === 'COMPLETED')?.inningsNumber;
  const summaryQuery = useQuery({
    queryKey: ['match', matchId, 'innings-summary', completedInningsNumber],
    queryFn: () => fetchInningsSummary(matchId, completedInningsNumber!),
    enabled: Boolean(completedInningsNumber && authStatus === 'authenticated' && activeTab === 'stats'),
    retry: false,
  });

  const handleTabChange = (tab: MatchTab) => {
    setActiveTab(tab);
    setSearchParams({ tab }, { replace: true });
  };

  const wsBadge =
    ws.status === 'connected'
      ? { text: 'Live Stream', icon: Wifi, color: 'text-accent-cricketHover border-accent-cricket/35 bg-accent-cricket/15' }
      : ws.status === 'offline'
        ? { text: 'Offline', icon: Wifi, color: 'text-amber-300 border-amber-500/35 bg-amber-500/15' }
        : ws.status === 'reconnecting' || ws.status === 'connecting'
          ? { text: 'Reconnecting...', icon: Wifi, color: 'text-accent-cyan border-accent-cyan/35 bg-accent-cyan/15' }
          : null;

  const WsIcon = wsBadge?.icon ?? null;

  return (
    <ResponsiveContainer className="py-4 sm:py-6 space-y-5 pb-24 md:pb-10">
      {/* Match Header */}
      <section
        aria-label="Match header"
        className="rounded-2xl kb-glass-card border border-border-subtle p-4 sm:p-6 space-y-4 shadow-card"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              to="/"
              className="inline-flex items-center gap-1 text-xs font-medium text-text-secondary hover:text-text-primary transition-colors shrink-0"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Matches</span>
            </Link>
            <span className="text-text-muted">•</span>
            <span className="text-xs font-medium text-text-secondary truncate">{tournament}</span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(isOffline || usingOfflineScorecard) && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/40 bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-medium text-amber-300">
                {usingOfflineScorecard ? 'Offline Scorecard (Cached)' : 'Offline'}
              </span>
            )}

            {wicketAlerts.supported && status === 'LIVE' && (
              <button
                type="button"
                onClick={() => void wicketAlerts.toggleAlerts()}
                aria-pressed={wicketAlerts.enabled}
                aria-label={wicketAlerts.enabled ? 'Disable wicket push notifications' : 'Enable wicket push notifications'}
                title={
                  wicketAlerts.permission === 'denied'
                    ? 'Notifications blocked in browser settings'
                    : wicketAlerts.enabled
                      ? 'Wicket push alerts active'
                      : 'Notify me on wickets'
                }
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors ${
                  wicketAlerts.enabled
                    ? 'border-accent-cricket/40 bg-accent-cricket/15 text-accent-cricketHover'
                    : 'border-border-subtle kb-pill text-text-secondary hover:text-text-primary'
                }`}
              >
                {wicketAlerts.enabled ? (
                  <Bell className="h-3 w-3" aria-hidden="true" />
                ) : (
                  <BellOff className="h-3 w-3" aria-hidden="true" />
                )}
                <span>{wicketAlerts.enabled ? 'Wicket Alerts On' : 'Wicket Alerts'}</span>
              </button>
            )}

            {wsBadge && WsIcon && (
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${wsBadge.color}`}
              >
                <WsIcon className="h-3 w-3" aria-hidden="true" />
                <span>{wsBadge.text}</span>
              </span>
            )}

            {status === 'LIVE' ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-accent-cricket/15 border border-accent-cricket/35 px-3 py-0.5 text-[11px] font-semibold text-accent-cricketHover">
                <span className="h-1.5 w-1.5 rounded-full bg-accent-cricket animate-pulse" />
                LIVE
              </span>
            ) : (
              <span className="rounded-full kb-pill border border-border-subtle px-3 py-0.5 text-[11px] font-semibold text-text-secondary">
                {status}
              </span>
            )}
          </div>
        </div>

        {/* Team Scores */}
        <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] items-center gap-4 pt-1">
          <div className="flex items-center justify-between sm:justify-start gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <TeamLogo shortName={teamAShort} name={teamAName} size="lg" />
              <div className="min-w-0">
                <h1 className="font-display text-sm sm:text-lg font-semibold text-text-primary truncate">
                  {teamAName}
                </h1>
                <p className="text-[11px] sm:text-xs text-text-secondary">
                  {teamAInnings
                    ? `Innings ${teamAInnings.inningsNumber}${
                        status === 'LIVE' &&
                        activeInnings?.inningsNumber === teamAInnings.inningsNumber
                          ? ' · Batting'
                          : ''
                      }`
                    : 'Yet to bat'}
                </p>
              </div>
            </div>
            <div className="text-right sm:ml-auto font-mono tabular-nums shrink-0">
              <div className="text-xl sm:text-3xl font-bold text-text-primary leading-none">
                {teamAScore}
              </div>
              <div className="text-[11px] sm:text-xs text-text-secondary mt-1">{teamAOvers} ov</div>
            </div>
          </div>

          <span className="hidden sm:flex h-8 w-8 rounded-full kb-pill border border-border-subtle items-center justify-center text-[11px] font-semibold text-text-muted">
            VS
          </span>

          <div className="flex items-center justify-between sm:justify-end gap-3 pt-2 sm:pt-0 border-t sm:border-t-0 border-border-subtle">
            <div className="flex items-center gap-3 sm:order-2 min-w-0">
              <TeamLogo shortName={teamBShort} name={teamBName} size="lg" />
              <div className="min-w-0 sm:text-right">
                <p className="font-display text-base sm:text-lg font-semibold text-text-primary truncate">
                  {teamBName}
                </p>
                <p className="text-xs text-text-secondary">
                  {teamBInnings
                    ? `Innings ${teamBInnings.inningsNumber}${
                        status === 'LIVE' &&
                        activeInnings?.inningsNumber === teamBInnings.inningsNumber
                          ? ' · Batting'
                          : ''
                      }`
                    : `Overs ${scoreboard?.oversPerInnings ?? 20}`}
                </p>
              </div>
            </div>
            <div className="text-right sm:text-left sm:mr-auto sm:order-1 font-mono tabular-nums">
              <div className="text-xl sm:text-2xl font-bold text-text-secondary leading-none">
                {teamBScore}
              </div>
              <div className="text-xs text-text-muted mt-1">{teamBOvers} ov</div>
            </div>
          </div>
        </div>

        <div className="pt-3 border-t border-border-subtle flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="space-y-0.5">
            <p className="font-semibold text-accent-cyan">
              {matchedItem?.externalStatusText
                ? matchedItem.externalStatusText
                : status === 'COMPLETED' && firstInnings && secondInnings
                  ? firstInnings.totalRuns > secondInnings.totalRuns
                    ? `${firstInnings.battingTeam} won by ${firstInnings.totalRuns - secondInnings.totalRuns} runs`
                    : secondInnings.totalRuns > firstInnings.totalRuns
                      ? `${secondInnings.battingTeam} won by ${Math.max(1, 10 - secondInnings.totalWickets)} wickets`
                      : 'Match tied'
                  : targetRuns !== null && runsRequired !== null && status === 'LIVE'
                    ? ballsRemaining !== null
                      ? `${secondInnings?.battingTeam} need ${runsRequired} runs in ${ballsRemaining} balls`
                      : `${secondInnings?.battingTeam} need ${runsRequired} runs to win`
                    : activeInnings
                      ? `${activeInnings.battingTeam} batting (${activeInnings.inningsNumber === 2 ? '2nd' : '1st'} innings)`
                      : 'Match in progress'}
            </p>
          </div>
          <p className="inline-flex items-center gap-1.5 text-text-secondary">
            <MapPin className="h-3.5 w-3.5 text-text-muted shrink-0" />
            <span>{venue}</span>
          </p>
        </div>
      </section>

      {/* Sticky Horizontally Scrollable Navigation */}
      <div className="sticky top-14 sm:top-16 z-30 -mx-3 px-3 sm:mx-0 sm:px-0 kb-header backdrop-blur-xl border-b border-border-subtle">
        <div
          className="flex gap-5 overflow-x-auto no-scrollbar"
          role="tablist"
          aria-label="Match centre sections"
        >
          {TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => handleTabChange(tab.id)}
                className={`py-2.5 sm:py-3 text-[11px] sm:text-sm font-semibold whitespace-nowrap border-b-2 transition-colors ${
                  active
                    ? 'border-accent-cyan text-text-primary'
                    : 'border-transparent text-text-muted hover:text-text-secondary'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Tab Content */}
      {scoreboardQuery.isLoading ? (
        <LoadingSkeleton className="h-72 w-full rounded-2xl" />
      ) : activeTab === 'overview' ? (
        <div className="grid gap-5 lg:grid-cols-[1.25fr_1fr] items-start">
          <div className="space-y-5 min-w-0">
            <section className="rounded-2xl kb-compact-card border border-border-subtle p-4 sm:p-5 space-y-4 overflow-hidden">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div className="rounded-xl kb-pill border border-border-subtle p-3">
                  <p className="text-[11px] text-text-secondary">Current Run Rate</p>
                  <p className="font-mono tabular-nums text-lg font-bold text-text-primary mt-0.5">
                    {currentRunRate}
                  </p>
                </div>
                <div className="rounded-xl kb-pill border border-border-subtle p-3">
                  <p className="text-[11px] text-text-secondary">Overs</p>
                  <p className="font-mono tabular-nums text-lg font-bold text-accent-cyan mt-0.5">
                    {teamAOvers}
                  </p>
                </div>
                <div className="rounded-xl kb-pill border border-border-subtle p-3 col-span-2 sm:col-span-1">
                  <p className="text-[11px] text-text-secondary">
                    {targetRuns ? 'Target' : 'Innings'}
                  </p>
                  <p className="font-mono tabular-nums text-lg font-bold text-text-primary mt-0.5">
                    {targetRuns
                      ? `${targetRuns}`
                      : scoreboard?.currentInnings === 2
                        ? '2nd'
                        : '1st'}
                  </p>
                </div>
              </div>

              {isExternal && targetRuns !== null && runsRequired !== null && status === 'LIVE' && (
                <p className="text-xs font-medium text-accent-cyan">
                  {ballsRemaining !== null
                    ? `${secondInnings?.battingTeam} need ${runsRequired} runs in ${ballsRemaining} balls (Target ${targetRuns})`
                    : `${secondInnings?.battingTeam} need ${runsRequired} runs to win (Target ${targetRuns})`}
                </p>
              )}

              <PartnershipCard activeInnings={activeInnings} allBalls={allBalls} />

              {recentBalls.length > 0 ? (
                <div className="space-y-2 pt-2 border-t border-border-subtle">
                  <p className="text-xs font-medium text-text-secondary">Recent Balls</p>
                  <div className="flex items-center gap-2 overflow-x-auto pb-1">
                    {recentBalls.map((ball) => {
                      const badge = formatBallBadge(ball);
                      const chipStyle =
                        badge.kind === 'boundary'
                          ? 'bg-accent-cyan text-white border-accent-cyan'
                          : badge.kind === 'wicket'
                            ? 'bg-accent-live/20 text-accent-live border-accent-live/40'
                            : 'kb-pill text-text-primary border-border-subtle';
                      return (
                        <span
                          key={ball.seq}
                          className={`h-9 min-w-[2.25rem] px-2 rounded-full border font-mono text-xs font-bold flex items-center justify-center shrink-0 ${chipStyle}`}
                        >
                          {badge.label}
                        </span>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <p className="text-xs text-text-muted pt-2 border-t border-border-subtle">
                  No balls recorded yet for this match.
                </p>
              )}
            </section>

            <WinProbabilityAndWormCard
              teamAName={teamAName}
              teamBName={teamBName}
              oversPerInnings={scoreboard?.oversPerInnings ?? 20}
              status={status}
              inningsList={inningsList}
              allBalls={allBalls}
            />
          </div>

          <div className="space-y-5 min-w-0">
            <section className="rounded-2xl kb-compact-card border border-border-subtle p-4 sm:p-5 space-y-3 overflow-hidden">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-sm font-semibold text-text-primary">
                  Latest Commentary
                </h2>
                <button
                  type="button"
                  onClick={() => handleTabChange('commentary')}
                  className="text-xs font-medium text-accent-cyan hover:underline"
                >
                  All commentary →
                </button>
              </div>
              {commentaryDescending.length === 0 ? (
                <p className="text-xs text-text-muted">Waiting for live deliveries...</p>
              ) : (
                <div className="space-y-3 divide-y divide-border-subtle">
                  {commentaryDescending.slice(0, 3).map((ball) => {
                    const aiText = aiCommentaryMap[ball.seq];
                    return (
                      <div key={ball.seq} className="pt-3 first:pt-0 space-y-1.5 text-xs">
                        <p className="font-semibold text-text-primary">
                          {ball.overNumber}.{ball.ballNumber} · {ball.bowler} to {ball.batter} (
                          {ball.totalRuns})
                        </p>
                        {ball.commentary && (
                          <p className="text-text-secondary">{ball.commentary}</p>
                        )}
                        {aiText && (
                          <div className="flex items-start gap-2 rounded-lg kb-pill border border-border-subtle p-2 text-[11px] text-text-secondary">
                            <span className="inline-flex items-center gap-1 rounded bg-accent-cyan/15 px-1.5 py-0.5 text-[10px] font-semibold text-accent-cyan shrink-0">
                              <Sparkles className="h-2.5 w-2.5" />
                              AI
                            </span>
                            <span>{aiText}</span>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        </div>
      ) : activeTab === 'info' ? (
        <div className="space-y-5">
          <div className="overflow-hidden rounded-2xl kb-compact-card border border-border-subtle">
            <div className="px-4 sm:px-5 py-3 border-b border-border-subtle bg-bg-elevated/60">
              <h2 className="font-display text-xs font-bold uppercase tracking-wider text-text-secondary">
                INFO
              </h2>
            </div>
            <div className="divide-y divide-border-subtle text-xs sm:text-sm">
              {[
                {
                  label: 'Match',
                  value: `${teamAShort} vs ${teamBShort} • ${matchedItem?.title ?? `${teamAName} vs ${teamBName}`}`,
                },
                {
                  label: 'Series',
                  value: tournament,
                },
                {
                  label: 'Date',
                  value: matchedItem?.startTime
                    ? new Date(matchedItem.startTime).toLocaleDateString('en-US', {
                        weekday: 'long',
                        month: 'long',
                        day: 'numeric',
                      })
                    : 'Live Today',
                },
                {
                  label: 'Time',
                  value: matchedItem?.startTime
                    ? `${new Date(matchedItem.startTime).toLocaleTimeString('en-US', {
                        hour: 'numeric',
                        minute: '2-digit',
                      })} LOCAL`
                    : 'In Progress',
                },
                {
                  label: 'Venue',
                  value: venue,
                },
                {
                  label: 'Format',
                  value: `${scoreboard?.oversPerInnings ?? 20} Overs per innings`,
                },
                {
                  label: 'Status',
                  value: status === 'LIVE' ? 'Live' : status === 'COMPLETED' ? 'Completed' : 'Scheduled',
                },
              ].map((row) => (
                <div
                  key={row.label}
                  className="grid grid-cols-[100px_1fr] sm:grid-cols-[140px_1fr] gap-3 px-4 sm:px-5 py-3 items-baseline"
                >
                  <span className="font-semibold text-text-primary">{row.label}</span>
                  <span className="text-text-secondary">{row.value}</span>
                </div>
              ))}
            </div>
          </div>

          <PitchConditionsCard
            venue={venue}
            oversPerInnings={scoreboard?.oversPerInnings ?? 20}
            allBalls={allBalls}
            inningsList={inningsList}
          />
        </div>
      ) : activeTab === 'scorecard' ? (
        <div className="space-y-6">
          {/* Innings Pill Switcher */}
          {inningsList.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setSelectedScorecardInnings('all')}
                className={`rounded-full px-4 py-1.5 text-xs font-semibold border transition-colors ${
                  selectedScorecardInnings === 'all'
                    ? 'bg-accent-cricket text-white border-accent-cricket shadow-sm'
                    : 'kb-pill border-border-subtle text-text-secondary hover:text-text-primary'
                }`}
              >
                All Innings
              </button>
              {inningsList.map((inn) => {
                const isSelected = selectedScorecardInnings === inn.inningsNumber;
                const innLabel = `${toShortName(inn.battingTeam)} (${inn.inningsNumber === 1 ? '1st' : '2nd'} Inn)`;
                return (
                  <button
                    key={inn.inningsNumber}
                    type="button"
                    onClick={() => setSelectedScorecardInnings(inn.inningsNumber)}
                    className={`rounded-full px-4 py-1.5 text-xs font-semibold border transition-colors ${
                      isSelected
                        ? 'bg-accent-cricket text-white border-accent-cricket shadow-sm'
                        : 'kb-pill border-border-subtle text-text-secondary hover:text-text-primary'
                    }`}
                  >
                    {innLabel}
                  </button>
                );
              })}
            </div>
          )}

          {scorecardEntries.map(
            ({ innings: inn, batterStats, bowlerStats, extrasBreakdown, didNotBat }) => (
              <div key={inn.inningsNumber} className="space-y-4">
                <div className="overflow-hidden rounded-2xl kb-compact-card border border-border-subtle">
                  <div className="px-4 sm:px-5 py-3.5 border-b border-border-subtle bg-accent-cricket/15 flex items-center justify-between gap-2">
                    <h2 className="font-display text-sm font-bold text-text-primary">
                      {inn.battingTeam} ({inn.inningsNumber === 1 ? '1st' : '2nd'} Innings)
                    </h2>
                    <span className="font-mono text-xs sm:text-sm font-bold text-text-primary">
                      {inn.totalRuns}-{inn.totalWickets} ({inn.overs} Ov)
                    </span>
                  </div>

                  {batterStats.length === 0 ? (
                    <p className="p-5 text-xs text-text-muted">
                      {inn.status === 'NOT_STARTED'
                        ? `Innings has not started yet. ${inn.battingTeam} will bat next.`
                        : 'No batting entries recorded yet. Deliveries will populate this scorecard automatically.'}
                    </p>
                  ) : (
                    <>
                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse">
                          <thead>
                            <tr className="border-b border-border-subtle text-[11px] font-semibold uppercase tracking-wider text-text-muted">
                              <th className="py-3 pl-4 sm:pl-5 pr-2">Batter</th>
                              <th className="py-3 px-2 text-right">R</th>
                              <th className="py-3 px-2 text-right">B</th>
                              <th className="py-3 px-2 text-right">4s</th>
                              <th className="py-3 px-2 text-right">6s</th>
                              <th className="py-3 pl-2 pr-4 sm:pr-5 text-right">SR</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-border-subtle text-xs sm:text-sm">
                            {batterStats.map((row) => {
                              const sr = row.b > 0 ? ((row.r / row.b) * 100).toFixed(2) : '0.00';
                              return (
                                <tr key={row.name}>
                                  <td className="py-2.5 pl-4 sm:pl-5 pr-2">
                                    <div className="font-semibold text-accent-cyan">{row.name}</div>
                                    <div className="text-[11px] text-text-muted">{row.out}</div>
                                  </td>
                                  <td className="py-2.5 px-2 text-right font-mono font-bold text-text-primary">
                                    {row.r}
                                  </td>
                                  <td className="py-2.5 px-2 text-right font-mono text-text-secondary">
                                    {row.b}
                                  </td>
                                  <td className="py-2.5 px-2 text-right font-mono text-text-secondary">
                                    {row.fours}
                                  </td>
                                  <td className="py-2.5 px-2 text-right font-mono text-text-secondary">
                                    {row.sixes}
                                  </td>
                                  <td className="py-2.5 pl-2 pr-4 sm:pr-5 text-right font-mono text-text-primary">
                                    {sr}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>

                      <div className="divide-y divide-border-subtle border-t border-border-subtle text-xs sm:text-sm">
                        <div className="flex items-center justify-between gap-4 px-4 sm:px-5 py-2.5">
                          <span className="font-semibold text-text-primary">Extras</span>
                          <span className="font-mono text-text-secondary">
                            <strong className="text-text-primary">{extrasBreakdown.total}</strong>{' '}
                            (b {extrasBreakdown.b}, lb {extrasBreakdown.lb}, w {extrasBreakdown.w}, nb{' '}
                            {extrasBreakdown.nb})
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-4 px-4 sm:px-5 py-2.5">
                          <span className="font-semibold text-text-primary">Total</span>
                          <span className="font-mono text-text-secondary">
                            <strong className="text-text-primary">
                              {inn.totalRuns}-{inn.totalWickets}
                            </strong>{' '}
                            ({inn.overs} Overs, RR: {inn.runRate.toFixed(2)})
                          </span>
                        </div>
                        {didNotBat.length > 0 && (
                          <div className="grid grid-cols-1 sm:grid-cols-[120px_1fr] gap-1 sm:gap-4 px-4 sm:px-5 py-3">
                            <span className="font-semibold text-text-primary">Did not Bat</span>
                            <span className="text-accent-cyan leading-relaxed">
                              {didNotBat.join(', ')}
                            </span>
                          </div>
                        )}
                      </div>
                    </>
                  )}
                </div>

                {bowlerStats.length > 0 && (
                  <div className="overflow-hidden rounded-2xl kb-compact-card border border-border-subtle">
                    <div className="px-4 sm:px-5 py-3.5 border-b border-border-subtle">
                      <h3 className="font-display text-sm font-semibold text-text-primary">
                        Bowling — {inn.bowlingTeam}
                      </h3>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-border-subtle text-[11px] font-semibold uppercase tracking-wider text-text-muted">
                            <th className="py-3 pl-4 sm:pl-5 pr-2">Bowler</th>
                            <th className="py-3 px-2 text-right">O</th>
                            <th className="py-3 px-2 text-right">M</th>
                            <th className="py-3 px-2 text-right">R</th>
                            <th className="py-3 px-2 text-right">W</th>
                            <th className="py-3 px-2 text-right">NB</th>
                            <th className="py-3 px-2 text-right">WD</th>
                            <th className="py-3 pl-2 pr-4 sm:pr-5 text-right">ECO</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border-subtle text-xs sm:text-sm">
                          {bowlerStats.map((b) => {
                            const overs = `${Math.floor(b.legalBalls / 6)}.${b.legalBalls % 6}`;
                            const eco =
                              b.legalBalls > 0 ? ((b.runs / b.legalBalls) * 6).toFixed(2) : '0.00';
                            return (
                              <tr key={b.name}>
                                <td className="py-2.5 pl-4 sm:pl-5 pr-2 font-semibold text-accent-cyan">
                                  {b.name}
                                </td>
                                <td className="py-2.5 px-2 text-right font-mono text-text-secondary">
                                  {overs}
                                </td>
                                <td className="py-2.5 px-2 text-right font-mono text-text-secondary">
                                  {b.maidens}
                                </td>
                                <td className="py-2.5 px-2 text-right font-mono text-text-secondary">
                                  {b.runs}
                                </td>
                                <td className="py-2.5 px-2 text-right font-mono font-bold text-text-primary">
                                  {b.wickets}
                                </td>
                                <td className="py-2.5 px-2 text-right font-mono text-text-secondary">
                                  {b.nb}
                                </td>
                                <td className="py-2.5 px-2 text-right font-mono text-text-secondary">
                                  {b.wd}
                                </td>
                                <td className="py-2.5 pl-2 pr-4 sm:pr-5 text-right font-mono text-text-primary">
                                  {eco}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            ),
          )}
        </div>
      ) : activeTab === 'commentary' ? (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {COMMENTARY_FILTERS.map((filter) => {
              const active = commentaryFilter === filter.id;
              return (
                <button
                  key={filter.id}
                  type="button"
                  onClick={() => setCommentaryFilter(filter.id)}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-medium border transition-colors ${
                    active
                      ? 'bg-accent-cyan border-accent-cyan text-white'
                      : 'kb-pill border-border-subtle text-text-secondary hover:text-text-primary'
                  }`}
                >
                  {filter.label}
                </button>
              );
            })}
          </div>

          {filteredCommentary.length === 0 ? (
            <EmptyState
              title="No commentary yet"
              description="Live ball-by-ball and AI commentary will stream here automatically."
            />
          ) : (
            <div className="rounded-2xl kb-compact-card border border-border-subtle divide-y divide-border-subtle">
              {filteredCommentary.map((ball) => {
                const badge = formatBallBadge(ball);
                const aiText = aiCommentaryMap[ball.seq];
                return (
                  <div key={ball.seq} className="p-4 sm:p-5 flex gap-3 sm:gap-4 items-start">
                    <div className="flex flex-col items-center gap-1.5 shrink-0 w-12">
                      <span className="font-mono text-xs font-semibold text-text-muted">
                        {ball.overNumber}.{ball.ballNumber}
                      </span>
                      <span
                        className={`h-8 min-w-[2rem] px-1.5 rounded-full border font-mono text-xs font-bold flex items-center justify-center ${
                          badge.kind === 'boundary'
                            ? 'bg-accent-cyan text-white border-accent-cyan'
                            : badge.kind === 'wicket'
                              ? 'bg-accent-live/20 text-accent-live border-accent-live/40'
                              : 'kb-pill text-text-primary border-border-subtle'
                        }`}
                      >
                        {badge.label}
                      </span>
                    </div>

                    <div className="min-w-0 flex-1 space-y-2">
                      <p className="text-sm font-semibold text-text-primary">
                        {ball.bowler} to {ball.batter} — {ball.totalRuns} run(s)
                      </p>
                      {ball.commentary && (
                        <p className="text-xs sm:text-sm text-text-secondary leading-relaxed">
                          {ball.commentary}
                        </p>
                      )}
                      {aiText && (
                        <div className="flex items-start gap-2 rounded-xl kb-pill border border-border-subtle p-3 text-xs text-text-secondary">
                          <span className="inline-flex items-center gap-1 rounded bg-accent-cyan/15 px-1.5 py-0.5 text-[10px] font-semibold text-accent-cyan shrink-0">
                            <Sparkles className="h-3 w-3" />
                            AI
                          </span>
                          <span>{aiText}</span>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : activeTab === 'predictions' ? (
        <PredictionsPanel
          matchId={matchId}
          currentInnings={scoreboard?.currentInnings ?? 1}
          currentCompletedOvers={completedOvers}
        />
      ) : activeTab === 'chat' ? (
        <FanChatPanel matchId={matchId} incomingMessages={incomingChat} />
      ) : activeTab === 'ask' ? (
        <AskAIPanel matchId={matchId} />
      ) : activeTab === 'squads' ? (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="grid grid-cols-2 gap-1.5 rounded-2xl kb-compact-card p-1.5 border border-border-subtle w-full max-w-md">
              {(['teamA', 'teamB'] as const).map((key) => {
                const active = activeSquadTeam === key;
                const label = key === 'teamA' ? teamAName : teamBName;
                const short = key === 'teamA' ? teamAShort : teamBShort;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setActiveSquadTeam(key)}
                    className={`flex items-center justify-center gap-2 rounded-xl py-2 px-3 text-xs font-semibold transition-all ${
                      active
                        ? 'bg-gradient-to-r from-[#5B86FF] to-[#3456D1] text-white shadow-sm'
                        : 'text-text-secondary hover:text-text-primary'
                    }`}
                  >
                    <TeamLogo shortName={short} name={label} size="sm" />
                    <span className="truncate">{label}</span>
                  </button>
                );
              })}
            </div>
            <span className="text-xs font-medium text-text-muted">Playing XI</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {(activeSquadTeam === 'teamA'
              ? matchedItem?.teamAPlayers?.length
                ? matchedItem.teamAPlayers.map((name, idx) => ({
                    name,
                    initials: toShortName(name).slice(0, 2),
                    shortRole: idx < 5 ? 'Batter' : idx < 7 ? 'All-rounder' : 'Bowler',
                    isCaptain: idx === 0,
                    isKeeper: idx === 4,
                  }))
                : DEMO_SQUADS.teamA.players
              : matchedItem?.teamBPlayers?.length
                ? matchedItem.teamBPlayers.map((name, idx) => ({
                    name,
                    initials: toShortName(name).slice(0, 2),
                    shortRole: idx < 5 ? 'Batter' : idx < 7 ? 'All-rounder' : 'Bowler',
                    isCaptain: idx === 0,
                    isKeeper: idx === 4,
                  }))
                : DEMO_SQUADS.teamB.players
            ).map((player, index) => (
              <Link
                key={player.name}
                to="/players"
                className="flex items-center justify-between gap-3 rounded-2xl kb-compact-card border border-border-subtle p-3.5 transition-all hover:border-accent-cyan/45"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="h-10 w-10 rounded-full kb-pill border border-border-subtle flex items-center justify-center font-display text-xs font-bold text-accent-cyan shrink-0">
                    {player.initials}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <p className="text-sm font-semibold text-text-primary truncate">
                        {player.name}
                      </p>
                      {player.isCaptain && (
                        <span className="rounded bg-accent-cyan/15 border border-accent-cyan/30 px-1.5 py-0.5 text-[9px] font-bold text-accent-cyan shrink-0">
                          C
                        </span>
                      )}
                      {player.isKeeper && (
                        <span className="rounded bg-accent-cricket/15 border border-accent-cricket/30 px-1.5 py-0.5 text-[9px] font-bold text-accent-cricketHover shrink-0">
                          WK
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-text-secondary truncate">{player.shortRole}</p>
                  </div>
                </div>
                <span className="font-mono text-[11px] text-text-muted shrink-0">
                  #{index + 1}
                </span>
              </Link>
            ))}
          </div>
        </div>
      ) : (
        (() => {
          const allScoreboardBatters = inningsList.flatMap((i) => i.batters ?? []);
          const allScoreboardBowlers = inningsList.flatMap((i) => i.bowlers ?? []);
          const totalFours =
            allScoreboardBatters.length > 0
              ? allScoreboardBatters.reduce((sum, b) => sum + b.fours, 0)
              : allBalls.filter((b) => b.runs === 4).length;
          const totalSixes =
            allScoreboardBatters.length > 0
              ? allScoreboardBatters.reduce((sum, b) => sum + b.sixes, 0)
              : allBalls.filter((b) => b.runs === 6).length;
          const totalWickets = inningsList.reduce((sum, i) => sum + i.totalWickets, 0);
          const totalExtras = inningsList.reduce((sum, i) => sum + (i.extras?.total ?? 0), 0);

          const bestBatter = [...allScoreboardBatters].sort((a, b) => b.runs - a.runs)[0];
          const bestBowler = [...allScoreboardBowlers].sort(
            (a, b) => b.wickets - a.wickets || a.economyRate - b.economyRate,
          )[0];

          const inn1 = inningsList[0];
          const inn2 = inningsList[1];
          const maxRuns = Math.max(1, inn1?.totalRuns ?? 0, inn2?.totalRuns ?? 0);

          return (
            <div className="space-y-5">
              {/* Key Match Stats */}
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="rounded-2xl kb-compact-card border border-border-subtle p-4 sm:p-5 space-y-1">
                  <p className="text-xs text-text-secondary">Current Run Rate</p>
                  <p className="font-mono tabular-nums text-2xl font-bold text-accent-cyan">
                    {currentRunRate}
                  </p>
                  <p className="text-xs text-text-muted">
                    {activeInnings ? `${activeInnings.battingTeam} · ${activeInnings.overs} ov` : `${teamAOvers} ov`}
                  </p>
                </div>
                <div className="rounded-2xl kb-compact-card border border-border-subtle p-4 sm:p-5 space-y-1">
                  <p className="text-xs text-text-secondary">Boundaries</p>
                  <p className="font-mono tabular-nums text-2xl font-bold text-text-primary">
                    {totalFours} <span className="text-sm font-normal text-text-secondary">4s</span> ·{' '}
                    {totalSixes} <span className="text-sm font-normal text-text-secondary">6s</span>
                  </p>
                  <p className="text-xs text-text-muted">Across match innings</p>
                </div>
                <div className="rounded-2xl kb-compact-card border border-border-subtle p-4 sm:p-5 space-y-1">
                  <p className="text-xs text-text-secondary">Wickets & Extras</p>
                  <p className="font-mono tabular-nums text-2xl font-bold text-text-primary">
                    {totalWickets} <span className="text-sm font-normal text-text-secondary">Wkts</span> ·{' '}
                    {totalExtras} <span className="text-sm font-normal text-text-secondary">Ext</span>
                  </p>
                  <p className="text-xs text-text-muted">Match totals</p>
                </div>
              </div>

              {/* Team Score Comparison */}
              {inningsList.length > 0 && (
                <section className="rounded-2xl kb-compact-card border border-border-subtle p-4 sm:p-5 space-y-4">
                  <h2 className="font-display text-sm font-semibold text-text-primary">
                    Innings Comparison
                  </h2>
                  <div className="space-y-3.5">
                    {inningsList.map((inn) => {
                      const pct = Math.min(100, Math.round((inn.totalRuns / maxRuns) * 100));
                      return (
                        <div key={inn.inningsNumber} className="space-y-1.5">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-semibold text-text-primary">
                              {inn.battingTeam} ({inn.inningsNumber === 1 ? '1st' : '2nd'} Inn)
                            </span>
                            <span className="font-mono tabular-nums text-text-secondary">
                              <strong className="text-text-primary">
                                {inn.totalRuns}/{inn.totalWickets}
                              </strong>{' '}
                              ({inn.overs} ov · RR {inn.runRate.toFixed(2)})
                            </span>
                          </div>
                          <div className="h-2 w-full rounded-full kb-pill overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all duration-500 ${
                                inn.inningsNumber === 1 ? 'bg-accent-cyan' : 'bg-accent-cricket'
                              }`}
                              style={{ width: `${Math.max(4, pct)}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* Top Performers */}
              {(bestBatter || bestBowler) && (
                <div className="grid gap-3 sm:grid-cols-2">
                  {bestBatter && (
                    <div className="rounded-2xl kb-compact-card border border-border-subtle p-4 sm:p-5 space-y-1.5">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-accent-cyan">
                        Top Batter
                      </p>
                      <p className="font-display text-base font-bold text-text-primary">
                        {bestBatter.batter}
                      </p>
                      <p className="font-mono tabular-nums text-xs text-text-secondary">
                        <strong className="text-text-primary">{bestBatter.runs}</strong> runs ({bestBatter.ballsFaced} balls) · {bestBatter.fours} fours · {bestBatter.sixes} sixes · SR {bestBatter.strikeRate}
                      </p>
                    </div>
                  )}
                  {bestBowler && (
                    <div className="rounded-2xl kb-compact-card border border-border-subtle p-4 sm:p-5 space-y-1.5">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-accent-cricketHover">
                        Top Bowler
                      </p>
                      <p className="font-display text-base font-bold text-text-primary">
                        {bestBowler.bowler}
                      </p>
                      <p className="font-mono tabular-nums text-xs text-text-secondary">
                        <strong className="text-text-primary">{bestBowler.wickets}</strong>/{bestBowler.runsConceded} in {bestBowler.overs} overs · ECO {bestBowler.economyRate}
                      </p>
                    </div>
                  )}
                </div>
              )}

              <WinProbabilityAndWormCard
                teamAName={teamAName}
                teamBName={teamBName}
                oversPerInnings={scoreboard?.oversPerInnings ?? 20}
                status={status}
                inningsList={inningsList}
                allBalls={allBalls}
              />

              <PlayerComparisonCard allBalls={allBalls} />

              {completedInningsNumber ? (
                <section className="rounded-2xl kb-compact-card border border-border-subtle p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-display text-sm font-semibold text-text-primary">
                      AI Innings {completedInningsNumber} Summary
                    </h2>
                    <span className="inline-flex items-center gap-1 rounded bg-accent-cyan/15 px-2 py-0.5 text-[10px] font-semibold text-accent-cyan">
                      <Sparkles className="h-3 w-3" />
                      AI Highlights
                    </span>
                  </div>
                  {authStatus !== 'authenticated' ? (
                    <p className="text-xs text-text-muted">
                      Sign in to view the AI-generated 3-highlight innings summary.
                    </p>
                  ) : summaryQuery.isLoading ? (
                    <LoadingSkeleton className="h-24 w-full" />
                  ) : summaryQuery.data?.summary ? (
                    <div className="space-y-2.5 text-xs sm:text-sm">
                      <p className="text-text-primary font-medium">{summaryQuery.data.summary.summary}</p>
                      <ul className="space-y-1.5 list-disc list-inside text-text-secondary">
                        {summaryQuery.data.summary.highlights.map((h, i) => (
                          <li key={i}>{h}</li>
                        ))}
                      </ul>
                    </div>
                  ) : (
                    <p className="text-xs text-text-muted">Innings summary unavailable.</p>
                  )}
                </section>
              ) : inningsList.length > 0 ? (
                <section className="rounded-2xl kb-compact-card border border-border-subtle p-4 sm:p-5 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-display text-sm font-semibold text-text-primary">
                      AI Innings Summary
                    </h2>
                    <span className="inline-flex items-center gap-1 rounded bg-bg-elevated px-2 py-0.5 text-[10px] font-semibold text-text-muted">
                      Pending Innings End
                    </span>
                  </div>
                  <p className="text-xs text-text-secondary">
                    Three verified AI innings highlights unlock once an innings completes. Mid-innings summaries are disabled to prevent ungrounded claims.
                  </p>
                </section>
              ) : null}
            </div>
          );
        })()
      )}
    </ResponsiveContainer>
  );
}

export default MatchCentrePage;
