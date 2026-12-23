import type { PrismaClient } from '@prisma/client';
import { chatModerationService } from '../ai/chatModeration.service.js';
import {
  chatRepository,
  matchRepository,
  userRepository,
  type ChatHistoryPage,
  type ChatMessageWithUser,
} from '../repositories/index.js';
import { NotFoundError, UnauthorizedError } from '../utils/errors.js';

export interface ChatBroadcastEvent {
  type: 'chat_message';
  message: ChatMessageWithUser;
}

export type ChatMessageListener = (event: ChatBroadcastEvent) => void;

export class ChatService {
  private readonly listeners = new Set<ChatMessageListener>();

  onMessagePersisted(listener: ChatMessageListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emitMessagePersisted(event: ChatBroadcastEvent): void {
    for (const listener of this.listeners) {
      listener(event);
    }
  }

  async sendMessage(
    input: { userId: string; matchId: string; text: string },
    client?: PrismaClient,
  ): Promise<ChatMessageWithUser> {
    const [match, user] = await Promise.all([
      matchRepository.findById(input.matchId, client),
      userRepository.findById(input.userId, client),
    ]);

    if (!match) {
      throw new NotFoundError(`Match not found: ${input.matchId}`);
    }
    if (!user || !user.isActive) {
      throw new UnauthorizedError('Account is inactive or no longer exists');
    }

    const moderation = await chatModerationService.moderate(input.text);

    const persisted = await chatRepository.createApproved(
      {
        userId: user.id,
        matchId: match.id,
        text: input.text,
        moderationProvider: moderation.provider,
        moderationReason: moderation.reason || null,
        moderationTimestamp: new Date(),
      },
      client,
    );

    this.emitMessagePersisted({
      type: 'chat_message',
      message: persisted,
    });

    return persisted;
  }

  async getHistory(
    matchId: string,
    options: { cursor?: string; limit?: number } = {},
    client?: PrismaClient,
  ): Promise<ChatHistoryPage> {
    const match = await matchRepository.findById(matchId, client);
    if (!match) {
      throw new NotFoundError(`Match not found: ${matchId}`);
    }

    return chatRepository.findHistoryByMatch(matchId, options, client);
  }
}

export const chatService = new ChatService();
