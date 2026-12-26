import type http from 'node:http';
import type { Duplex } from 'node:stream';
import type { PrismaClient } from '@prisma/client';
import { WebSocketServer } from 'ws';
import type { AICommentaryEvent } from '../ai/aiQueue.service.js';
import { env, isRedisEnabled } from '../config/env.js';
import type { ChatBroadcastEvent } from '../services/chat.service.js';
import type { LeaderboardUpdateEvent } from '../services/prediction.service.js';
import type { BallEventPayload } from '../simulator/deliveryGenerator.js';
import { logger } from '../utils/logger.js';
import { RedisPubSubBridge } from './redisPubSub.js';
import { authenticateWsUpgrade, WsHandshakeError } from './wsAuth.js';
import { WsHub } from './wsHub.js';

export interface WsServerRuntime {
  wss: WebSocketServer;
  hub: WsHub;
  redisBridge: RedisPubSubBridge;
  publishBall: (event: BallEventPayload) => Promise<void>;
  publishLeaderboard: (event: LeaderboardUpdateEvent) => Promise<void>;
  publishChatMessage: (event: ChatBroadcastEvent) => Promise<void>;
  publishAICommentary: (event: AICommentaryEvent) => Promise<void>;
  close: () => Promise<void>;
}

function rejectUpgrade(socket: Duplex, statusCode: number, message: string): void {
  const statusText =
    statusCode === 400
      ? 'Bad Request'
      : statusCode === 401
        ? 'Unauthorized'
        : statusCode === 403
          ? 'Forbidden'
          : statusCode === 404
            ? 'Not Found'
            : 'Internal Server Error';

  socket.write(
    `HTTP/1.1 ${statusCode} ${statusText}\r\nConnection: close\r\nContent-Type: text/plain\r\n\r\n${message}`,
  );
  socket.destroy();
}

export async function attachWebSocketServer(
  httpServer: http.Server,
  options: {
    client?: PrismaClient;
    redisUrl?: string;
    heartbeatIntervalMs?: number;
  } = {},
): Promise<WsServerRuntime> {
  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: env.WS_MAX_MESSAGE_BYTES,
  });

  const hub = new WsHub();
  const redisBridge = new RedisPubSubBridge();

  hub.startHeartbeat(options.heartbeatIntervalMs ?? env.WS_HEARTBEAT_INTERVAL_MS);

  const explicitRedisUrl = options.redisUrl;
  const shouldConnectRedis =
    explicitRedisUrl !== undefined
      ? Boolean(explicitRedisUrl)
      : isRedisEnabled();
  const redisUrl = explicitRedisUrl ?? env.REDIS_URL;

  if (shouldConnectRedis && redisUrl) {
    try {
      await Promise.race([
        redisBridge.connect(
          redisUrl,
          (remoteEvent) => {
            hub.broadcastBall(remoteEvent);
          },
          (remoteLeaderboard) => {
            hub.broadcastLeaderboard(remoteLeaderboard);
          },
          (remoteChat) => {
            hub.broadcastChatMessage(remoteChat);
          },
          (remoteCommentary) => {
            hub.broadcastAICommentary(remoteCommentary);
          },
        ),
        new Promise<never>((_resolve, reject) => {
          const timer = setTimeout(() => reject(new Error('Redis startup connection timeout')), 3500);
          timer.unref();
        }),
      ]);
    } catch (err) {
      await redisBridge.disconnect();
      redisBridge.markUnavailable();
      logger.error({ err }, 'Failed to connect Redis Pub/Sub bridge; continuing in single-instance mode');
    }
  }

  httpServer.on('upgrade', (req, socket, head) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    if (url.pathname !== '/ws') {
      rejectUpgrade(socket, 404, 'Not found');
      return;
    }

    void (async () => {
      try {
        const auth = await authenticateWsUpgrade(req, options.client);
        wss.handleUpgrade(req, socket, head, (ws) => {
          void hub.handleConnection(ws, auth, options.client);
        });
      } catch (err) {
        if (err instanceof WsHandshakeError) {
          logger.warn(
            { statusCode: err.statusCode, reason: err.message },
            'WebSocket upgrade rejected',
          );
          rejectUpgrade(socket, err.statusCode, err.message);
          return;
        }
        logger.error({ err }, 'Unexpected WebSocket upgrade error');
        rejectUpgrade(socket, 500, 'Internal server error');
      }
    })();
  });

  const publishBall = async (event: BallEventPayload): Promise<void> => {
    hub.broadcastBall(event);
    await redisBridge.publishBall(event);
  };

  const publishLeaderboard = async (event: LeaderboardUpdateEvent): Promise<void> => {
    hub.broadcastLeaderboard(event);
    await redisBridge.publishLeaderboard(event);
  };

  const publishChatMessage = async (event: ChatBroadcastEvent): Promise<void> => {
    hub.broadcastChatMessage(event);
    await redisBridge.publishChatMessage(event);
  };

  const publishAICommentary = async (event: AICommentaryEvent): Promise<void> => {
    hub.broadcastAICommentary(event);
    await redisBridge.publishAICommentary(event);
  };

  const close = async (): Promise<void> => {
    await hub.closeAll();
    await redisBridge.disconnect();
    await new Promise<void>((resolve) => {
      wss.close(() => resolve());
    });
  };

  return {
    wss,
    hub,
    redisBridge,
    publishBall,
    publishLeaderboard,
    publishChatMessage,
    publishAICommentary,
    close,
  };
}
