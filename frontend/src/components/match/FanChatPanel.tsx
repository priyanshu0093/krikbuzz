import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Send } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Avatar } from '@/components/ui/Avatar';
import { ApiClientError } from '@/services/apiClient';
import {
  fetchChatHistory,
  sendChatMessage,
  type BackendChatMessageDto,
} from '@/services/matchApi';
import { useAuthStore } from '@/store/authStore';

interface FanChatPanelProps {
  matchId: string;
  incomingMessages: BackendChatMessageDto[];
}

export function FanChatPanel({ matchId, incomingMessages }: FanChatPanelProps) {
  const authStatus = useAuthStore((s) => s.status);
  const [text, setText] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const historyQuery = useQuery({
    queryKey: ['match', matchId, 'chat'],
    queryFn: () => fetchChatHistory(matchId, undefined, 50),
    retry: 1,
  });

  // Merge history + real-time WS messages deduplicated by id
  const mergedMessages: BackendChatMessageDto[] = [];
  const seenIds = new Set<string>();
  for (const msg of [...(historyQuery.data?.messages ?? []), ...incomingMessages]) {
    if (!seenIds.has(msg.id)) {
      seenIds.add(msg.id);
      mergedMessages.push(msg);
    }
  }

  useEffect(() => {
    if (typeof bottomRef.current?.scrollIntoView === 'function') {
      bottomRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [mergedMessages.length]);

  const mutation = useMutation({
    mutationFn: (messageText: string) => sendChatMessage(matchId, messageText),
    onSuccess: () => {
      setText('');
      setErrorMsg(null);
      void historyQuery.refetch();
    },
    onError: (err) => {
      if (err instanceof ApiClientError) {
        if (err.status === 422) {
          setErrorMsg(err.message || 'Your message was rejected by AI moderation.');
          return;
        }
        if (err.status === 429) {
          setErrorMsg('Rate limit reached (max 5 messages per 10 seconds). Please wait a moment.');
          return;
        }
        setErrorMsg(err.message);
        return;
      }
      setErrorMsg('Could not send message. Please try again.');
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed) {
      setErrorMsg('Please enter a message before sending.');
      return;
    }
    if (trimmed.length > 500) {
      setErrorMsg('Message must be 500 characters or fewer.');
      return;
    }
    setErrorMsg(null);
    mutation.mutate(trimmed);
  };

  return (
    <section className="rounded-2xl kb-compact-card border border-border-subtle flex flex-col h-[460px]">
      <div className="px-4 sm:px-5 py-3.5 border-b border-border-subtle flex items-center justify-between">
        <div>
          <h2 className="font-display text-sm font-semibold text-text-primary">Fan Chat</h2>
          <p className="text-[11px] text-text-muted">AI-moderated live match room</p>
        </div>
        <span className="text-[11px] text-text-secondary">
          {mergedMessages.length} messages
        </span>
      </div>

      {/* Messages Feed */}
      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {historyQuery.isLoading ? (
          <p className="text-xs text-text-muted">Loading chat history...</p>
        ) : mergedMessages.length === 0 ? (
          <p className="text-xs text-text-muted text-center py-8">
            No fan messages yet. Start the conversation!
          </p>
        ) : (
          mergedMessages.map((msg) => (
            <div key={msg.id} className="flex items-start gap-2.5">
              <Avatar name={msg.user.name} size="sm" />
              <div className="min-w-0 flex-1 rounded-xl kb-pill border border-border-subtle px-3 py-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-text-primary truncate">
                    {msg.user.name}
                  </span>
                  <span className="text-[10px] text-text-muted shrink-0">
                    {new Date(msg.createdAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
                <p className="text-xs text-text-secondary mt-0.5 break-words">{msg.text}</p>
              </div>
            </div>
          ))
        )}
        <div ref={bottomRef} />
      </div>

      {/* Composer */}
      <div className="p-3 sm:p-4 border-t border-border-subtle space-y-2">
        {errorMsg && (
          <p role="alert" className="text-xs font-medium text-accent-live">
            {errorMsg}
          </p>
        )}

        {authStatus !== 'authenticated' ? (
          <div className="flex items-center justify-between gap-2 text-xs text-text-secondary">
            <span>Sign in to join fan chat.</span>
            <Link
              to="/login"
              className="rounded-lg bg-accent-cyan px-3 py-1.5 font-semibold text-white"
            >
              Sign In
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="flex items-center gap-2">
            <input
              type="text"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Say something about the match..."
              maxLength={500}
              disabled={mutation.isPending}
              className="flex-1 rounded-xl kb-pill border border-border-subtle px-3.5 py-2 text-xs sm:text-sm text-text-primary placeholder:text-text-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-cyan"
            />
            <button
              type="submit"
              disabled={mutation.isPending}
              aria-label="Send message"
              className="h-9 px-3.5 rounded-xl bg-accent-cyan text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:opacity-90 disabled:opacity-50 transition-opacity shrink-0"
            >
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{mutation.isPending ? 'Sending' : 'Send'}</span>
            </button>
          </form>
        )}
      </div>
    </section>
  );
}
