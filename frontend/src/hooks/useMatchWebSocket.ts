import { useEffect, useRef, useState } from 'react';
import { frontendEnv } from '@/config/env';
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
  onAICommentary?: (event: WsAICommentaryEvent) => void;
  onChatMessage?: (message: BackendChatMessageDto) => void;
  onLeaderboard?: (leaderboard: BackendLeaderboardEntry[]) => void;
  onScoreUpdate?: () => void;
}

const MAX_BACKOFF_MS = 30_000;

export function useMatchWebSocket({
  matchId,
  initialSince = 0,
  enabled = true,
  onBall,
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
    onAICommentary,
    onChatMessage,
    onLeaderboard,
    onScoreUpdate,
  });
  callbacksRef.current = { onBall, onAICommentary, onChatMessage, onLeaderboard, onScoreUpdate };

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

    const connect = async () => {
      if (cancelled) return;
      setStatus(attempt === 0 ? 'connecting' : 'reconnecting');

      try {
        await requestWsTicket();
      } catch {
        if (cancelled) return;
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
            seenSeqsRef.current.add(seq);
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

    const scheduleReconnect = () => {
      if (cancelled) return;
      attempt += 1;
      const delayMs = Math.min(1000 * 2 ** (attempt - 1), MAX_BACKOFF_MS);
      setStatus('reconnecting');
      reconnectTimer = window.setTimeout(() => {
        void connect();
      }, delayMs);
    };

    void connect();

    return () => {
      cancelled = true;
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
      }
      if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
        ws.close();
      }
      setStatus('disconnected');
    };
  }, [matchId, enabled, authStatus]);

  return { status, lastSeq };
}
