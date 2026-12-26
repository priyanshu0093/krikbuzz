import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import { env } from './config/env.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { requestIdMiddleware } from './middleware/requestId.js';
import { requestLogger } from './middleware/requestLogger.js';
import { apiRouter } from './routes/index.js';
import { apiMetricsMiddleware } from './utils/apiMetrics.js';
import { logger } from './utils/logger.js';

function buildCorsOptions(): cors.CorsOptions {
  const raw = env.CORS_ORIGIN.trim();
  if (raw === '*') {
    if (env.NODE_ENV === 'production') {
      logger.warn('CORS_ORIGIN is set to wildcard (*) in production; consider restricting allowlist');
    }
    return {
      origin: '*',
      credentials: false,
    };
  }

  const allowlist = new Set(
    raw
      .split(',')
      .map((origin) => origin.trim())
      .filter(Boolean),
  );

  return {
    origin: (origin, callback) => {
      if (!origin || allowlist.has(origin)) {
        callback(null, true);
        return;
      }
      callback(null, false);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-Id', 'X-Requested-With'],
  };
}

export function createApp(): Express {
  const app = express();

  app.disable('x-powered-by');
  app.use(requestIdMiddleware);
  app.use(helmet());
  app.use(cors(buildCorsOptions()));
  app.use(cookieParser());
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));
  app.use(apiMetricsMiddleware);
  app.use(requestLogger);

  app.use('/api', apiRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
