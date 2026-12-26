import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { MapPin, RefreshCw, Trophy } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { MatchCard } from '@/components/cricket/MatchCard';
import { PlayerCard } from '@/components/cricket/PlayerCard';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { LoadingSkeleton } from '@/components/ui/LoadingSkeleton';
import { ResponsiveContainer } from '@/components/ui/ResponsiveContainer';
import { SearchInput } from '@/components/ui/SearchInput';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { EmptyState, ErrorState } from '@/components/ui/States';
import { DEMO_FEATURED_PLAYERS } from '@/data/demoShowcase';
import {
  fetchMatches,
  fetchMatchLeaderboard,
  readCachedMatches,
  type BackendMatchDto,
} from '@/services/matchApi';
import { useAuthStore } from '@/store/authStore';
import type { MatchCardData } from '@/types/cricket';

function formatOvers(legalBalls: number): string {
  return `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;
}

function toMatchCard(m: BackendMatchDto): MatchCardData {
  const inningsList = m.innings ?? [];
  const teamAInn = inningsList.filter((i) => i.battingTeam === m.teamA).at(-1);
  const teamBInn = inningsList.filter((i) => i.battingTeam === m.teamB).at(-1);
  const hasA = teamAInn && (teamAInn.totalRuns > 0 || teamAInn.legalBalls > 0 || teamAInn.status !== 'NOT_STARTED');
  const hasB = teamBInn && (teamBInn.totalRuns > 0 || teamBInn.legalBalls > 0 || teamBInn.status !== 'NOT_STARTED');

  return {
    id: m.id,
    title: m.title,
    tournament: m.description ?? 'Krikbuzz Live Series',
    venue: m.venue ?? 'Venue TBA',
    status: m.status,
    teamA: {
      name: m.teamA,
      shortName: m.teamA.slice(0, 3).toUpperCase(),
      ...(hasA ? { score: `${teamAInn.totalRuns}/${teamAInn.totalWickets}`, overs: formatOvers(teamAInn.legalBalls) } : {}),
    },
    teamB: {
      name: m.teamB,
      shortName: m.teamB.slice(0, 3).toUpperCase(),
      ...(hasB ? { score: `${teamBInn.totalRuns}/${teamBInn.totalWickets}`, overs: formatOvers(teamBInn.legalBalls) } : {}),
    },
    situation:
      m.externalStatusText ||
      (m.status === 'COMPLETED' && inningsList.length >= 2
        ? inningsList[0]!.totalRuns > inningsList[1]!.totalRuns
          ? `${inningsList[0]!.battingTeam} won by ${inningsList[0]!.totalRuns - inningsList[1]!.totalRuns} runs`
          : inningsList[1]!.totalRuns > inningsList[0]!.totalRuns
            ? `${inningsList[1]!.battingTeam} won by ${Math.max(1, 10 - inningsList[1]!.totalWickets)} wickets`
            : 'Match tied'
        : m.status === 'LIVE'
          ? `Innings ${m.currentInnings} · ${m.oversPerInnings} overs`
          : m.startTime
            ? new Date(m.startTime).toLocaleString()
            : 'Scheduled'),
    source: m.source,
    provider: m.provider,
    lastSyncedAt: m.lastSyncedAt,
    ...(m.startTime ? { startTime: new Date(m.startTime).toLocaleDateString() } : {}),
  };
}

function MatchListView({
  title,
  status,
  emptyTitle,
  emptyDescription,
}: {
  title: string;
  status: 'LIVE' | 'SCHEDULED';
  emptyTitle: string;
  emptyDescription: string;
}) {
  const [searchParams] = useSearchParams();
  const [teamFilter, setTeamFilter] = useState(searchParams.get('team') ?? '');

  const cachedList = !teamFilter.trim() ? readCachedMatches(status) : undefined;
  const query = useQuery({
    queryKey: ['matches', status, teamFilter.trim()],
    queryFn: () =>
      fetchMatches({
        status,
        ...(teamFilter.trim() ? { team: teamFilter.trim() } : {}),
        limit: 20,
      }),
    ...(cachedList ? { initialData: cachedList, initialDataUpdatedAt: 0 } : {}),
    retry: false,
    staleTime: 3_000,
    refetchInterval: status === 'LIVE' ? 4_000 : false,
    refetchIntervalInBackground: false,
  });

  return (
    <ResponsiveContainer className="py-5 sm:py-8 space-y-6 max-w-6xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SectionHeader title={title} />
        <Button
          variant="secondary"
          size="sm"
          onClick={() => void query.refetch()}
          disabled={query.isFetching}
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${query.isFetching ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          <span>Refresh</span>
        </Button>
      </div>

      <SearchInput
        value={teamFilter}
        onChange={setTeamFilter}
        placeholder="Filter by team name..."
        className="max-w-sm"
      />

      {query.isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          <LoadingSkeleton className="h-40" />
          <LoadingSkeleton className="h-40" />
          <LoadingSkeleton className="h-40 hidden lg:block" />
        </div>
      ) : query.isError ? (
        <ErrorState
          title="Could not load matches"
          description={query.error.message}
          onRetry={() => void query.refetch()}
        />
      ) : !query.data || query.data.matches.length === 0 ? (
        <EmptyState title={emptyTitle} description={emptyDescription} />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {query.data.matches.map((m) => (
            <MatchCard key={m.id} match={toMatchCard(m)} />
          ))}
        </div>
      )}
    </ResponsiveContainer>
  );
}

export function LiveMatchesPage() {
  return (
    <MatchListView
      title="Live Matches"
      status="LIVE"
      emptyTitle="No live matches right now"
      emptyDescription="Check back soon or start the demo match simulator from an Admin account."
    />
  );
}

export function UpcomingMatchesPage() {
  return (
    <MatchListView
      title="Upcoming Matches"
      status="SCHEDULED"
      emptyTitle="No upcoming matches scheduled"
      emptyDescription="Scheduled fixtures will appear here once added."
    />
  );
}

export function PlayersDirectoryPage() {
  return (
    <ResponsiveContainer className="py-5 sm:py-8 space-y-6 max-w-5xl">
      <SectionHeader title="Players" />
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {DEMO_FEATURED_PLAYERS.map((player) => (
          <PlayerCard key={player.id} player={player} />
        ))}
      </div>
    </ResponsiveContainer>
  );
}

export function VenuesPage() {
  const [venueFilter, setVenueFilter] = useState('');
  const cachedAll = readCachedMatches();
  const query = useQuery({
    queryKey: ['matches', 'venues-directory'],
    queryFn: () => fetchMatches({ limit: 50 }),
    ...(cachedAll ? { initialData: cachedAll, initialDataUpdatedAt: 0 } : {}),
    retry: false,
    staleTime: 15_000,
  });

  const venueMap = new Map<
    string,
    {
      name: string;
      matches: BackendMatchDto[];
      liveCount: number;
      scheduledCount: number;
      completedCount: number;
    }
  >();

  for (const match of query.data?.matches ?? []) {
    const venueName = match.venue?.trim();
    if (!venueName) continue;
    const entry = venueMap.get(venueName) ?? {
      name: venueName,
      matches: [],
      liveCount: 0,
      scheduledCount: 0,
      completedCount: 0,
    };
    entry.matches.push(match);
    if (match.status === 'LIVE') entry.liveCount += 1;
    else if (match.status === 'SCHEDULED') entry.scheduledCount += 1;
    else entry.completedCount += 1;
    venueMap.set(venueName, entry);
  }

  const normalizedFilter = venueFilter.trim().toLowerCase();
  const venues = Array.from(venueMap.values())
    .filter((v) => !normalizedFilter || v.name.toLowerCase().includes(normalizedFilter))
    .sort((a, b) => b.liveCount - a.liveCount || b.matches.length - a.matches.length || a.name.localeCompare(b.name));

  return (
    <ResponsiveContainer className="py-5 sm:py-8 space-y-6 max-w-5xl pb-24 md:pb-10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <SectionHeader title="Cricket Grounds" />
          <p className="text-xs text-text-secondary -mt-2">
            Active and scheduled match venues derived from verified match fixtures.
          </p>
        </div>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => void query.refetch()}
          disabled={query.isFetching}
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${query.isFetching ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          <span>Refresh</span>
        </Button>
      </div>

      <SearchInput
        value={venueFilter}
        onChange={setVenueFilter}
        placeholder="Search ground or city..."
        className="max-w-sm"
      />

      {query.isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <LoadingSkeleton className="h-36" />
          <LoadingSkeleton className="h-36" />
        </div>
      ) : query.isError ? (
        <ErrorState
          title="Could not load cricket grounds"
          description={query.error.message}
          onRetry={() => void query.refetch()}
        />
      ) : venues.length === 0 ? (
        <EmptyState
          title="No matching venues found"
          description="Try clearing the search filter to view all active and upcoming cricket grounds."
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {venues.map((v) => (
            <Card key={v.name} className="p-4 sm:p-5 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2.5 min-w-0">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent-cricket/15 text-accent-cricket">
                    <MapPin className="h-4 w-4" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="font-display text-sm font-semibold text-text-primary break-words">
                      {v.name}
                    </h2>
                    <p className="text-[11px] text-text-muted mt-0.5">
                      {v.matches.length} {v.matches.length === 1 ? 'fixture' : 'fixtures'}
                      {v.liveCount > 0 ? ` · ${v.liveCount} Live` : ''}
                      {v.scheduledCount > 0 ? ` · ${v.scheduledCount} Upcoming` : ''}
                      {v.completedCount > 0 ? ` · ${v.completedCount} Completed` : ''}
                    </p>
                  </div>
                </div>
              </div>

              <div className="space-y-1.5 pt-2 border-t border-border-subtle">
                {v.matches.slice(0, 3).map((m) => (
                  <Link
                    key={m.id}
                    to={`/matches/${m.id}`}
                    className="flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-xs hover:bg-bg-elevated/70 transition-colors"
                  >
                    <span className="text-text-primary font-medium truncate">{m.title}</span>
                    <span
                      className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                        m.status === 'LIVE'
                          ? 'bg-status-live/15 text-status-live'
                          : m.status === 'SCHEDULED'
                            ? 'bg-accent-cyan/15 text-accent-cyan'
                            : 'bg-bg-elevated text-text-muted'
                      }`}
                    >
                      {m.status}
                    </span>
                  </Link>
                ))}
              </div>
            </Card>
          ))}
        </div>
      )}
    </ResponsiveContainer>
  );
}

