import type { NextFunction, Request, Response } from 'express';
import { aiInningsSummaryService } from '../ai/aiInningsSummary.service.js';
import { matchQuestionService } from '../ai/matchQuestion.service.js';

export async function askMatch(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const matchId = req.params['id'] as string;
    const { question } = req.body as { question: string };
    const result = await matchQuestionService.ask(matchId, question);
    res.status(200).json({ answer: result.answer });
  } catch (err) {
    next(err);
  }
}

export async function getInningsSummary(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const matchId = req.params['id'] as string;
    const inningsNumber = Number(req.params['inningsNumber']);
    const summary = await aiInningsSummaryService.getOrGenerateSummary(matchId, inningsNumber);
    res.status(200).json({ summary });
  } catch (err) {
    next(err);
  }
}
