import { useMemo, useState } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import { PlayerCard } from '@/components/cricket/PlayerCard';
import { ResponsiveContainer } from '@/components/ui/ResponsiveContainer';
import { SearchInput } from '@/components/ui/SearchInput';
import { EmptyState } from '@/components/ui/States';
import {
  DEMO_PLAYER_PROFILES,
  type PlayerRoleCategory,
} from '@/data/demoShowcase';

type RoleFilter = 'All' | PlayerRoleCategory;
type SortOption = 'name' | 'matches' | 'runs' | 'wickets';

const ROLE_FILTERS: RoleFilter[] = ['All', 'Batter', 'Bowler', 'All-rounder', 'Wicketkeeper'];

export function PlayersDirectoryPage() {
  const [search, setSearch] = useState('');
  const [countryFilter, setCountryFilter] = useState<string>('All');
  const [roleFilter, setRoleFilter] = useState<RoleFilter>('All');
  const [sortBy, setSortBy] = useState<SortOption>('name');

  const countries = useMemo(() => {
    const unique = Array.from(new Set(DEMO_PLAYER_PROFILES.map((p) => p.country)));
    return ['All', ...unique];
  }, []);

  const filteredPlayers = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = DEMO_PLAYER_PROFILES.filter((p) => {
      if (countryFilter !== 'All' && p.country !== countryFilter) return false;
      if (roleFilter !== 'All' && p.roleCategory !== roleFilter) return false;
      if (q && !p.name.toLowerCase().includes(q) && !p.country.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'matches') {
        const aTotal = a.formats.Test.matches + a.formats.ODI.matches + a.formats.T20.matches;
        const bTotal = b.formats.Test.matches + b.formats.ODI.matches + b.formats.T20.matches;
        return bTotal - aTotal;
      }
      if (sortBy === 'runs') {
        const aRuns = a.formats.Test.runs + a.formats.ODI.runs + a.formats.T20.runs;
        const bRuns = b.formats.Test.runs + b.formats.ODI.runs + b.formats.T20.runs;
        return bRuns - aRuns;
      }
      if (sortBy === 'wickets') {
        const aWkts = a.formats.Test.wickets + a.formats.ODI.wickets + a.formats.T20.wickets;
        const bWkts = b.formats.Test.wickets + b.formats.ODI.wickets + b.formats.T20.wickets;
        return bWkts - aWkts;
      }
      return a.name.localeCompare(b.name);
    });
  }, [search, countryFilter, roleFilter, sortBy]);

  const resetFilters = () => {
    setSearch('');
    setCountryFilter('All');
    setRoleFilter('All');
    setSortBy('name');
  };

  return (
    <ResponsiveContainer className="py-5 sm:py-8 space-y-6 pb-24 md:pb-10">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-text-primary">
            Players
          </h1>
          <p className="text-xs sm:text-sm text-text-secondary mt-1">
            Prototype player directory — click any player to view career stats and match history.
          </p>
        </div>
        <span className="rounded-full kb-pill border border-border-subtle px-3 py-1 text-[11px] font-medium text-text-muted">
          Prototype Data
        </span>
      </div>

      {/* Search, Country, Role & Sort Controls */}
      <div className="rounded-2xl kb-compact-card border border-border-subtle p-4 space-y-4">
        <div className="grid gap-3 md:grid-cols-[1fr_auto_auto]">
          <SearchInput
            value={search}
            onChange={setSearch}
            placeholder="Search player by name or country..."
          />

          <label className="flex items-center gap-2 text-xs text-text-secondary">
            <span className="shrink-0">Country:</span>
            <select
              value={countryFilter}
              onChange={(e) => setCountryFilter(e.target.value)}
              aria-label="Filter by country"
              className="rounded-xl kb-pill border border-border-subtle px-3 py-2 text-xs font-medium text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-cyan"
            >
              {countries.map((c) => (
                <option key={c} value={c} className="bg-bg-elevated text-text-primary">
                  {c}
                </option>
              ))}
            </select>
          </label>

          <label className="flex items-center gap-2 text-xs text-text-secondary">
            <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortOption)}
              aria-label="Sort players"
              className="rounded-xl kb-pill border border-border-subtle px-3 py-2 text-xs font-medium text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-cyan"
            >
              <option value="name" className="bg-bg-elevated text-text-primary">
                Sort: Name (A–Z)
              </option>
              <option value="matches" className="bg-bg-elevated text-text-primary">
                Sort: Most Matches
              </option>
              <option value="runs" className="bg-bg-elevated text-text-primary">
                Sort: Most Runs
              </option>
              <option value="wickets" className="bg-bg-elevated text-text-primary">
                Sort: Most Wickets
              </option>
            </select>
          </label>
        </div>

        {/* Role Filter Pills */}
        <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by role">
          {ROLE_FILTERS.map((role) => {
            const active = roleFilter === role;
            return (
              <button
                key={role}
                type="button"
                onClick={() => setRoleFilter(role)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-medium border transition-colors ${
                  active
                    ? 'bg-accent-cyan border-accent-cyan text-white'
                    : 'kb-pill border-border-subtle text-text-secondary hover:text-text-primary'
                }`}
              >
                {role}
              </button>
            );
          })}
        </div>
      </div>

      {/* Responsive Player Grid */}
      {filteredPlayers.length === 0 ? (
        <EmptyState
          title="No matching players"
          description="Try clearing your search or changing the country and role filters."
          action={
            <button
              type="button"
              onClick={resetFilters}
              className="rounded-xl bg-accent-cyan px-4 py-2 text-xs font-semibold text-white hover:opacity-90 transition-opacity"
            >
              Reset Filters
            </button>
          }
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filteredPlayers.map((player) => {
            const t20 = player.formats.T20;
            const statLabel =
              player.roleCategory === 'Bowler'
                ? `T20I: ${t20.wickets} wkts · ECO ${t20.economy}`
                : `T20I: ${t20.runs} runs · SR ${t20.strikeRate}`;
            return <PlayerCard key={player.id} player={player} statLabel={statLabel} />;
          })}
        </div>
      )}
    </ResponsiveContainer>
  );
}

export default PlayersDirectoryPage;
