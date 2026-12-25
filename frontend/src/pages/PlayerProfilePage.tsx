import { useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { Avatar } from '@/components/ui/Avatar';
import { ResponsiveContainer } from '@/components/ui/ResponsiveContainer';
import { EmptyState } from '@/components/ui/States';
import {
  DEMO_PLAYER_PROFILES,
  type CricketFormat,
} from '@/data/demoShowcase';

const FORMAT_TABS: CricketFormat[] = ['Test', 'ODI', 'T20'];

export function PlayerProfilePage() {
  const { playerId } = useParams();
  const [format, setFormat] = useState<CricketFormat>('T20');

  const player = playerId
    ? DEMO_PLAYER_PROFILES.find((p) => p.id === playerId)
    : DEMO_PLAYER_PROFILES[0];

  if (!player) {
    return (
      <ResponsiveContainer className="py-10">
        <EmptyState
          title="Player profile not found"
          description="The requested player could not be found in the prototype directory."
          action={
            <Link
              to="/players"
              className="rounded-xl bg-accent-cyan px-4 py-2 text-xs font-semibold text-white"
            >
              Back to Players
            </Link>
          }
        />
      </ResponsiveContainer>
    );
  }

  const activeStats = player.formats[format];
  const isBowler = player.roleCategory === 'Bowler';

  return (
    <ResponsiveContainer className="py-5 sm:py-7 space-y-6 pb-24 md:pb-10">
      <div className="flex items-center justify-between gap-3">
        <Link
          to="/players"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-text-secondary hover:text-text-primary transition-colors"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>All Players</span>
        </Link>
        <span className="rounded-full kb-pill border border-border-subtle px-3 py-0.5 text-[11px] font-medium text-text-muted">
          Prototype Profile
        </span>
      </div>

      {/* Hero Header */}
      <section className="rounded-2xl kb-glass-card border border-border-subtle p-5 sm:p-7 shadow-card">
        <div className="grid gap-6 md:grid-cols-[200px_1fr] items-center">
          <div className="flex justify-center">
            {player.imageUrl ? (
              <img
                src={player.imageUrl}
                alt={player.name}
                className="h-48 w-48 sm:h-52 sm:w-52 rounded-2xl object-cover object-top border border-border-subtle bg-[#05070D]"
              />
            ) : (
              <div className="h-44 w-44 rounded-2xl kb-pill border border-border-subtle flex items-center justify-center">
                <Avatar name={player.name} size="lg" />
              </div>
            )}
          </div>

          <div className="space-y-4 text-center md:text-left">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-accent-cyan">
                {player.country} · {player.role}
              </p>
              <h1 className="font-display text-2xl sm:text-4xl font-bold text-text-primary tracking-tight mt-1">
                {player.name}
              </h1>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-left">
              <div className="rounded-xl kb-pill border border-border-subtle p-3">
                <p className="text-[11px] text-text-muted">Team</p>
                <p className="text-xs sm:text-sm font-semibold text-text-primary mt-0.5">
                  {player.team}
                </p>
              </div>
              <div className="rounded-xl kb-pill border border-border-subtle p-3">
                <p className="text-[11px] text-text-muted">Born</p>
                <p className="text-xs sm:text-sm font-semibold text-text-primary mt-0.5">
                  {player.dateOfBirth}
                </p>
              </div>
              <div className="rounded-xl kb-pill border border-border-subtle p-3">
                <p className="text-[11px] text-text-muted">Batting Style</p>
                <p className="text-xs sm:text-sm font-semibold text-text-primary mt-0.5 truncate">
                  {player.battingStyle}
                </p>
              </div>
              <div className="rounded-xl kb-pill border border-border-subtle p-3">
                <p className="text-[11px] text-text-muted">Bowling Style</p>
                <p className="text-xs sm:text-sm font-semibold text-text-primary mt-0.5 truncate">
                  {player.bowlingStyle}
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Format Tabs & Career Statistics */}
      <section className="rounded-2xl kb-compact-card border border-border-subtle p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border-subtle pb-3">
          <h2 className="font-display text-base font-semibold text-text-primary">
            Career Statistics
          </h2>
          <div className="flex gap-2" role="tablist" aria-label="Cricket formats">
            {FORMAT_TABS.map((tab) => {
              const active = format === tab;
              return (
                <button
                  key={tab}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setFormat(tab)}
                  className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-accent-cyan text-white'
                      : 'kb-pill text-text-secondary hover:text-text-primary'
                  }`}
                >
                  {tab}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="rounded-xl kb-pill border border-border-subtle p-3.5">
            <p className="text-[11px] text-text-secondary">Matches</p>
            <p className="font-mono tabular-nums text-2xl font-bold text-text-primary mt-0.5">
              {activeStats.matches}
            </p>
          </div>

          {isBowler ? (
            <>
              <div className="rounded-xl kb-pill border border-border-subtle p-3.5">
                <p className="text-[11px] text-text-secondary">Wickets</p>
                <p className="font-mono tabular-nums text-2xl font-bold text-accent-cyan mt-0.5">
                  {activeStats.wickets}
                </p>
              </div>
              <div className="rounded-xl kb-pill border border-border-subtle p-3.5">
                <p className="text-[11px] text-text-secondary">Economy</p>
                <p className="font-mono tabular-nums text-2xl font-bold text-text-primary mt-0.5">
                  {activeStats.economy}
                </p>
              </div>
              <div className="rounded-xl kb-pill border border-border-subtle p-3.5">
                <p className="text-[11px] text-text-secondary">Best Bowling</p>
                <p className="font-mono tabular-nums text-2xl font-bold text-text-primary mt-0.5">
                  {activeStats.bestBowling}
                </p>
              </div>
            </>
          ) : (
            <>
              <div className="rounded-xl kb-pill border border-border-subtle p-3.5">
                <p className="text-[11px] text-text-secondary">Runs</p>
                <p className="font-mono tabular-nums text-2xl font-bold text-accent-cyan mt-0.5">
                  {activeStats.runs.toLocaleString()}
                </p>
              </div>
              <div className="rounded-xl kb-pill border border-border-subtle p-3.5">
                <p className="text-[11px] text-text-secondary">Average</p>
                <p className="font-mono tabular-nums text-2xl font-bold text-text-primary mt-0.5">
                  {activeStats.battingAvg}
                </p>
              </div>
              <div className="rounded-xl kb-pill border border-border-subtle p-3.5">
                <p className="text-[11px] text-text-secondary">Strike Rate</p>
                <p className="font-mono tabular-nums text-2xl font-bold text-text-primary mt-0.5">
                  {activeStats.strikeRate}
                </p>
              </div>
            </>
          )}
        </div>
      </section>

      {/* Batting & Bowling Records + Recent Performances */}
      <div className="grid gap-5 lg:grid-cols-2">
        {/* Batting & Bowling Records across Formats */}
        <section className="rounded-2xl kb-compact-card border border-border-subtle overflow-hidden">
          <div className="px-5 py-3.5 border-b border-border-subtle">
            <h2 className="font-display text-sm font-semibold text-text-primary">
              Batting & Bowling Records
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-border-subtle text-[11px] uppercase tracking-wider text-text-muted">
                  <th className="py-2.5 pl-5 pr-2">Format</th>
                  <th className="py-2.5 px-2 text-right">Mat</th>
                  <th className="py-2.5 px-2 text-right">Runs</th>
                  <th className="py-2.5 px-2 text-right">100/50</th>
                  <th className="py-2.5 pl-2 pr-5 text-right">Wkts</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle">
                {FORMAT_TABS.map((fmt) => {
                  const row = player.formats[fmt];
                  return (
                    <tr key={fmt}>
                      <td className="py-2.5 pl-5 pr-2 font-semibold text-text-primary">{fmt}</td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-text-secondary">
                        {row.matches}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-text-primary">
                        {row.runs}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-text-secondary">
                        {row.hundreds}/{row.fifties}
                      </td>
                      <td className="py-2.5 pl-2 pr-5 text-right font-mono tabular-nums text-text-primary">
                        {row.wickets}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {/* Recent Performances */}
        <section className="rounded-2xl kb-compact-card border border-border-subtle p-5 space-y-3">
          <h2 className="font-display text-sm font-semibold text-text-primary">
            Recent Performances
          </h2>
          <div className="divide-y divide-border-subtle">
            {player.recentPerformances.map((perf, idx) => (
              <div
                key={`${perf.opponent}-${idx}`}
                className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3 text-xs"
              >
                <div>
                  <p className="font-semibold text-text-primary">{perf.opponent}</p>
                  <p className="text-text-muted">
                    {perf.format} · {perf.venue}
                  </p>
                </div>
                <span className="font-mono font-semibold text-accent-cyan shrink-0">
                  {perf.summary}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Match History */}
      <section className="rounded-2xl kb-compact-card border border-border-subtle overflow-hidden">
        <div className="px-5 py-3.5 border-b border-border-subtle">
          <h2 className="font-display text-sm font-semibold text-text-primary">Match History</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-border-subtle text-[11px] uppercase tracking-wider text-text-muted">
                <th className="py-2.5 pl-5 pr-2">Match</th>
                <th className="py-2.5 px-2">Format</th>
                <th className="py-2.5 pl-2 pr-5 text-right">Performance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-subtle">
              {player.matchHistory.map((row, idx) => (
                <tr key={`${row.match}-${idx}`}>
                  <td className="py-2.5 pl-5 pr-2 font-medium text-text-primary">{row.match}</td>
                  <td className="py-2.5 px-2 text-text-secondary">{row.format}</td>
                  <td className="py-2.5 pl-2 pr-5 text-right font-mono font-semibold text-accent-cyan">
                    {row.performance}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </ResponsiveContainer>
  );
}

export default PlayerProfilePage;
