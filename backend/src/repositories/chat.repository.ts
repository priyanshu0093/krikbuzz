import { getPrismaClient } from '../database/prisma.js';
import type { DbClient } from '../database/transaction.js';

export interface CreateApprovedChatInput {
  userId: string;
  matchId: string;
  text: string;
  moderationProvider: string;
  moderationReason?: string | null;
  moderationTimestamp: Date;
}

export interface ChatMessageWithUser {
  id: string;
  matchId: string;
  user: {
    id: string;
    name: string;
  };
  text: string;
  createdAt: string;
}

export interface ChatHistoryPage {
  messages: ChatMessageWithUser[];
  nextCursor: string | null;
  hasMore: boolean;
}

export class ChatRepository {
  async createApproved(
    input: CreateApprovedChatInput,
    db: DbClient = getPrismaClient(),
  ): Promise<ChatMessageWithUser> {
    const created = await db.chatMessage.create({
      data: {
        userId: input.userId,
        matchId: input.matchId,
        text: input.text,
        moderationStatus: 'APPROVED',
        moderationProvider: input.moderationProvider,
        moderationReason: input.moderationReason ?? null,
        moderationTimestamp: input.moderationTimestamp,
      },
      select: {
        id: true,
        matchId: true,
        text: true,
        createdAt: true,
        user: {
          select: {
            id: true,
            name: true,
          },
        },
      },
    });

    return {
      id: created.id,
      matchId: created.matchId,
      user: created.user,
      text: created.text,
      createdAt: created.createdAt.toISOString(),
    };
  }

  async findHistoryByMatch(
    matchId: string,
    options: { cursor?: string; limit?: number } = {},
    db: DbClient = getPrismaClient(),
  ): Promise<ChatHistoryPage> {
    const limit = options.limit ?? 50;

    // Fetch newest first (for cursor pagination backward in history), then reverse to chronological
    const rows = await db.chatMessage.findMany({
      where: {
        matchId,
        moderationStatus: 'APPROVED',
      },
      ...(options.cursor
        ? {
            cursor: { id: options.cursor },
            skip: 1,
          }
        : {}),
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      select: {
        id: true,
        matchId: true,
        text: true,
        createdAt: true,
        user: {
          select: {
            id: true,
            name: true,
          },
        },
      },
    });

    const hasMore = rows.length > limit;
    const sliced = hasMore ? rows.slice(0, limit) : rows;
    const nextCursor = hasMore ? (sliced.at(-1)?.id ?? null) : null;

    // Return in chronological order (oldest -> newest)
    const messages = sliced.reverse().map((row) => ({
      id: row.id,
      matchId: row.matchId,
      user: row.user,
      text: row.text,
      createdAt: row.createdAt.toISOString(),
    }));

    return {
      messages,
      nextCursor,
      hasMore,
    };
  }
}

export const chatRepository = new ChatRepository();
