import crypto from 'node:crypto';
import { Redis } from 'ioredis';
import type { AICommentaryEvent } from '../ai/aiQueue.service.js';
import type { ChatBroadcastEvent } from '../services/chat.service.js';
import type { LeaderboardUpdateEvent } from '../services/prediction.service.js';
import type { BallEventPayload } from '../simulator/deliveryGenerator.js';
import { logger } from '../utils/logger.js';

const CHANNEL_PREFIX = 'krikbuzz:match:';
const CHANNEL_SUFFIX = ':balls';

export function getMatchChannel(matchId: string): string {
  return `${CHANNEL_PREFIX}${matchId}${CHANNEL_SUFFIX}`;
}

interface RedisMatchEnvelope {
  originInstanceId: string;
  event: BallEventPayload | LeaderboardUpdateEvent | ChatBroadcastEvent | AICommentaryEvent;
}

export type RemoteBallHandler = (event: BallEventPayload) => void;
export type RemoteLeaderboardHandler = (event: LeaderboardUpdateEvent) => void;
export type RemoteChatHandler = (event: ChatBroadcastEvent) => void;
export type RemoteCommentaryHandler = (event: AICommentaryEvent) => void;

export type RedisBridgeStatus =
  | 'disabled'
  | 'connecting'
  | 'ready'
  | 'reconnecting'
  | 'unavailable'
  | 'disconnected';

export class RedisPubSubBridge {
  public readonly instanceId = crypto.randomUUID();
  private pub: Redis | null = null;
  private sub: Redis | null = null;
  private status: RedisBridgeStatus = 'disabled';

  getStatus(): RedisBridgeStatus {
    return this.status;
  }

  markUnavailable(): void {
    this.status = 'unavailable';
  }

  getPublisherClient(): Redis | null {
    return this.pub;
  }

  async connect(
    redisUrl: string,
    onRemoteBall: RemoteBallHandler,
    onRemoteLeaderboard?: RemoteLeaderboardHandler,
    onRemoteChat?: RemoteChatHandler,
    onRemoteCommentary?: RemoteCommentaryHandler,
  ): Promise<void> {
    if (this.pub || this.sub) {
      return;
    }

    this.status = 'connecting';

    const retryStrategy = (times: number): number => {
      const delay = Math.min(times * 250, 5000);
      return delay;
    };

    this.pub = new Redis(redisUrl, {
      lazyConnect: true,
      connectTimeout: 3000,
      maxRetriesPerRequest: 3,
      retryStrategy,
    });

    this.sub = new Redis(redisUrl, {
      lazyConnect: true,
      connectTimeout: 3000,
      maxRetriesPerRequest: null,
      retryStrategy,
    });

    this.pub.on('error', (err) => {
      if (this.status === 'connecting') {
        this.status = 'unavailable';
      }
      logger.error({ err, role: 'publisher' }, 'Redis publisher error');
    });
    this.pub.on('reconnecting', () => {
      this.status = 'reconnecting';
      logger.warn({ role: 'publisher' }, 'Redis publisher reconnecting');
    });

    this.sub.on('error', (err) => {
      if (this.status === 'connecting') {
        this.status = 'unavailable';
      }
      logger.error({ err, role: 'subscriber' }, 'Redis subscriber error');
    });
    this.sub.on('reconnecting', () => {
      this.status = 'reconnecting';
      logger.warn({ role: 'subscriber' }, 'Redis subscriber reconnecting');
    });
    this.sub.on('ready', () => {
      this.status = 'ready';
      logger.info({ instanceId: this.instanceId }, 'Redis Pub/Sub subscriber ready');
    });

    this.sub.on('pmessage', (_pattern, _channel, message) => {
      try {
        const parsed = JSON.parse(message) as RedisMatchEnvelope;
        if (parsed.originInstanceId === this.instanceId) {
          return;
        }
        if (parsed.event?.type === 'ball') {
          onRemoteBall(parsed.event);
        } else if (parsed.event?.type === 'leaderboard' && onRemoteLeaderboard) {
          onRemoteLeaderboard(parsed.event);
        } else if (parsed.event?.type === 'chat_message' && onRemoteChat) {
          onRemoteChat(parsed.event);
        } else if (parsed.event?.type === 'ai_commentary' && onRemoteCommentary) {
          onRemoteCommentary(parsed.event);
        }
      } catch (err) {
        logger.error({ err }, 'Failed to parse Redis Pub/Sub message');
      }
    });

    await Promise.all([this.pub.connect(), this.sub.connect()]);
    await this.sub.psubscribe(`${CHANNEL_PREFIX}*${CHANNEL_SUFFIX}`);
    this.status = 'ready';
    logger.info({ instanceId: this.instanceId }, 'Redis Pub/Sub bridge connected');
  }

  async publishLeaderboard(event: LeaderboardUpdateEvent): Promise<void> {
    await this.publishEvent(event.matchId, event);
  }

  async publishChatMessage(event: ChatBroadcastEvent): Promise<void> {
    await this.publishEvent(event.message.matchId, event);
  }

  async publishAICommentary(event: AICommentaryEvent): Promise<void> {
    await this.publishEvent(event.matchId, event);
  }

  async publishBall(event: BallEventPayload): Promise<void> {
    await this.publishEvent(event.matchId, event);
  }

  private async publishEvent(
    matchId: string,
    event: BallEventPayload | LeaderboardUpdateEvent | ChatBroadcastEvent | AICommentaryEvent,
  ): Promise<void> {
    if (!this.pub || this.pub.status !== 'ready') {
      return;
    }

    const envelope: RedisMatchEnvelope = {
      originInstanceId: this.instanceId,
      event,
    };

    try {
      await this.pub.publish(getMatchChannel(matchId), JSON.stringify(envelope));
    } catch (err) {
      logger.error({ err, matchId, type: event.type }, 'Failed to publish event to Redis');
    }
  }

  async disconnect(): Promise<void> {
    const clients = [this.sub, this.pub].filter((c): c is Redis => c !== null);
    this.sub = null;
    this.pub = null;
    this.status = 'disconnected';

    await Promise.all(
      clients.map(async (client) => {
        try {
          await client.quit();
        } catch {
          client.disconnect();
        }
      }),
    );
  }
}
