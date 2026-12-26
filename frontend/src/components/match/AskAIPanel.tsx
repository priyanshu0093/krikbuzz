import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Mic, MicOff, Send, Sparkles } from 'lucide-react';
import { Link } from 'react-router-dom';
import { ApiClientError } from '@/services/apiClient';
import { askMatchQuestion } from '@/services/matchApi';
import { useAuthStore } from '@/store/authStore';

interface AskAIPanelProps {
  matchId: string;
}

interface QAEntry {
  id: string;
  question: string;
  answer: string;
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
}

const SUGGESTED_QUESTIONS = [
  'What is the current score?',
  'Who is batting?',
  'Who is bowling?',
  'What is the current partnership?',
  'Who is the top scorer?',
  'Who has taken the most wickets?',
  'What is the current run rate?',
  'How many fours and sixes?',
  'Who got out so far?',
  'What is the target and runs needed?',
  'How many overs remaining?',
  'Who is in the playing squads?',
];

export function AskAIPanel({ matchId }: AskAIPanelProps) {
  const authStatus = useAuthStore((s) => s.status);
  const [question, setQuestion] = useState('');
  const [history, setHistory] = useState<QAEntry[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isListening, setIsListening] = useState(false);

  const SpeechRecognitionCtor =
    typeof window !== 'undefined'
      ? ((window as unknown as Record<string, unknown>)['SpeechRecognition'] as
          | (new () => SpeechRecognitionLike)
          | undefined) ??
        ((window as unknown as Record<string, unknown>)['webkitSpeechRecognition'] as
          | (new () => SpeechRecognitionLike)
          | undefined)
      : undefined;

  const mutation = useMutation({
    mutationFn: (q: string) => askMatchQuestion(matchId, q),
    onSuccess: (data, askedQuestion) => {
      setHistory((prev) => [
        ...prev,
        { id: `${Date.now()}`, question: askedQuestion, answer: data.answer },
      ]);
      setQuestion('');
      setErrorMsg(null);
    },
    onError: (err) => {
      if (err instanceof ApiClientError) {
        setErrorMsg(err.message);
      } else {
        setErrorMsg('Failed to get an answer from the match AI.');
      }
    },
  });

  const submitQuestion = (q: string) => {
    const trimmed = q.trim();
    if (!trimmed) {
      setErrorMsg('Please enter a match question.');
      return;
    }
    setErrorMsg(null);
    mutation.mutate(trimmed);
  };

  const handleVoiceAsk = () => {
    if (!SpeechRecognitionCtor || isListening) return;
    setErrorMsg(null);
    setIsListening(true);
    const recognition = new SpeechRecognitionCtor();
    recognition.lang = 'en-IN';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    recognition.onresult = (event) => {
      const transcript = event.results[0]?.[0]?.transcript?.trim() ?? '';
      if (transcript) {
        setQuestion(transcript);
        submitQuestion(transcript);
      }
    };
    recognition.onerror = () => {
      setIsListening(false);
      setErrorMsg('Voice recognition could not capture audio.');
    };
    recognition.onend = () => {
      setIsListening(false);
    };
    recognition.start();
  };

  return (
    <section className="rounded-2xl kb-compact-card border border-border-subtle p-5 space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-base font-semibold text-text-primary">
            Ask the Match AI
          </h2>
          <p className="text-xs text-text-secondary mt-0.5">
            Grounded answers computed strictly from persisted match records.
          </p>
        </div>
        <Sparkles className="h-5 w-5 text-accent-cyan shrink-0" aria-hidden="true" />
      </div>

      {/* Suggested Questions */}
      <div className="flex flex-wrap gap-2">
        {SUGGESTED_QUESTIONS.map((q) => (
          <button
            key={q}
            type="button"
            disabled={mutation.isPending || authStatus !== 'authenticated'}
            onClick={() => submitQuestion(q)}
            className="rounded-full kb-pill border border-border-subtle px-3 py-1.5 text-xs text-text-secondary hover:text-text-primary hover:border-border-strong disabled:opacity-50 transition-colors"
          >
            {q}
          </button>
        ))}
      </div>

      {/* Session Q&A Window */}
      <div className="space-y-3 min-h-[200px] max-h-[420px] overflow-y-auto pr-1 rounded-xl border border-border-subtle/70 bg-bg-elevated/40 p-3.5">
        {history.length === 0 ? (
          <div className="h-full min-h-[168px] flex flex-col items-center justify-center text-center px-4 space-y-1.5">
            <p className="text-xs sm:text-sm font-medium text-text-secondary">
              Tap a quick question above or ask anything about live match stats, batters, bowlers, or cricket rules.
            </p>
            <p className="text-[11px] text-text-muted">
              Answers are strictly verified against live match records.
            </p>
          </div>
        ) : (
          history.map((item) => (
            <div
              key={item.id}
              className="rounded-xl kb-pill border border-border-subtle p-3.5 space-y-1.5"
            >
              <p className="text-xs font-semibold text-accent-cyan">Q: {item.question}</p>
              <p className="text-xs sm:text-sm text-text-primary leading-relaxed">{item.answer}</p>
            </div>
          ))
        )}
      </div>

      {errorMsg && (
        <p role="alert" className="text-xs font-medium text-accent-live">
          {errorMsg}
        </p>
      )}

      {authStatus !== 'authenticated' ? (
        <div className="rounded-xl kb-pill border border-border-subtle p-3.5 flex items-center justify-between gap-3 text-xs">
          <span className="text-text-secondary">Sign in to ask AI match statistics questions.</span>
          <Link
            to="/login"
            className="rounded-lg bg-accent-cyan px-3.5 py-1.5 font-semibold text-white shrink-0"
          >
            Sign In
          </Link>
        </div>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submitQuestion(question);
          }}
          className="flex items-center gap-2"
        >
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask about scores, batters, bowlers, or run rate..."
            disabled={mutation.isPending}
            className="flex-1 rounded-xl kb-pill border border-border-subtle px-3.5 py-2.5 text-xs sm:text-sm text-text-primary placeholder:text-text-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-cyan"
          />
          {SpeechRecognitionCtor && (
            <button
              type="button"
              onClick={handleVoiceAsk}
              disabled={mutation.isPending || isListening}
              aria-label="Voice Ask the Match"
              title="Ask with voice"
              className={`h-10 w-10 rounded-xl border flex items-center justify-center transition-colors shrink-0 ${
                isListening
                  ? 'bg-accent-live/20 border-accent-live text-accent-live animate-pulse'
                  : 'kb-pill border-border-subtle text-text-secondary hover:text-text-primary'
              }`}
            >
              {isListening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
            </button>
          )}
          <button
            type="submit"
            disabled={mutation.isPending}
            className="h-10 px-4 rounded-xl bg-accent-cyan text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:opacity-90 disabled:opacity-50 transition-opacity shrink-0"
          >
            <Send className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{mutation.isPending ? 'Thinking...' : 'Ask'}</span>
          </button>
        </form>
      )}
    </section>
  );
}