export function RankingsPage() {
  const currentUser = useAuthStore((s) => s.user);
  const query = useQuery({
    queryKey: ['leaderboard', 'demo'],
    queryFn: () => fetchMatchLeaderboard('demo', 1, 25),
    retry: false,
    staleTime: 15_000,
  });

  const rows = query.data?.leaderboard ?? [];
  const topThree = rows.slice(0, 3);

  return (
    <ResponsiveContainer className="py-5 sm:py-8 space-y-6 max-w-4xl pb-24 md:pb-10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SectionHeader title="Fan Leaderboard — India vs Australia" />
        <Link
          to="/matches/demo?tab=predictions"
          className="rounded-xl bg-accent-cyan px-3.5 py-2 text-xs font-semibold text-white"
        >
          Make Prediction
        </Link>
      </div>

      {query.isLoading ? (
        <LoadingSkeleton className="h-56 w-full" />
      ) : query.isError ? (
        <ErrorState
          title="Could not load rankings"
          description={query.error.message}
          onRetry={() => void query.refetch()}
        />
      ) : rows.length === 0 ? (
        <EmptyState
          title="No rankings yet"
          description="Submit predictions on the demo match to appear on the leaderboard."
        />
      ) : (
        <div className="space-y-5">
          {/* Top 3 Highlights */}
          <div className="grid gap-3 sm:grid-cols-3">
            {topThree.map((row) => {
              const isSelf = currentUser?.id === row.userId;
              return (
                <Card
                  key={row.userId}
                  className={`p-4 flex items-center gap-3 ${
                    isSelf ? 'border-accent-cyan' : ''
                  }`}
                >
                  <Avatar name={row.name} size="md" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 text-[11px] font-bold text-accent-cyan">
                      <Trophy className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Rank #{row.rank}</span>
                    </div>
                    <p className="font-semibold text-sm text-text-primary truncate">
                      {row.name}
                      {isSelf ? ' (You)' : ''}
                    </p>
                    <p className="font-mono text-xs text-text-secondary">
                      {row.totalPoints} pts · {row.correctPredictions} exact
                    </p>
                  </div>
                </Card>
              );
            })}
          </div>

          {/* Full Responsive Ranking Table */}
          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-border-subtle text-[11px] uppercase tracking-wider text-text-muted">
                    <th className="py-3 pl-4 pr-2">Rank</th>
                    <th className="py-3 px-2">Player</th>
                    <th className="py-3 px-2 text-right">Exact</th>
                    <th className="py-3 px-2 text-right">Scored</th>
                    <th className="py-3 pl-2 pr-4 text-right">Points</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle">
                  {rows.map((row) => {
                    const isSelf = currentUser?.id === row.userId;
                    return (
                      <tr
                        key={row.userId}
                        className={isSelf ? 'bg-accent-cyan/10' : ''}
                      >
                        <td className="py-3 pl-4 pr-2 font-mono font-bold text-accent-cyan">
                          #{row.rank}
                        </td>
                        <td className="py-3 px-2">
                          <div className="flex items-center gap-2.5">
                            <Avatar name={row.name} size="sm" />
                            <span className="font-medium text-text-primary">
                              {row.name}
                              {isSelf ? ' (You)' : ''}
                            </span>
                          </div>
                        </td>
                        <td className="py-3 px-2 text-right font-mono text-text-secondary">
                          {row.correctPredictions}
                        </td>
                        <td className="py-3 px-2 text-right font-mono text-text-secondary">
                          {row.totalScoredPredictions}
                        </td>
                        <td className="py-3 pl-2 pr-4 text-right font-mono font-bold text-accent-cricketHover">
                          {row.totalPoints}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}
    </ResponsiveContainer>
  );
}
