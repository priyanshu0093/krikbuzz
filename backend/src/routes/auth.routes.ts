import { Router } from 'express';
import { createWsTicket, login, logout, me, refresh, signup } from '../controllers/auth.controller.js';
import { authenticate, requireFan } from '../middleware/auth.middleware.js';
import { authRateLimiter } from '../middleware/rateLimit.js';
import { validateBody } from '../middleware/validate.js';
import { loginSchema, refreshSchema, signupSchema } from '../validation/auth.validation.js';

const authRouter = Router();

authRouter.post('/signup', authRateLimiter, validateBody(signupSchema), signup);
authRouter.post('/login', authRateLimiter, validateBody(loginSchema), login);
authRouter.post('/refresh', authRateLimiter, validateBody(refreshSchema), refresh);
authRouter.post('/logout', logout);
authRouter.get('/me', authenticate, requireFan, me);
authRouter.post('/ws-ticket', authRateLimiter, authenticate, requireFan, createWsTicket);

export { authRouter };
