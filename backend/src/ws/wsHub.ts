import type { Ball, PrismaClient } from '@prisma/client';
import { WebSocket } from 'ws';
import { env } from '../config/env.js';
import type { AICommentaryEvent } from '../ai/aiQueue.service.js';
import { ballRepository, inningsRepository } from '../repositories/index.js';
import type { ChatBroadcastEvent } from '../services/chat.service.js';
import type { LeaderboardUpdateEvent } from '../services/prediction.service.js';
import type { BallEventPayload } from '../simulator/deliveryGenerator.js';
import { logger } from '../utils/logger.js';
import type { WsAuthenticatedClient } from './wsAuth.js';

type ClientStreamState = 'REPLAYING' | 'LIVE';

interface ClientConnection {
  ws: WebSocket;
  userId: string;
  ip: string;
  matchId: string;
  state: ClientStreamState;
  lastSentSeq: number;
  buffer: BallEventPayload[];
  isAlive: boolean;
}

export interface WsHubMetrics {
  activeConnections: number;
  connectionsByMatch: Record<string, number>;
  eventsBroadcast: number;
  replayCount: number;
  slowConsumersDisconnected: number;
  lastBroadcastLatencyMs: number;
}

function ballRowToEvent(ball: Ball, inningsNumber: number): BallEventPayload {
  return {
    type: 'ball',
    seq: ball.seq,
    matchId: ball.matchId,
    inningsNumber,
    overNumber: ball.overNumber,
    ballNumber: ball.ballNumber,
    batter: ball.batter,
    nonStriker: ball.nonStriker,
    bowler: ball.bowler,
    runs: ball.runs,
    extras: ball.extras,
    extraType: ball.extraType,
    totalRuns: ball.totalRuns,
    isLegal: ball.isLegal,
    isWicket: ball.isWicket,
    wicketType: ball.wicketType,
    dismissedPlayer: ball.dismissedPlayer,
    commentary: ball.commentary,
    createdAt: ball.createdAt.toISOString(),
  };
}

export class WsHub {
  private readonly matchSubscribers = new Map<string, Set<ClientConnection>>();
  private readonly userConnections = new Map<string, Set<ClientConnection>>();
  private readonly ipConnections = new Map<string, Set<ClientConnection>>();
  private heartbeatTimer: NodeJS.Timeout | null = null;
  private eventsBroadcast = 0;
  private replayCount = 0;
  private slowConsumersDisconnected = 0;
  private lastBroadcastLatencyMs = 0;

  startHeartbeat(intervalMs = env.WS_HEARTBEAT_INTERVAL_MS): void {
    if (this.heartbeatTimer) {
      return;
    }

    this.heartbeatTimer = setInterval(() => {
      for (const subscribers of this.matchSubscribers.values()) {
        for (const conn of subscribers) {
          if (!conn.isAlive) {
            logger.warn(
              { userId: conn.userId, matchId: conn.matchId },
              'Terminating unresponsive WebSocket client',
            );
            conn.ws.terminate();
            this.removeConnection(conn);
            continue;
          }
          conn.isAlive = false;
          if (conn.ws.readyState === WebSocket.OPEN) {
            conn.ws.ping();
          }
        }
      }
    }, intervalMs);
    this.heartbeatTimer.unref();
  }

