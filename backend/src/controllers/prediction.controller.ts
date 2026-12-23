import type { NextFunction, Request, Response } from 'express';
import { predictionService } from '../services/prediction.service.js';
import type { BucketLabel } from '../services/predictionScoring.service.js';
import { UnauthorizedError } from '../utils/errors.js';

export async function submitPrediction(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.user) {
      throw new UnauthorizedError('Authentication required');
    }

    const matchId = req.params['id'] as string;
    const { innings, over, bucket } = req.body as {
      innings: number;
      over: number;
      bucket: BucketLabel;
    };

    const prediction = await predictionService.submitPrediction({
      userId: req.user.id,
      matchId,
      inningsNumber: innings,
      overNumber: over,
      bucket,
    });

    res.status(201).json({ prediction });
  } catch (err) {
    next(err);
  }
}

export async function getLeaderboard(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const matchId = req.params['id'] as string;
    const query = (res.locals['validatedQuery'] ?? { page: 1, limit: 50 }) as {
      page: number;
      limit: number;
    };

    const result = await predictionService.getLeaderboard(matchId, query.page, query.limit);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}

export async function getMyPredictions(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.user) {
      throw new UnauthorizedError('Authentication required');
    }

    const matchId = req.params['id'] as string;
    const predictions = await predictionService.getUserPredictions(req.user.id, matchId);
    res.status(200).json({ predictions });
  } catch (err) {
    next(err);
  }
}

export async function getMatchPredictions(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const matchId = req.params['id'] as string;
    const query = (res.locals['validatedQuery'] ?? { page: 1, limit: 50 }) as {
      page: number;
      limit: number;
    };

    const result = await predictionService.getMatchPredictions(matchId, query.page, query.limit);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}
