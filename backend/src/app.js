import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { env } from './config/environment.js';
import { getHealth } from './controllers/health.controller.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { generalRateLimiter } from './middleware/rateLimiter.js';
import { requestLogger } from './middleware/requestLogger.js';
import { sanitizeInputs } from './middleware/sanitize.js';
import apiV1Routes from './routes/index.js';
import { registerAutomationListeners } from './services/automation/eventListeners.js';

export function createApp() {
  registerAutomationListeners();
  const app = express();

  app.set('trust proxy', 1);

  // Security headers (allow Swagger UI assets on /api/v1/docs)
  app.use((req, res, next) => {
    if (req.path.startsWith('/api/v1/docs')) {
      return helmet({ contentSecurityPolicy: false })(req, res, next);
    }
    return helmet()(req, res, next);
  });

  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || env.corsOrigins.includes(origin) || env.corsOrigins.includes('*')) {
          return callback(null, true);
        }
        return callback(new Error('CORS origin not allowed'));
      },
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'x-company-id', 'x-request-id']
    })
  );

  app.use(requestLogger);
  app.use(generalRateLimiter);

  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: false, limit: '1mb' }));
  app.use(sanitizeInputs);

  // Service root info + convenience root health check in addition to /api/v1/health
  app.get('/', (_req, res) => {
    res.status(200).json({
      success: true,
      service: 'exportmate-backend',
      status: 'running',
      apiBase: '/api/v1',
      healthEndpoint: '/api/v1/health',
    });
  });

  app.get('/health', getHealth);

  // Versioned API routes
  app.use('/api/v1', apiV1Routes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
