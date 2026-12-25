import { Router } from 'express';
import { getMetrics } from '../controllers/health.controller.js';
import { authenticate, requireAdmin } from '../middleware/auth.middleware.js';
import { authRouter } from './auth.routes.js';
import { healthRouter } from './health.routes.js';
import { matchRouter } from './match.routes.js';
import { newsRouter } from './news.routes.js';

const apiRouter = Router();

apiRouter.use('/health', healthRouter);
apiRouter.get('/metrics', authenticate, requireAdmin, getMetrics);
apiRouter.use('/auth', authRouter);
apiRouter.use('/matches', matchRouter);
apiRouter.use('/news', newsRouter);

export { apiRouter };
