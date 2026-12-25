import { useQuery } from '@tanstack/react-query';
import { ExternalLink, Newspaper, RefreshCw } from 'lucide-react';
import { LoadingSkeleton } from '@/components/ui/LoadingSkeleton';
import { ResponsiveContainer } from '@/components/ui/ResponsiveContainer';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { EmptyState, ErrorState } from '@/components/ui/States';
import { fetchCricketNews } from '@/services/matchApi';

function formatRelativeTime(isoDate: string): string {
  const diffMs = Date.now() - new Date(isoDate).getTime();
  if (Number.isNaN(diffMs) || diffMs < 0) {
    return new Date(isoDate).toLocaleDateString();
  }
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 60) return `${Math.max(1, mins)}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return new Date(isoDate).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function NewsPage() {
  const newsQuery = useQuery({
    queryKey: ['cricket-news'],
    queryFn: fetchCricketNews,
    staleTime: 120_000,
    retry: 1,
  });

  const articles = newsQuery.data?.articles ?? [];

  return (
    <ResponsiveContainer className="py-6 sm:py-8 space-y-6 pb-24 md:pb-12">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <SectionHeader title="Cricket News" />
          <p className="text-xs sm:text-sm text-text-secondary mt-1">
            Day-by-day international cricket headlines and match stories
          </p>
        </div>
        <button
          type="button"
          onClick={() => void newsQuery.refetch()}
          disabled={newsQuery.isFetching}
          className="inline-flex items-center gap-1.5 rounded-full kb-pill border border-border-subtle px-3.5 py-2 text-xs font-medium text-text-secondary hover:text-text-primary transition-colors disabled:opacity-50"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${newsQuery.isFetching ? 'animate-spin text-accent-cyan' : ''}`}
            aria-hidden="true"
          />
          <span>Refresh</span>
        </button>
      </div>

      {newsQuery.isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2">
          {Array.from({ length: 6 }).map((_, i) => (
            <LoadingSkeleton key={i} className="h-44 rounded-2xl" />
          ))}
        </div>
      ) : newsQuery.isError ? (
        <ErrorState
          title="Could not load cricket news"
          description="Live news feed is temporarily unavailable."
          onRetry={() => void newsQuery.refetch()}
        />
      ) : articles.length === 0 ? (
        <EmptyState
          title="No news articles yet"
          description="Check back shortly for the latest international cricket stories."
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {articles.map((article) => (
            <a
              key={article.id}
              href={article.url}
              target="_blank"
              rel="noreferrer"
              className="group rounded-2xl kb-compact-card border border-border-subtle overflow-hidden flex flex-col justify-between transition-all hover:border-accent-cyan/50 shadow-sm"
            >
              <div>
                {article.imageUrl ? (
                  <div className="relative h-44 w-full bg-bg-elevated overflow-hidden">
                    <img
                      src={article.imageUrl}
                      alt={article.title}
                      loading="lazy"
                      className="h-full w-full object-cover object-center transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                  </div>
                ) : (
                  <div className="h-24 w-full bg-bg-elevated flex items-center justify-center text-text-muted">
                    <Newspaper className="h-6 w-6" aria-hidden="true" />
                  </div>
                )}

                <div className="p-4 sm:p-5 space-y-2">
                  <div className="flex items-center justify-between gap-2 text-[11px] text-text-muted">
                    <span className="font-semibold text-accent-cyan">{article.source}</span>
                    <span>{formatRelativeTime(article.publishedAt)}</span>
                  </div>
                  <h2 className="font-display text-sm sm:text-base font-semibold text-text-primary group-hover:text-accent-cyan transition-colors line-clamp-2">
                    {article.title}
                  </h2>
                  {article.summary && (
                    <p className="text-xs text-text-secondary leading-relaxed line-clamp-3">
                      {article.summary}
                    </p>
                  )}
                </div>
              </div>

              <div className="px-4 sm:px-5 pb-4 pt-2 border-t border-border-subtle flex items-center justify-between text-xs text-accent-cyan font-medium">
                <span>Read full story</span>
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </div>
            </a>
          ))}
        </div>
      )}
    </ResponsiveContainer>
  );
}

export default NewsPage;
