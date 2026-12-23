import type { NextFunction, Request, Response } from 'express';
import { chatService } from '../services/chat.service.js';
import { UnauthorizedError } from '../utils/errors.js';

export async function postChatMessage(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.user) {
      throw new UnauthorizedError('Authentication required');
    }

    const matchId = req.params['id'] as string;
    const { text } = req.body as { text: string };

    const message = await chatService.sendMessage({
      userId: req.user.id,
      matchId,
      text,
    });

    res.status(201).json({ message });
  } catch (err) {
    next(err);
  }
}

export async function getChatHistory(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const matchId = req.params['id'] as string;
    const query = (res.locals['validatedQuery'] ?? { limit: 50 }) as {
      cursor?: string;
      limit: number;
    };

    const result = await chatService.getHistory(matchId, query);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}
