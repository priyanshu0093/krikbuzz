import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Lock, Minus, Plus, Sparkles, Trophy } from 'lucide-react';
import { Link } from 'react-router-dom';
import { ApiClientError } from '@/services/apiClient';
import {
  fetchMatchLeaderboard,
  fetchMyPredictions,
  submitPrediction,
  type PredictionBucket,
} from '@/services/matchApi';
import { useAuthStore } from '@/store/authStore';

interface PredictionsPanelProps {
  matchId: string;
  currentInnings: number;
  currentCompletedOvers: number;
}

const BUCKET_OPTIONS: Array<{
  value: PredictionBucket;
  label: string;
  hint: string;
}> = [
  { value: '0-5', label: '0–5', hint: 'Tight Over' },
  { value: '6-10', label: '6–10', hint: 'Balanced' },
  { value: '11+', label: '11+', hint: 'Big Over' },
];

export function PredictionsPanel({
  matchId,
  currentInnings,
  currentCompletedOvers,
}: PredictionsPanelProps) {
  const authStatus = useAuthStore((s) => s.status);
  const queryClient = useQueryClient();

  const nextAvailableOver = Math.max(1, currentCompletedOvers + 2);
  const [selectedInnings, setSelectedInnings] = useState<number>(currentInnings || 1);
  const [selectedOver, setSelectedOver] = useState<number>(nextAvailableOver);
  const [selectedBucket, setSelectedBucket] = useState<PredictionBucket>('6-10');
  const [feedback, setFeedback] = useState<string | null>(null);

  const myPredictionsQuery = useQuery({
    queryKey: ['match', matchId, 'predictions', 'me'],
    queryFn: () => fetchMyPredictions(matchId),
    enabled: authStatus === 'authenticated',
    retry: 1,
  });

  const leaderboardQuery = useQuery({
    queryKey: ['match', matchId, 'leaderboard'],
    queryFn: () => fetchMatchLeaderboard(matchId, 1, 5),
    retry: 1,
  });

  const existingForTarget = myPredictionsQuery.data?.predictions.find(
    (p) => p.inningsNumber === selectedInnings && p.overNumber === selectedOver,
  );

  const mutation = useMutation({
    mutationFn: () =>
      submitPrediction(matchId, {
        innings: selectedInnings,
        over: selectedOver,
        bucket: selectedBucket,
      }),
    onSuccess: () => {
      setFeedback(`Prediction locked in for Innings ${selectedInnings}, Over ${selectedOver}.`);
      void queryClient.invalidateQueries({ queryKey: ['match', matchId, 'predictions', 'me'] });
      void queryClient.invalidateQueries({ queryKey: ['match', matchId, 'leaderboard'] });
    },
    onError: (err) => {
      if (err instanceof ApiClientError) {
        setFeedback(err.message);
      } else {
        setFeedback('Could not submit prediction. Please try again.');
      }
    },
  });

  const predictions = myPredictionsQuery.data?.predictions ?? [];
  const quickOvers = [nextAvailableOver, nextAvailableOver + 1, nextAvailableOver + 2];

  return (
    <div className="grid gap-5 lg:grid-cols-[1.2fr_1fr] items-start">
      {/* Submission Card */}
      <section className="rounded-[24px] kb-glass-card border border-border-subtle p-5 sm:p-6 space-y-5 shadow-card">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-accent-cyan/15 border border-accent-cyan/30 px-2.5 py-0.5 text-[10px] font-semibold text-accent-cyan">
              <Sparkles className="h-3 w-3" aria-hidden="true" />
              Live Over Challenge
            </div>
            <h2 className="font-display text-lg font-semibold text-text-primary">
              Over Run Prediction
            </h2>
            <p className="text-xs text-text-secondary">
              Lock your prediction before the over begins.
            </p>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <span className="rounded-full bg-accent-cricket/15 border border-accent-cricket/35 px-2.5 py-1 text-[10px] font-semibold text-accent-cricketHover">
              +10 pts Exact
            </span>
            <span className="rounded-full kb-pill border border-border-subtle px-2.5 py-1 text-[10px] font-semibold text-text-secondary">
              +3 pts Near
            </span>
          </div>
        </div>

        {authStatus !== 'authenticated' ? (
          <div className="rounded-2xl kb-compact-card border border-border-subtle p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <p className="text-sm font-semibold text-text-primary">
                Join the live prediction leaderboard
              </p>
              <p className="text-xs text-text-secondary">
                Sign in with your fan account to predict runs in upcoming overs.
              </p>
            </div>
            <Link
              to="/login"
              className="rounded-full bg-gradient-to-r from-[#5B86FF] to-[#3456D1] px-5 py-2.5 text-xs font-semibold text-white shadow-[0_4px_14px_rgba(79,125,248,0.4)] hover:opacity-95 transition-opacity"
            >
              Sign In to Predict
            </Link>
          </div>
        ) : (
          <div className="space-y-5">
            {/* Innings + Target Over Selector */}
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <span className="text-xs text-text-secondary font-medium">Innings</span>
                <div className="grid grid-cols-2 gap-2 rounded-xl kb-compact-card p-1 border border-border-subtle">
                  {[1, 2].map((inn) => {
                    const active = selectedInnings === inn;
                    return (
                      <button
                        key={inn}
                        type="button"
                        onClick={() => {
                          setSelectedInnings(inn);
                          setFeedback(null);
                        }}
                        className={`rounded-lg py-2 text-xs font-semibold transition-all ${
                          active
                            ? 'bg-accent-cyan text-white shadow-sm'
                            : 'text-text-secondary hover:text-text-primary'
                        }`}
                      >
                        {inn === 1 ? '1st Innings' : '2nd Innings'}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-text-secondary font-medium">Target Over</span>
                  <div className="flex items-center gap-1">
                    {quickOvers.map((ov) => (
                      <button
                        key={ov}
                        type="button"
                        onClick={() => {
                          setSelectedOver(ov);
                          setFeedback(null);
                        }}
                        className={`rounded-full px-2 py-0.5 text-[10px] font-mono font-semibold border transition-colors ${
                          selectedOver === ov
                            ? 'border-accent-cyan/50 bg-accent-cyan/15 text-accent-cyan'
                            : 'border-border-subtle kb-pill text-text-muted hover:text-text-primary'
                        }`}
                      >
                        Ov {ov}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 rounded-xl kb-compact-card border border-border-subtle p-1">
                  <button
                    type="button"
                    aria-label="Decrease target over"
                    onClick={() => {
                      setSelectedOver((prev) => Math.max(1, prev - 1));
                      setFeedback(null);
                    }}
                    className="h-8 w-8 rounded-lg kb-pill flex items-center justify-center text-text-secondary hover:text-text-primary transition-colors"
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <input
                    type="number"
                    aria-label="Target Over"
                    min={1}
                    max={50}
                    value={selectedOver}
                    onChange={(e) => {
                      setSelectedOver(Math.max(1, Number(e.target.value) || 1));
                      setFeedback(null);
                    }}
                    className="w-full bg-transparent text-center text-sm font-mono font-bold text-text-primary focus-visible:outline-none"
                  />
                  <button
                    type="button"
                    aria-label="Increase target over"
                    onClick={() => {
                      setSelectedOver((prev) => Math.min(50, prev + 1));
                      setFeedback(null);
                    }}
                    className="h-8 w-8 rounded-lg kb-pill flex items-center justify-center text-text-secondary hover:text-text-primary transition-colors"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>

            {/* Runs Bucket Cards */}
            <div className="space-y-2">
              <span className="text-xs text-text-secondary font-medium">
                Runs in Over {selectedOver}
              </span>
              <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
                {BUCKET_OPTIONS.map((option) => {
                  const active = selectedBucket === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      disabled={Boolean(existingForTarget)}
                      onClick={() => setSelectedBucket(option.value)}
                      className={`rounded-2xl p-3.5 sm:p-4 text-center border transition-all duration-200 ${
                        active
                          ? 'bg-gradient-to-br from-[#5B86FF] to-[#3456D1] border-[#6B93FF] text-white shadow-[0_6px_18px_rgba(79,125,248,0.35)] -translate-y-0.5'
                          : 'kb-compact-card border-border-subtle text-text-primary hover:border-accent-cyan/45'
                      } disabled:opacity-50 disabled:translate-y-0`}
                    >
                      <div className="font-mono text-base sm:text-lg font-bold">
                        {option.label}
                      </div>
                      <div
                        className={`text-[11px] mt-0.5 ${
                          active ? 'text-blue-100' : 'text-text-secondary'
                        }`}
                      >
                        {option.hint}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {existingForTarget ? (
              <div className="rounded-2xl kb-compact-card border border-accent-cyan/30 p-4 flex items-center justify-between gap-3 text-xs">
                <span className="inline-flex items-center gap-2 text-text-primary font-medium">
                  <Lock className="h-4 w-4 text-accent-cyan shrink-0" />
                  <span>
                    Predicted <strong>{existingForTarget.bucket}</strong> for Over{' '}
                    {existingForTarget.overNumber} ({existingForTarget.status})
                  </span>
                </span>
                <span className="font-mono font-bold text-accent-cyan shrink-0">
                  {existingForTarget.points} pts
                </span>
              </div>
            ) : (
              <button
                type="button"
                disabled={mutation.isPending}
                onClick={() => mutation.mutate()}
                className="w-full rounded-full bg-gradient-to-r from-[#5B86FF] to-[#3456D1] py-3 text-sm font-semibold text-white shadow-[0_6px_18px_rgba(79,125,248,0.35)] hover:opacity-95 disabled:opacity-50 transition-all"
              >
                {mutation.isPending
                  ? 'Submitting...'
                  : `Submit Prediction · Over ${selectedOver} (${selectedBucket})`}
              </button>
            )}

            {feedback && (
              <p
                role="status"
                className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                  mutation.isError ? 'text-accent-live' : 'text-accent-cricketHover'
                }`}
              >
                {!mutation.isError && <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />}
                <span>{feedback}</span>
              </p>
            )}
          </div>
        )}
      </section>

      {/* My Predictions + Match Leaderboard */}
      <div className="space-y-5">
        {authStatus === 'authenticated' && (
          <section className="rounded-[24px] kb-compact-card border border-border-subtle p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-sm font-semibold text-text-primary">
                My Predictions
              </h3>
              <span className="text-[11px] font-mono text-text-muted">
                {predictions.length} total
              </span>
            </div>
            {predictions.length === 0 ? (
              <p className="text-xs text-text-muted py-2">
                No predictions submitted for this match yet.
              </p>
            ) : (
              <div className="divide-y divide-border-subtle">
                {predictions.slice(0, 6).map((p) => {
                  const statusStyle =
                    p.status === 'SCORED'
                      ? 'bg-accent-cricket/15 text-accent-cricketHover border-accent-cricket/30'
                      : p.status === 'LOCKED'
                        ? 'bg-amber-500/15 text-amber-400 border-amber-500/30'
                        : 'bg-accent-cyan/15 text-accent-cyan border-accent-cyan/30';
                  return (
                    <div
                      key={p.id}
                      className="py-2.5 flex items-center justify-between text-xs gap-2"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-semibold text-text-primary">
                          Inn {p.inningsNumber} · Ov {p.overNumber}
                        </span>
                        <span className="rounded-md kb-pill border border-border-subtle px-2 py-0.5 font-mono text-[11px] font-semibold text-accent-cyan">
                          {p.bucket}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${statusStyle}`}
                        >
                          {p.status}
                        </span>
                        <span className="font-mono font-bold text-text-primary min-w-[42px] text-right">
                          {p.points} pts
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        <section className="rounded-[24px] kb-compact-card border border-border-subtle p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Trophy className="h-4 w-4 text-accent-cyan" aria-hidden="true" />
              <h3 className="font-display text-sm font-semibold text-text-primary">
                Match Leaderboard
              </h3>
            </div>
            <Link to="/rankings" className="text-xs font-medium text-accent-cyan hover:underline">
              Full Rankings →
            </Link>
          </div>
          {!leaderboardQuery.data || leaderboardQuery.data.leaderboard.length === 0 ? (
            <p className="text-xs text-text-muted py-2">No scored predictions yet.</p>
          ) : (
            <div className="divide-y divide-border-subtle">
              {leaderboardQuery.data.leaderboard.map((row) => {
                const rankBadge =
                  row.rank === 1
                    ? 'bg-amber-500/20 text-amber-400 border-amber-500/35'
                    : row.rank === 2
                      ? 'bg-slate-400/20 text-slate-300 border-slate-400/35'
                      : row.rank === 3
                        ? 'bg-orange-500/20 text-orange-400 border-orange-500/35'
                        : 'kb-pill text-text-secondary border-border-subtle';
                return (
                  <div
                    key={row.userId}
                    className="py-2.5 flex items-center justify-between text-xs gap-2"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`h-6 w-6 rounded-full border font-mono text-[11px] font-bold flex items-center justify-center shrink-0 ${rankBadge}`}
                      >
                        {row.rank}
                      </span>
                      <span className="text-text-primary font-medium truncate">{row.name}</span>
                    </div>
                    <span className="font-mono font-bold text-text-primary shrink-0">
                      {row.totalPoints} pts
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
