import { useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Check, MessageSquare, Sparkles, Trophy } from 'lucide-react';
import { Link } from 'react-router-dom';
import { MatchCard } from '@/components/cricket/MatchCard';
import { MatchdayInsightsSection } from '@/components/home/MatchdayInsightsSection';
import { LoadingSkeleton } from '@/components/ui/LoadingSkeleton';
import { ResponsiveContainer } from '@/components/ui/ResponsiveContainer';
import { DEMO_FEATURED_MATCH, DEMO_UPCOMING_MATCHES } from '@/data/demoShowcase';
import {
  fetchMatches,
  fetchMatchScoreboard,
  readCachedMatches,
  type BackendMatchDto,
} from '@/services/matchApi';
import type { MatchCardData } from '@/types/cricket';

function toShortName(name: string): string {
  const words = name.trim().split(/\s+/);
  if (words.length === 1) return name.slice(0, 3).toUpperCase();
  return words
    .map((w) => w[0] ?? '')
    .join('')
    .slice(0, 3)
    .toUpperCase();
}

function formatOvers(legalBalls: number): string {
  return `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;
}

function computeMatchSituation(m: BackendMatchDto): string {
  if (m.externalStatusText) return m.externalStatusText;
  const inningsList = m.innings ?? [];
  if (m.status === 'COMPLETED' && inningsList.length >= 2) {
    const first = inningsList[0]!;
    const second = inningsList[1]!;
    if (first.totalRuns > second.totalRuns) {
      return `${first.battingTeam} won by ${first.totalRuns - second.totalRuns} runs`;
    }
    if (second.totalRuns > first.totalRuns) {
      return `${second.battingTeam} won by ${Math.max(1, 10 - second.totalWickets)} wickets`;
    }
    return 'Match tied';
  }
  if (m.status === 'LIVE') {
    return `Innings ${m.currentInnings} • Live`;
  }
  return m.startTime ? new Date(m.startTime).toLocaleDateString() : 'Scheduled';
}

function mapMatchDto(m: BackendMatchDto): MatchCardData {
  const inningsList = m.innings ?? [];
  const teamAInn = inningsList.filter((i) => i.battingTeam === m.teamA).at(-1);
  const teamBInn = inningsList.filter((i) => i.battingTeam === m.teamB).at(-1);
  const hasA = teamAInn && (teamAInn.totalRuns > 0 || teamAInn.legalBalls > 0 || teamAInn.status !== 'NOT_STARTED');
  const hasB = teamBInn && (teamBInn.totalRuns > 0 || teamBInn.legalBalls > 0 || teamBInn.status !== 'NOT_STARTED');

  return {
    id: m.id,
    title: m.title,
    tournament: m.description || m.title,
    venue: m.venue || 'International Stadium',
    status: m.status,
    teamA: {
      name: m.teamA,
      shortName: toShortName(m.teamA),
      ...(hasA ? { score: `${teamAInn.totalRuns}/${teamAInn.totalWickets}`, overs: formatOvers(teamAInn.legalBalls) } : {}),
    },
    teamB: {
      name: m.teamB,
      shortName: toShortName(m.teamB),
      ...(hasB ? { score: `${teamBInn.totalRuns}/${teamBInn.totalWickets}`, overs: formatOvers(teamBInn.legalBalls) } : {}),
    },
    situation: computeMatchSituation(m),
    startTime: m.startTime ?? undefined,
    source: m.source,
    provider: m.provider,
    lastSyncedAt: m.lastSyncedAt,
  };
}

export function HomePage() {
  const initialMatches = readCachedMatches('all');
  const matchesQuery = useQuery({
    queryKey: ['matches', 'home'],
    queryFn: () => fetchMatches({ limit: 12 }),
    initialData: initialMatches,
    initialDataUpdatedAt: 0,
    retry: 1,
    staleTime: 3_000,
    refetchInterval: 4_000,
    refetchIntervalInBackground: false,
  });

  const allMatches = (matchesQuery.data?.matches ?? []).map(mapMatchDto);
  const liveMatches = allMatches.filter((m) => m.status === 'LIVE');
  const upcomingMatches = allMatches.filter((m) => m.status === 'SCHEDULED');

  const featuredMatch =
    liveMatches.find((m) => m.source === 'EXTERNAL') ??
    liveMatches.find((m) => m.id === 'demo') ??
    liveMatches[0] ??
    DEMO_FEATURED_MATCH;

  const featuredMatches =
    liveMatches.length > 0
      ? [featuredMatch, ...liveMatches.filter((m) => m.id !== featuredMatch.id)]
      : [DEMO_FEATURED_MATCH];

  const carouselRef = useRef<HTMLDivElement | null>(null);
  const dragStateRef = useRef<{
    isDown: boolean;
    startX: number;
    scrollLeft: number;
    moved: boolean;
  }>({ isDown: false, startX: 0, scrollLeft: 0, moved: false });
  const [activeSlide, setActiveSlide] = useState(0);
  const safeActiveSlide = Math.min(activeSlide, Math.max(0, featuredMatches.length - 1));
  const activeFeaturedMatch = featuredMatches[safeActiveSlide] ?? featuredMatch;

  const heroPhotoSrc = '/images/wankhede-panorama.jpg';
  const highlightPhotoSrc = '/images/dharamshala-stadium.jpg';

  const activeScoreboardQuery = useQuery({
    queryKey: ['match', activeFeaturedMatch.id, 'home-highlight'],
    queryFn: () => fetchMatchScoreboard(activeFeaturedMatch.id),
    enabled: Boolean(activeFeaturedMatch.id),
    retry: false,
    staleTime: 3_000,
    refetchInterval: 4_000,
    refetchIntervalInBackground: false,
  });

  const activeScoreboard = activeScoreboardQuery.data?.scoreboard;
  const activeInnings =
    activeScoreboard?.innings.find((i) => i.inningsNumber === activeScoreboard.currentInnings) ??
    activeScoreboard?.innings[0];
  const topBatter = activeInnings?.batters
    ? [...activeInnings.batters].sort((a, b) => b.runs - a.runs)[0]
    : undefined;
  const topBowler = activeInnings?.bowlers
    ? [...activeInnings.bowlers].sort((a, b) => b.wickets - a.wickets || a.economyRate - b.economyRate)[0]
    : undefined;

  const scrollToSlide = (index: number) => {
    const el = carouselRef.current;
    if (!el) return;
    const clamped = Math.max(0, Math.min(index, featuredMatches.length - 1));
    setActiveSlide(clamped);
    el.scrollTo({ left: clamped * el.clientWidth, behavior: 'smooth' });
  };

  const handleCarouselScroll = () => {
    const el = carouselRef.current;
    if (!el || el.clientWidth <= 0) return;
    const nextIndex = Math.round(el.scrollLeft / el.clientWidth);
    if (nextIndex !== safeActiveSlide) {
      setActiveSlide(Math.max(0, Math.min(nextIndex, featuredMatches.length - 1)));
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse') return;
    const el = carouselRef.current;
    if (!el) return;
    dragStateRef.current = {
      isDown: true,
      startX: e.clientX,
      scrollLeft: el.scrollLeft,
      moved: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStateRef.current.isDown) return;
    const el = carouselRef.current;
    if (!el) return;
    const dx = e.clientX - dragStateRef.current.startX;
    if (Math.abs(dx) > 6) {
      dragStateRef.current.moved = true;
    }
    el.scrollLeft = dragStateRef.current.scrollLeft - dx;
  };

  const handlePointerUp = () => {
    dragStateRef.current.isDown = false;
  };

  const handleClickCapture = (e: React.MouseEvent<HTMLDivElement>) => {
    if (dragStateRef.current.moved) {
      e.preventDefault();
      e.stopPropagation();
      dragStateRef.current.moved = false;
    }
  };

  const otherLiveMatches = liveMatches.filter((m) => m.id !== featuredMatch.id);
  const displayOtherMatches =
    otherLiveMatches.length > 0
      ? otherLiveMatches
      : upcomingMatches.length > 0
        ? upcomingMatches.slice(0, 3)
        : DEMO_UPCOMING_MATCHES;

  return (
    <ResponsiveContainer className="py-5 sm:py-7 space-y-6 pb-24 md:pb-10">
      {/* 0. Compact Live Match Ticker Strip */}
      {liveMatches.length > 0 && (
        <div
          aria-label="Live matches ticker"
          className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5"
        >
          <span className="inline-flex items-center gap-1.5 rounded-full bg-accent-live/15 border border-accent-live/30 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-accent-live shrink-0">
            <span className="h-1.5 w-1.5 rounded-full bg-accent-live animate-pulse" />
            Live Ticker
          </span>
          {liveMatches.map((m) => (
            <Link
              key={m.id}
              to={`/matches/${m.id}`}
              className="inline-flex items-center gap-2 rounded-full kb-pill border border-border-subtle px-3 py-1 text-[11px] font-medium text-text-primary hover:border-accent-cyan transition-colors shrink-0"
            >
              <span className="font-semibold">
                {m.teamA.shortName} vs {m.teamB.shortName}
              </span>
              {m.teamA.score && (
                <span className="font-mono tabular-nums text-accent-cyan font-semibold">
                  {m.teamA.score}
                </span>
              )}
            </Link>
          ))}
        </div>
      )}

      {/* 1. Featured Live Match Carousel (Clean Touch / Trackpad / Drag Swipe) */}
      <section aria-label="Featured live match" className="space-y-3">
        {matchesQuery.isLoading ? (
          <LoadingSkeleton className="h-44 w-full rounded-[24px]" />
        ) : (
          <div
            ref={carouselRef}
            onScroll={handleCarouselScroll}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onClickCapture={handleClickCapture}
            className="flex overflow-x-auto snap-x snap-mandatory scroll-smooth no-scrollbar touch-pan-x select-none cursor-grab active:cursor-grabbing pb-2"
            role="region"
            aria-roledescription="carousel"
            aria-label="Live matches carousel"
          >
            {featuredMatches.map((match) => (
              <div key={match.id} className="w-full shrink-0 snap-center px-0.5">
                <MatchCard match={match} featured />
              </div>
            ))}
          </div>
        )}

        {/* Interactive carousel indicator dots */}
        <div className="flex items-center justify-center gap-1.5">
          {featuredMatches.map((match, idx) => {
            const isActive = idx === safeActiveSlide;
            return (
              <button
                key={match.id}
                type="button"
                onClick={() => scrollToSlide(idx)}
                aria-label={`Show live match ${idx + 1}: ${match.teamA.name} vs ${match.teamB.name}`}
                aria-current={isActive ? 'true' : undefined}
                className={`h-1.5 rounded-full transition-all duration-200 ${
                  isActive
                    ? 'w-6 bg-accent-cyan shadow-[0_0_10px_rgba(79,125,248,0.5)]'
                    : 'w-1.5 bg-border-strong hover:bg-text-muted'
                }`}
              />
            );
          })}
        </div>
      </section>

      {/* 2. Hero Cricket Hub Card (Full-Width Stadium Panorama + Overlay Options) */}
      <section aria-label="Krikbuzz Live hub">
        <div className="relative overflow-hidden rounded-[24px] border border-white/[0.12] bg-[#050609] min-h-[300px] sm:min-h-[360px] lg:min-h-[400px] flex items-end sm:items-center shadow-card">
          <img
            src={heroPhotoSrc}
            alt={`${activeFeaturedMatch.teamA.name} vs ${activeFeaturedMatch.teamB.name} stadium`}
            loading="eager"
            decoding="async"
            className="absolute inset-0 h-full w-full object-cover object-center contrast-[1.04] saturate-[1.06]"
          />
          <div className="absolute inset-0 bg-[#05070D]/45 bg-gradient-to-t from-[#05070D]/90 via-[#05070D]/45 to-[#05070D]/35 sm:bg-gradient-to-r sm:from-[#05070D]/85 sm:via-[#05070D]/50 sm:to-[#05070D]/25" />

          <div className="p-5 sm:p-8 space-y-3 relative z-10 max-w-xl">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#4F7DF8]/25 border border-[#4F7DF8]/45 backdrop-blur-md px-3 py-1 text-[11px] font-medium text-[#A9C2FF]">
              <Sparkles className="h-3.5 w-3.5" />
              Real-Time Match Centre
            </span>
            <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-white leading-tight">
              Your Ultimate <br className="hidden sm:block" />
              <span className="font-bold text-[#6B93FF]">Cricket Score Hub</span>
            </h1>
            <p className="text-xs sm:text-sm text-slate-200 max-w-md leading-relaxed">
              Ball-by-ball updates, live run predictions, fan chat, and grounded AI match insights.
            </p>
            <div className="pt-2 flex flex-wrap items-center gap-2.5 sm:gap-3">
              <Link
                to={`/matches/${activeFeaturedMatch.id}`}
                className="inline-flex items-center gap-2.5 rounded-full bg-white/10 backdrop-blur-md border border-white/20 pr-4 pl-1.5 py-1.5 text-xs font-semibold text-white hover:border-[#6B93FF] transition-colors"
              >
                <span className="h-8 w-8 rounded-full bg-gradient-to-br from-[#6B93FF] to-[#3456D1] flex items-center justify-center shadow-[0_0_16px_rgba(79,125,248,0.55)]">
                  <Check className="h-4 w-4 text-white" />
                </span>
                <span>Open Live Match</span>
                <ArrowRight className="h-3.5 w-3.5 text-slate-300" />
              </Link>

              <Link
                to="/rankings"
                className="inline-flex items-center gap-1.5 rounded-full bg-white/10 backdrop-blur-md border border-white/15 px-3.5 py-2.5 text-xs font-medium text-slate-100 hover:bg-white/15 transition-colors"
              >
                <Trophy className="h-3.5 w-3.5 text-[#6B93FF]" />
                <span>Predictions</span>
              </Link>

              <Link
                to={`/matches/${activeFeaturedMatch.id}?tab=commentary`}
                className="inline-flex items-center gap-1.5 rounded-full bg-white/10 backdrop-blur-md border border-white/15 px-3.5 py-2.5 text-xs font-medium text-slate-100 hover:bg-white/15 transition-colors"
              >
                <MessageSquare className="h-3.5 w-3.5 text-[#6B93FF]" />
                <span>Fan Chat</span>
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* 3. Other Live & Upcoming Matches (Horizontal Glass Cards) */}
      <section aria-label="Other matches" className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-base sm:text-lg font-semibold text-text-primary">
            Other Matches
          </h2>
          <Link
            to="/upcoming"
            className="text-xs font-medium text-text-secondary hover:text-accent-cyan transition-colors"
          >
            See all
          </Link>
        </div>

        <div className="flex gap-3 overflow-x-auto pb-1 snap-x sm:grid sm:grid-cols-3 sm:overflow-visible">
          {displayOtherMatches.map((match) => (
            <div key={match.id} className="min-w-[185px] sm:min-w-0 snap-start">
              <MatchCard match={match} compact />
            </div>
          ))}
        </div>
      </section>

      {/* 4. Latest Match Highlights (Night Wicket Celebration Banner) */}
      <section aria-label="Match highlights" className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-base sm:text-lg font-semibold text-text-primary">
            Latest Highlights
          </h2>
          <Link
            to="/live"
            className="text-xs font-medium text-text-secondary hover:text-accent-cyan transition-colors"
          >
            See all
          </Link>
        </div>

        <div className="group relative overflow-hidden rounded-[22px] border border-white/[0.12] bg-[#0B101F] min-h-[240px] sm:aspect-[21/10] flex flex-col justify-between">
          <img
            src={highlightPhotoSrc}
            alt={`${activeFeaturedMatch.teamA.name} vs ${activeFeaturedMatch.teamB.name} match highlights`}
            loading="eager"
            decoding="async"
            className="absolute inset-0 h-full w-full object-cover object-center contrast-[1.04] saturate-[1.06] transition-transform duration-500 group-hover:scale-[1.03]"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#06080D]/90 via-[#06080D]/25 to-[#06080D]/35" />

          {/* Top Live Context Pills */}
          <div className="relative z-10 p-4 sm:p-5 flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-black/45 backdrop-blur-md border border-white/15 px-3 py-1 text-[11px] font-semibold text-white">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
              {activeFeaturedMatch.teamA.shortName} {activeFeaturedMatch.teamA.score ?? '—'}
              {activeFeaturedMatch.teamB.score ? ` · ${activeFeaturedMatch.teamB.shortName} ${activeFeaturedMatch.teamB.score}` : ''}
            </span>
            <span className="rounded-full bg-black/40 backdrop-blur-md border border-white/15 px-3 py-1 text-[11px] font-medium text-slate-200 truncate max-w-[220px]">
              {activeFeaturedMatch.venue}
            </span>
          </div>

          {/* Bottom Highlights Info + Live Stat Strip + Quick Action Sections */}
          <div className="relative z-10 p-4 sm:p-6 space-y-3.5">
            <div>
              <span className="inline-block rounded-full bg-[#4F7DF8]/25 border border-[#4F7DF8]/40 px-2.5 py-0.5 text-[10px] font-semibold text-[#93B4FF] mb-1.5">
                Live Commentary & Moments
              </span>
              <h3 className="font-display text-base sm:text-xl font-semibold text-white">
                {activeFeaturedMatch.teamA.name} vs {activeFeaturedMatch.teamB.name} — Key Turning Points
              </h3>
              {activeFeaturedMatch.situation && (
                <p className="text-xs text-slate-200 mt-0.5 truncate">
                  {activeFeaturedMatch.situation}
                </p>
              )}
            </div>

            {activeInnings && (
              <div className="grid grid-cols-3 gap-2 max-w-xl">
                <div className="rounded-xl bg-black/45 backdrop-blur-md border border-white/15 px-3 py-2">
                  <p className="text-[10px] uppercase tracking-wider text-slate-300">Run Rate</p>
                  <p className="font-mono tabular-nums text-xs sm:text-sm font-bold text-white mt-0.5">
                    {activeInnings.runRate.toFixed(2)}
                  </p>
                </div>
                <div className="rounded-xl bg-black/45 backdrop-blur-md border border-white/15 px-3 py-2 min-w-0">
                  <p className="text-[10px] uppercase tracking-wider text-slate-300 truncate">Top Batter</p>
                  <p className="text-xs sm:text-sm font-semibold text-white truncate mt-0.5">
                    {topBatter ? `${topBatter.batter.split(' ').at(-1)} ${topBatter.runs}(${topBatter.ballsFaced})` : '—'}
                  </p>
                </div>
                <div className="rounded-xl bg-black/45 backdrop-blur-md border border-white/15 px-3 py-2 min-w-0">
                  <p className="text-[10px] uppercase tracking-wider text-slate-300 truncate">Top Bowler</p>
                  <p className="text-xs sm:text-sm font-semibold text-white truncate mt-0.5">
                    {topBowler ? `${topBowler.bowler.split(' ').at(-1)} ${topBowler.wickets}-${topBowler.runsConceded}` : '—'}
                  </p>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              <Link
                to={`/matches/${activeFeaturedMatch.id}?tab=commentary`}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#4F7DF8] hover:bg-[#3B6AF0] px-3.5 py-1.5 text-xs font-semibold text-white transition-colors shadow-sm"
              >
                <span>Commentary</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
              <Link
                to={`/matches/${activeFeaturedMatch.id}?tab=scorecard`}
                className="inline-flex items-center rounded-full bg-white/10 hover:bg-white/20 backdrop-blur-md border border-white/15 px-3.5 py-1.5 text-xs font-medium text-white transition-colors"
              >
                Full Scorecard
              </Link>
              <Link
                to={`/matches/${activeFeaturedMatch.id}?tab=ask`}
                className="inline-flex items-center rounded-full bg-white/10 hover:bg-white/20 backdrop-blur-md border border-white/15 px-3.5 py-1.5 text-xs font-medium text-white transition-colors"
              >
                Ask AI
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* 5. Matchday Pulse & Top Performers Summary */}
      <MatchdayInsightsSection
        liveMatchesCount={liveMatches.length}
        upcomingMatchesCount={upcomingMatches.length}
        activeMatch={activeFeaturedMatch}
        activeInnings={activeInnings}
      />
    </ResponsiveContainer>
  );
}

export default HomePage;
