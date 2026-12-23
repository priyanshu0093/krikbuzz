import http from 'node:http';
import { aiQueueService } from './ai/aiQueue.service.js';
import { createApp } from './app.js';
import { env } from './config/env.js';
import { registerRuntimeMetricsSource } from './controllers/health.controller.js';
import { disconnectDatabase } from './database/prisma.js';
import { outboxPublisher } from './events/outbox.service.js';
import { chatRateLimiterStore } from './middleware/chatRateLimit.js';
import { redisCache } from './redis/redisCache.js';
import { simulatorLease } from './redis/simulatorLease.js';
import { chatService } from './services/chat.service.js';
import type { LeaderboardUpdateEvent } from './services/prediction.service.js';
import type { BallEventPayload } from './simulator/deliveryGenerator.js';
import { simulatorManager } from './simulator/simulatorManager.js';
import { logger } from './utils/logger.js';
import { attachWebSocketServer, type WsServerRuntime } from './ws/wsServer.js';

const SHUTDOWN_TIMEOUT_MS = 10_000;

const app = createApp();
const server = http.createServer(app);
server.requestTimeout = 30_000;
server.keepAliveTimeout = 65_000;
server.headersTimeout = 66_000;

let wsRuntime: WsServerRuntime | null = null;
let unsubscribeSimulator: (() => void) | null = null;
let unsubscribeLeaderboard: (() => void) | null = null;
let unsubscribeChat: (() => void) | null = null;
let unsubscribeCommentary: (() => void) | null = null;
let isShuttingDown = false;

function shutdown(signal: string): void {
  if (isShuttingDown) {
    return;
  }
  isShuttingDown = true;

  logger.info({ signal }, 'Shutdown signal received, closing HTTP and WebSocket servers');

  const forceExitTimer = setTimeout(() => {
    logger.error('Graceful shutdown timed out, forcing exit');
    process.exit(1);
  }, SHUTDOWN_TIMEOUT_MS);
  forceExitTimer.unref();

  if (unsubscribeSimulator) {
    unsubscribeSimulator();
    unsubscribeSimulator = null;
  }
  if (unsubscribeLeaderboard) {
    unsubscribeLeaderboard();
    unsubscribeLeaderboard = null;
  }
  if (unsubscribeChat) {
    unsubscribeChat();
    unsubscribeChat = null;
  }
  if (unsubscribeCommentary) {
    unsubscribeCommentary();
    unsubscribeCommentary = null;
  }
  aiQueueService.stop();
  outboxPublisher.stop();

  server.close((err) => {
    void (async () => {
      try {
        await simulatorManager.stopAll();
      } catch (simErr) {
        logger.error({ err: simErr }, 'Error while stopping match simulators');
      }

      try {
        if (wsRuntime) {
          await wsRuntime.close();
          wsRuntime = null;
        }
      } catch (wsErr) {
        logger.error({ err: wsErr }, 'Error while closing WebSocket server');
      }

      try {
        await disconnectDatabase();
      } catch (dbErr) {
        logger.error({ err: dbErr }, 'Error while disconnecting database');
      }

      clearTimeout(forceExitTimer);
      if (err) {
        logger.error({ err }, 'Error while closing HTTP server');
        process.exit(1);
      }
      logger.info('HTTP and WebSocket servers closed cleanly');
      process.exit(0);
    })();
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

process.on('unhandledRejection', (reason) => {
  logger.error({ err: reason }, 'Unhandled promise rejection');
});

process.on('uncaughtException', (err) => {
  logger.fatal({ err }, 'Uncaught exception, shutting down');
  shutdown('uncaughtException');
});

void (async () => {
  wsRuntime = await attachWebSocketServer(server);
  const redisPub = wsRuntime.redisBridge.getPublisherClient();
  chatRateLimiterStore.setRedisClient(redisPub);
  redisCache.setClient(redisPub);
  simulatorLease.setClient(redisPub);

  registerRuntimeMetricsSource({
    getWsMetrics: () => wsRuntime?.hub.getMetrics() ?? null,
    getRedisPublisher: () => wsRuntime?.redisBridge.getPublisherClient() ?? null,
    getRedisStatus: () => wsRuntime?.redisBridge.getStatus() ?? 'disabled',
  });

  if (env.DATABASE_URL && env.NODE_ENV !== 'test') {
    outboxPublisher.start(async (event) => {
      if (!wsRuntime) {
        return;
      }
      if (event.eventType === 'ball') {
        await wsRuntime.publishBall(event.payload as unknown as BallEventPayload);
      } else if (event.eventType === 'leaderboard') {
        await wsRuntime.publishLeaderboard(event.payload as unknown as LeaderboardUpdateEvent);
      }
    });
  }

  unsubscribeSimulator = simulatorManager.onBallPersisted((event) => {
    void wsRuntime?.publishBall(event);
    if (env.GEMINI_API_KEY) {
      void aiQueueService.enqueueBallCommentary(event).catch((err) => {
        logger.error({ err, matchId: event.matchId, seq: event.seq }, 'Failed to enqueue AI commentary');
      });
    }
  });
  unsubscribeLeaderboard = simulatorManager.onLeaderboardUpdated((event) => {
    void wsRuntime?.publishLeaderboard(event);
  });
  unsubscribeChat = chatService.onMessagePersisted((event) => {
    void wsRuntime?.publishChatMessage(event);
  });
  unsubscribeCommentary = aiQueueService.onCommentaryReady((event) => {
    void wsRuntime?.publishAICommentary(event);
  });

  server.listen(env.PORT, () => {
    logger.info(
      { port: env.PORT, env: env.NODE_ENV },
      'Krikbuzz Live backend server listening',
    );

    if (env.DATABASE_URL && env.NODE_ENV !== 'test') {
      if (env.GEMINI_API_KEY) {
        void aiQueueService.recoverPendingJobs().catch((err) => {
          logger.error({ err }, 'Failed to recover pending AI commentary jobs');
        });
      }
      void simulatorManager
        .recoverLiveMatches()
        .then((recovered) => {
          if (recovered.length > 0) {
            logger.info({ matches: recovered }, 'Recovered simulators for live matches');
          }
        })
        .catch((err) => {
          logger.error({ err }, 'Failed to recover live match simulators on startup');
        });
    }
  });
})();
