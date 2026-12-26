import { useEffect, useRef, useState } from 'react';
import { frontendEnv } from '@/config/env';
import { ApiClientError } from '@/services/apiClient';
import {
  requestWsTicket,
  type BackendBallDto,
  type BackendChatMessageDto,
  type BackendLeaderboardEntry,
} from '@/services/matchApi';
import { useAuthStore } from '@/store/authStore';

export type WsConnectionStatus =
  | 'idle'
  | 'auth_required'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'offline'
  | 'disconnected';

export interface WsAICommentaryEvent {
  type: 'ai_commentary';
  matchId: string;
  ballSeq: number;
  text: string;
}

interface UseMatchWebSocketOptions {
  matchId: string;
  initialSince?: number;
  enabled?: boolean;
  onBall?: (ball: BackendBallDto) => void;
  onGapDetected?: (sinceSeq: number) => void;
  onAICommentary?: (event: WsAICommentaryEvent) => void;
  onChatMessage?: (message: BackendChatMessageDto) => void;
  onLeaderboard?: (leaderboard: BackendLeaderboardEntry[]) => void;
  onScoreUpdate?: () => void;
}

const MAX_BACKOFF_MS = 30_000;
const MAX_SEEN_SEQS = 600;

export function useMatchWebSocket({
  matchId,
  initialSince = 0,
  enabled = true,
  onBall,
  onGapDetected,
  onAICommentary,
  onChatMessage,
  onLeaderboard,
  onScoreUpdate,
}: UseMatchWebSocketOptions) {
  const authStatus = useAuthStore((s) => s.status);
  const [status, setStatus] = useState<WsConnectionStatus>('idle');
  const [lastSeq, setLastSeq] = useState<number>(initialSince);

  const lastSeqRef = useRef<number>(initialSince);
  const seenSeqsRef = useRef<Set<number>>(new Set());

  const callbacksRef = useRef({
    onBall,
    onGapDetected,
    onAICommentary,
    onChatMessage,
    onLeaderboard,
    onScoreUpdate,
  });
  callbacksRef.current = {
    onBall,
    onGapDetected,
    onAICommentary,
    onChatMessage,
    onLeaderboard,
    onScoreUpdate,
  };

  useEffect(() => {
    if (initialSince > lastSeqRef.current) {
      lastSeqRef.current = initialSince;
      setLastSeq(initialSince);
    }
  }, [initialSince]);

  useEffect(() => {
    if (!enabled || !matchId) {
      setStatus('idle');
      return;
    }

    if (authStatus !== 'authenticated') {
      setStatus('auth_required');
      return;
    }

    let cancelled = false;
    let ws: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let attempt = 0;

    const clearReconnectTimer = () => {
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
    };

    const closeCurrentSocket = () => {
      if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
        ws.close();
      }
      ws = null;
    };

    const scheduleReconnect = () => {
      if (cancelled) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        setStatus('offline');
        return;
      }
      clearReconnectTimer();
      attempt += 1;
      const baseDelay = Math.min(1000 * 2 ** (attempt - 1), MAX_BACKOFF_MS);
      const jitter = Math.floor(Math.random() * 500);
      setStatus('reconnecting');
      reconnectTimer = window.setTimeout(() => {
        void connect();
      }, baseDelay + jitter);
    };

    const connect = async () => {
      if (cancelled) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        setStatus('offline');
        return;
      }

      setStatus(attempt === 0 ? 'connecting' : 'reconnecting');

      try {
        await requestWsTicket();
      } catch (err) {
        if (cancelled) return;
        if (err instanceof ApiClientError && err.status === 401) {
          setStatus('auth_required');
          return;
        }
        scheduleReconnect();
        return;
      }

      if (cancelled) return;

      const wsUrl = `${frontendEnv.VITE_WS_BASE_URL.replace(/\/$/, '')}/ws?matchId=${encodeURIComponent(
        matchId,
      )}&since=${lastSeqRef.current}`;

      try {
        ws = new WebSocket(wsUrl);
      } catch {
        scheduleReconnect();
        return;
      }

      ws.onopen = () => {
        if (cancelled) return;
        attempt = 0;
        setStatus('connected');
      };

      ws.onmessage = (event) => {
        if (cancelled) return;
        try {
          const payload = JSON.parse(String(event.data)) as Record<string, unknown>;
          const type = payload['type'];

          if (type === 'ball' && typeof payload['seq'] === 'number') {
            const seq = payload['seq'];
            if (seq <= lastSeqRef.current || seenSeqsRef.current.has(seq)) {
              return;
            }
            if (lastSeqRef.current > 0 && seq > lastSeqRef.current + 1) {
              callbacksRef.current.onGapDetected?.(lastSeqRef.current);
            }
            seenSeqsRef.current.add(seq);
            if (seenSeqsRef.current.size > MAX_SEEN_SEQS) {
              const cutoff = seq - 500;
              for (const s of seenSeqsRef.current) {
                if (s < cutoff) seenSeqsRef.current.delete(s);
              }
            }
            lastSeqRef.current = seq;
            setLastSeq(seq);
            callbacksRef.current.onBall?.(payload as unknown as BackendBallDto);
          } else if (type === 'ai_commentary') {
            callbacksRef.current.onAICommentary?.(payload as unknown as WsAICommentaryEvent);
          } else if (type === 'chat_message' && payload['message']) {
            callbacksRef.current.onChatMessage?.(
              payload['message'] as unknown as BackendChatMessageDto,
            );
          } else if (type === 'leaderboard' && Array.isArray(payload['leaderboard'])) {
            callbacksRef.current.onLeaderboard?.(
              payload['leaderboard'] as unknown as BackendLeaderboardEntry[],
            );
          } else if (type === 'score_update') {
            callbacksRef.current.onScoreUpdate?.();
          }
        } catch {
          // Ignore malformed non-JSON frames
        }
      };

      ws.onerror = () => {
        // Error will be followed by onclose
      };

      ws.onclose = () => {
        if (cancelled) return;
        scheduleReconnect();
      };
    };

    const handleOffline = () => {
      if (cancelled) return;
      clearReconnectTimer();
      closeCurrentSocket();
      setStatus('offline');
    };

    const handleOnline = () => {
      if (cancelled) return;
      clearReconnectTimer();
      attempt = 0;
      void connect();
    };

    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);

    void connect();

    return () => {
      cancelled = true;
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
      clearReconnectTimer();
      closeCurrentSocket();
      setStatus('disconnected');
    };
  }, [matchId, enabled, authStatus]);

  return { status, lastSeq };
}
