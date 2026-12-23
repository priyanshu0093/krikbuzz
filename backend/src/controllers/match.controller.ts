import type { NextFunction, Request, Response } from 'express';
import {
  matchService,
  type CreateInningsInput,
  type CreateMatchInput,
  type UpdateMatchInput,
} from '../services/match.service.js';
import type { ListMatchesFilter } from '../repositories/match.repository.js';
import { simulatorManager } from '../simulator/simulatorManager.js';

export async function listMatches(_req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const query = (res.locals['validatedQuery'] ?? {}) as ListMatchesFilter;
    const result = await matchService.listMatches(query);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}

export async function getMatch(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const matchId = req.params['id'] as string;
    const match = await matchService.getMatchById(matchId);
    res.status(200).json({ match });
  } catch (err) {
    next(err);
  }
}

export async function getMatchScoreboard(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const matchId = req.params['id'] as string;
    const scoreboard = await matchService.getMatchScoreboard(matchId);
    res.status(200).json({ scoreboard });
  } catch (err) {
    next(err);
  }
}

export async function getMatchBalls(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const matchId = req.params['id'] as string;
    const query = (res.locals['validatedQuery'] ?? { since: 0, limit: 200 }) as {
      since: number;
      limit: number;
    };
    const result = await matchService.getBallsSince(matchId, query.since, query.limit);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}

export async function createMatch(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const match = await matchService.createMatch(req.body as CreateMatchInput);
    res.status(201).json({ match });
  } catch (err) {
    next(err);
  }
}

export async function updateMatch(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const matchId = req.params['id'] as string;
    const match = await matchService.updateMatchConfig(matchId, req.body as UpdateMatchInput);
    res.status(200).json({ match });
  } catch (err) {
    next(err);
  }
}

export async function startMatch(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const matchId = req.params['id'] as string;
    const match = await matchService.startMatch(matchId);
    res.status(200).json({ match });
  } catch (err) {
    next(err);
  }
}

export async function completeMatch(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const matchId = req.params['id'] as string;
    const match = await matchService.completeMatch(matchId);
    res.status(200).json({ match });
  } catch (err) {
    next(err);
  }
}

export async function createInnings(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const matchId = req.params['id'] as string;
    const innings = await matchService.createInnings(matchId, req.body as CreateInningsInput);
    res.status(201).json({ innings });
  } catch (err) {
    next(err);
  }
}

export async function simulateMatch(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const matchId = req.params['id'] as string;
    const { action, intervalMs } = (req.body ?? { action: 'start' }) as {
      action: 'start' | 'stop' | 'pause' | 'resume' | 'status';
      intervalMs?: number;
    };

    let simulator;
    switch (action) {
      case 'start':
        simulator = await simulatorManager.start(matchId, {
          ...(intervalMs !== undefined ? { intervalMs } : {}),
        });
        break;
      case 'stop':
        simulator = await simulatorManager.stop(matchId);
        break;
      case 'pause':
        simulator = simulatorManager.pause(matchId);
        break;
      case 'resume':
        simulator = await simulatorManager.resume(matchId, {
          ...(intervalMs !== undefined ? { intervalMs } : {}),
        });
        break;
      case 'status':
        await matchService.getMatchById(matchId);
        simulator = simulatorManager.getStatus(matchId);
        break;
    }

    res.status(200).json({ simulator });
  } catch (err) {
    next(err);
  }
}

export async function getSimulatorStatus(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const matchId = req.params['id'] as string;
    await matchService.getMatchById(matchId);
    const simulator = simulatorManager.getStatus(matchId);
    res.status(200).json({ simulator });
  } catch (err) {
    next(err);
  }
}
