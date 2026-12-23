import { Router } from 'express';
import { askMatch, getInningsSummary } from '../controllers/ai.controller.js';
import { getChatHistory, postChatMessage } from '../controllers/chat.controller.js';
import {
  completeMatch,
  createInnings,
  createMatch,
  getMatch,
  getMatchBalls,
  getMatchScoreboard,
  getSimulatorStatus,
  listMatches,
  simulateMatch,
  startMatch,
  updateMatch,
} from '../controllers/match.controller.js';
import {
  getLeaderboard,
  getMatchPredictions,
  getMyPredictions,
  submitPrediction,
} from '../controllers/prediction.controller.js';
import { authenticate, requireAdmin, requireFan } from '../middleware/auth.middleware.js';
import { chatRateLimitMiddleware } from '../middleware/chatRateLimit.js';
import { askRateLimiter, predictionRateLimiter } from '../middleware/rateLimit.js';
import { validateBody, validateParams, validateQuery } from '../middleware/validate.js';
import { askQuestionSchema, inningsSummaryParamsSchema } from '../validation/ai.validation.js';
import { chatHistoryQuerySchema, postChatSchema } from '../validation/chat.validation.js';
import {
  ballsQuerySchema,
  createInningsSchema,
  createMatchSchema,
  listMatchesQuerySchema,
  matchIdParamsSchema,
  simulateMatchSchema,
  updateMatchSchema,
} from '../validation/match.validation.js';
import {
  leaderboardQuerySchema,
  predictionsQuerySchema,
  submitPredictionSchema,
} from '../validation/prediction.validation.js';

const matchRouter = Router();

// Public / Fan read endpoints
matchRouter.get('/', validateQuery(listMatchesQuerySchema), listMatches);
matchRouter.get('/:id', validateParams(matchIdParamsSchema), getMatch);
matchRouter.get('/:id/scoreboard', validateParams(matchIdParamsSchema), getMatchScoreboard);
matchRouter.get(
  '/:id/balls',
  validateParams(matchIdParamsSchema),
  validateQuery(ballsQuerySchema),
  getMatchBalls,
);
matchRouter.get(
  '/:id/leaderboard',
  validateParams(matchIdParamsSchema),
  validateQuery(leaderboardQuerySchema),
  getLeaderboard,
);
matchRouter.get(
  '/:id/predictions/me',
  authenticate,
  requireFan,
  validateParams(matchIdParamsSchema),
  getMyPredictions,
);
matchRouter.get(
  '/:id/predictions',
  validateParams(matchIdParamsSchema),
  validateQuery(predictionsQuerySchema),
  getMatchPredictions,
);
matchRouter.post(
  '/:id/predictions',
  authenticate,
  requireFan,
  predictionRateLimiter,
  validateParams(matchIdParamsSchema),
  validateBody(submitPredictionSchema),
  submitPrediction,
);
matchRouter.get(
  '/:id/chat',
  validateParams(matchIdParamsSchema),
  validateQuery(chatHistoryQuerySchema),
  getChatHistory,
);
matchRouter.post(
  '/:id/chat',
  authenticate,
  requireFan,
  chatRateLimitMiddleware,
  validateParams(matchIdParamsSchema),
  validateBody(postChatSchema),
  postChatMessage,
);
matchRouter.post(
  '/:id/ask',
  authenticate,
  requireFan,
  askRateLimiter,
  validateParams(matchIdParamsSchema),
  validateBody(askQuestionSchema),
  askMatch,
);
matchRouter.get(
  '/:id/innings/:inningsNumber/summary',
  authenticate,
  requireFan,
  validateParams(inningsSummaryParamsSchema),
  getInningsSummary,
);

// Admin-only mutation endpoints
matchRouter.post('/', authenticate, requireAdmin, validateBody(createMatchSchema), createMatch);
matchRouter.patch(
  '/:id',
  authenticate,
  requireAdmin,
  validateParams(matchIdParamsSchema),
  validateBody(updateMatchSchema),
  updateMatch,
);
matchRouter.post(
  '/:id/start',
  authenticate,
  requireAdmin,
  validateParams(matchIdParamsSchema),
  startMatch,
);
matchRouter.post(
  '/:id/complete',
  authenticate,
  requireAdmin,
  validateParams(matchIdParamsSchema),
  completeMatch,
);
matchRouter.post(
  '/:id/innings',
  authenticate,
  requireAdmin,
  validateParams(matchIdParamsSchema),
  validateBody(createInningsSchema),
  createInnings,
);
matchRouter.post(
  '/:id/simulate',
  authenticate,
  requireAdmin,
  validateParams(matchIdParamsSchema),
  validateBody(simulateMatchSchema),
  simulateMatch,
);
matchRouter.get(
  '/:id/simulate',
  authenticate,
  requireAdmin,
  validateParams(matchIdParamsSchema),
  getSimulatorStatus,
);

export { matchRouter };
