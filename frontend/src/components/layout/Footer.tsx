import { Link } from 'react-router-dom';
import { ResponsiveContainer } from '@/components/ui/ResponsiveContainer';

export function Footer() {
  return (
    <footer className="border-t border-border-subtle bg-bg-elevated/60 mt-12 pb-20 md:pb-8">
      <ResponsiveContainer className="py-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2">
            <span className="h-6 w-6 rounded-lg bg-accent-cricket flex items-center justify-center text-white font-display font-bold text-xs">
              KB
            </span>
            <span className="font-display font-bold text-sm text-text-primary">
              Krikbuzz Live
            </span>
          </div>
          <p className="text-xs text-text-muted max-w-md">
            Real-time cricket match centre built for the India AI Open hackathon. Live scores,
            predictions, fan chat, and grounded AI insights.
          </p>
        </div>

        <nav aria-label="Footer" className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-text-secondary">
          <Link to="/" className="hover:text-text-primary">
            Home
          </Link>
          <Link to="/live" className="hover:text-text-primary">
            Live Matches
          </Link>
          <Link to="/upcoming" className="hover:text-text-primary">
            Upcoming
          </Link>
          <Link to="/rankings" className="hover:text-text-primary">
            Rankings
          </Link>
          <Link to="/players" className="hover:text-text-primary">
            Players
          </Link>
          <Link to="/venues" className="hover:text-text-primary">
            Venues
          </Link>
        </nav>
      </ResponsiveContainer>
    </footer>
  );
}