  stopHeartbeat(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  async handleConnection(
    ws: WebSocket,
    auth: WsAuthenticatedClient,
    client?: PrismaClient,
  ): Promise<void> {
    const existingUserConns = this.userConnections.get(auth.userId);
    if (existingUserConns && existingUserConns.size >= env.WS_MAX_CONNECTIONS_PER_USER) {
      logger.warn({ userId: auth.userId }, 'Per-user WebSocket connection limit exceeded');
      ws.close(1008, 'Maximum concurrent WebSocket connections exceeded');
      return;
    }

    const existingIpConns = this.ipConnections.get(auth.ip);
    if (existingIpConns && existingIpConns.size >= env.WS_MAX_CONNECTIONS_PER_IP) {
      logger.warn({ ip: auth.ip }, 'Per-IP WebSocket connection limit exceeded');
      ws.close(1008, 'Maximum concurrent WebSocket connections per IP exceeded');
      return;
    }

    const conn: ClientConnection = {
      ws,
      userId: auth.userId,
      ip: auth.ip,
      matchId: auth.matchId,
      state: 'REPLAYING',
      lastSentSeq: auth.since,
      buffer: [],
      isAlive: true,
    };

    // Register BEFORE querying PostgreSQL so live balls arriving during replay are buffered
    this.addConnection(conn);

    ws.on('pong', () => {
      conn.isAlive = true;
    });

    ws.on('message', (raw) => {
      conn.isAlive = true;
      try {
        const text = raw.toString();
        const parsed = JSON.parse(text) as { type?: string };
        if (parsed?.type === 'ping' && conn.ws.readyState === WebSocket.OPEN) {
          conn.ws.send(JSON.stringify({ type: 'pong', ts: Date.now() }));
        }
      } catch {
        // Safely ignore malformed client messages without terminating stream
      }
    });

    ws.on('close', () => {
      this.removeConnection(conn);
    });

    ws.on('error', (err) => {
      logger.warn({ err, userId: conn.userId, matchId: conn.matchId }, 'WebSocket client error');
      this.removeConnection(conn);
    });

    await this.replayAndSwitchToLive(conn, client);
  }

  private async replayAndSwitchToLive(
    conn: ClientConnection,
    client?: PrismaClient,
  ): Promise<void> {
    const replayStartedAt = Date.now();
    let replayedEvents = 0;

    try {
      const db = client;
      let cursor = conn.lastSentSeq;
      const batchSize = 200;

      // Map inningsId -> inningsNumber once if any balls are replayed
      const inningsNumberById = new Map<string, number>();

      while (conn.ws.readyState === WebSocket.OPEN) {
        const rows = await ballRepository.findByMatchSinceSeq(
          conn.matchId,
          cursor,
          batchSize,
          db,
        );
        if (rows.length === 0) {
          break;
        }

        if (inningsNumberById.size === 0) {
          try {
            const inningsList = await inningsRepository.findByMatchId(conn.matchId, db);
            for (const inn of inningsList) {
              inningsNumberById.set(inn.id, inn.inningsNumber);
            }
          } catch (innErr) {
            logger.warn(
              { err: innErr, matchId: conn.matchId },
              'Could not load innings lookup during WS replay; defaulting inningsNumber to 1',
            );
          }
        }

        for (const row of rows) {
          if (conn.ws.readyState !== WebSocket.OPEN) {
            return;
          }
          if (row.seq <= conn.lastSentSeq) {
            continue;
          }
          const inningsNumber = inningsNumberById.get(row.inningsId) ?? 1;
          const event = ballRowToEvent(row, inningsNumber);
          const sent = this.sendToClient(conn, JSON.stringify(event), event.seq);
          if (!sent) {
            return;
          }
          replayedEvents += 1;
          cursor = row.seq;
        }

        if (rows.length < batchSize) {
          break;
        }
      }

      // Drain live events buffered during replay in ascending seq order, deduplicating
      conn.buffer.sort((a, b) => a.seq - b.seq);
      for (const bufferedEvent of conn.buffer) {
        if (conn.ws.readyState !== WebSocket.OPEN) {
          return;
        }
        if (bufferedEvent.seq <= conn.lastSentSeq) {
          continue;
        }
        const sent = this.sendToClient(conn, JSON.stringify(bufferedEvent), bufferedEvent.seq);
        if (!sent) {
          return;
        }
      }
      conn.buffer = [];
      conn.state = 'LIVE';

      if (replayedEvents > 0) {
        this.replayCount += replayedEvents;
        logger.info(
          {
            matchId: conn.matchId,
            userId: conn.userId,
            replayedEvents,
            durationMs: Date.now() - replayStartedAt,
            lastSentSeq: conn.lastSentSeq,
          },
          'WebSocket replay completed and switched to LIVE',
        );
      }
    } catch (err) {
      logger.error(
        { err, matchId: conn.matchId, userId: conn.userId },
        'WebSocket replay failed; closing connection',
      );
      if (conn.ws.readyState === WebSocket.OPEN) {
        conn.ws.close(1011, 'Replay failed');
      }
      this.removeConnection(conn);
    }
  }

  broadcastBall(event: BallEventPayload): void {
    const subscribers = this.matchSubscribers.get(event.matchId);
    if (!subscribers || subscribers.size === 0) {
      return;
    }

    const payload = JSON.stringify(event);
    const publishedAtMs = Date.parse(event.createdAt);

    for (const conn of subscribers) {
      if (conn.ws.readyState !== WebSocket.OPEN) {
        this.removeConnection(conn);
        continue;
      }

      if (event.seq <= conn.lastSentSeq) {
        continue;
      }

      if (conn.state === 'REPLAYING') {
        if (conn.buffer.length >= env.WS_MAX_BUFFER_SIZE) {
          this.slowConsumersDisconnected += 1;
          logger.warn(
            { userId: conn.userId, matchId: conn.matchId },
            'Replay buffer overflow; disconnecting slow consumer',
          );
          conn.ws.close(1013, 'Buffer overflow; reconnect with since parameter');
          this.removeConnection(conn);
          continue;
        }
        conn.buffer.push(event);
        continue;
      }

      if (this.sendToClient(conn, payload, event.seq)) {
        this.eventsBroadcast += 1;
      }
    }

    if (!Number.isNaN(publishedAtMs)) {
      this.lastBroadcastLatencyMs = Math.max(0, Date.now() - publishedAtMs);
      logger.debug(
        {
          matchId: event.matchId,
          seq: event.seq,
          subscribers: subscribers.size,
          fanoutAgeMs: this.lastBroadcastLatencyMs,
        },
        'Ball event fanned out',
      );
    }
  }

  broadcastLeaderboard(event: LeaderboardUpdateEvent): void {
    const subscribers = this.matchSubscribers.get(event.matchId);
    if (!subscribers || subscribers.size === 0) {
      return;
    }

    const payload = JSON.stringify(event);
    for (const conn of subscribers) {
      if (conn.ws.readyState !== WebSocket.OPEN) {
        this.removeConnection(conn);
        continue;
      }
      if (conn.state !== 'LIVE') {
        continue;
      }
      if (conn.ws.bufferedAmount > env.WS_MAX_BUFFERED_BYTES) {
        continue;
      }
      conn.ws.send(payload);
    }
  }

  broadcastChatMessage(event: ChatBroadcastEvent): void {
    this.broadcastLiveJson(event.message.matchId, JSON.stringify(event));
  }

  broadcastAICommentary(event: AICommentaryEvent): void {
    this.broadcastLiveJson(event.matchId, JSON.stringify(event));
  }

  private broadcastLiveJson(matchId: string, payload: string): void {
    const subscribers = this.matchSubscribers.get(matchId);
    if (!subscribers || subscribers.size === 0) {
      return;
    }

    for (const conn of subscribers) {
      if (conn.ws.readyState !== WebSocket.OPEN) {
        this.removeConnection(conn);
        continue;
      }
      if (conn.state !== 'LIVE') {
        continue;
      }
      if (conn.ws.bufferedAmount > env.WS_MAX_BUFFERED_BYTES) {
        continue;
      }
      conn.ws.send(payload);
    }
  }

  private sendToClient(conn: ClientConnection, serialized: string, seq: number): boolean {
    if (conn.ws.readyState !== WebSocket.OPEN) {
      return false;
    }

    if (conn.ws.bufferedAmount > env.WS_MAX_BUFFERED_BYTES) {
      this.slowConsumersDisconnected += 1;
      logger.warn(
        {
          userId: conn.userId,
          matchId: conn.matchId,
          bufferedAmount: conn.ws.bufferedAmount,
        },
        'Slow consumer detected; disconnecting for replay recovery',
      );
      conn.ws.close(1013, 'Slow consumer; reconnect with since parameter');
      this.removeConnection(conn);
      return false;
    }

    conn.ws.send(serialized);
    conn.lastSentSeq = seq;
    return true;
  }

  private addConnection(conn: ClientConnection): void {
    let matchSet = this.matchSubscribers.get(conn.matchId);
    if (!matchSet) {
      matchSet = new Set();
      this.matchSubscribers.set(conn.matchId, matchSet);
    }
    matchSet.add(conn);

    let userSet = this.userConnections.get(conn.userId);
    if (!userSet) {
      userSet = new Set();
      this.userConnections.set(conn.userId, userSet);
    }
    userSet.add(conn);

    let ipSet = this.ipConnections.get(conn.ip);
    if (!ipSet) {
      ipSet = new Set();
      this.ipConnections.set(conn.ip, ipSet);
    }
    ipSet.add(conn);
  }

  private removeConnection(conn: ClientConnection): void {
    const matchSet = this.matchSubscribers.get(conn.matchId);
    if (matchSet) {
      matchSet.delete(conn);
      if (matchSet.size === 0) {
        this.matchSubscribers.delete(conn.matchId);
      }
    }

    const userSet = this.userConnections.get(conn.userId);
    if (userSet) {
      userSet.delete(conn);
      if (userSet.size === 0) {
        this.userConnections.delete(conn.userId);
      }
    }

    const ipSet = this.ipConnections.get(conn.ip);
    if (ipSet) {
      ipSet.delete(conn);
      if (ipSet.size === 0) {
        this.ipConnections.delete(conn.ip);
      }
    }
  }

  async closeAll(): Promise<void> {
    this.stopHeartbeat();
    for (const subscribers of this.matchSubscribers.values()) {
      for (const conn of subscribers) {
        if (conn.ws.readyState === WebSocket.OPEN) {
          conn.ws.close(1001, 'Server shutting down');
        }
      }
    }
    this.matchSubscribers.clear();
    this.userConnections.clear();
    this.ipConnections.clear();
  }

  getMetrics(): WsHubMetrics {
    let activeConnections = 0;
    const connectionsByMatch: Record<string, number> = {};

    for (const [matchId, set] of this.matchSubscribers.entries()) {
      connectionsByMatch[matchId] = set.size;
      activeConnections += set.size;
    }

    return {
      activeConnections,
      connectionsByMatch,
      eventsBroadcast: this.eventsBroadcast,
      replayCount: this.replayCount,
      slowConsumersDisconnected: this.slowConsumersDisconnected,
      lastBroadcastLatencyMs: this.lastBroadcastLatencyMs,
    };
  }
}
