import { getDatabaseStatus } from '../config/database.js';
import { env } from '../config/environment.js';
import { getAiServiceClient } from '../integrations/ai/aiService.client.js';
import { emailService } from '../integrations/email/email.service.js';
import { queueManager } from '../jobs/queueManager.js';
import { sendSuccess } from '../utils/apiResponse.js';
import { errorTracker } from '../utils/errorTracker.js';

export function getLiveness(_req, res) {
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Service process is live',
    data: {
      service: 'exportmate-backend',
      status: 'alive',
      environment: env.NODE_ENV,
      uptimeSeconds: Math.floor(process.uptime()),
      timestamp: new Date().toISOString()
    }
  });
}

export function getReadiness(_req, res) {
  const db = getDatabaseStatus();
  const isReady = db.readyState === 1;

  return sendSuccess(res, {
    statusCode: isReady ? 200 : 503,
    message: isReady ? 'Service is ready' : 'Service not ready: database disconnected',
    data: {
      service: 'exportmate-backend',
      ready: isReady,
      database: db,
      queue: queueManager.getStatus(),
      timestamp: new Date().toISOString()
    }
  });
}

export async function getDependencyHealth(_req, res) {
  const db = getDatabaseStatus();
  const aiHealth = await getAiServiceClient().checkHealth();

  return sendSuccess(res, {
    statusCode: db.readyState === 1 ? 200 : 503,
    message: 'Dependency health status retrieved',
    data: {
      service: 'exportmate-backend',
      database: db,
      queue: queueManager.getStatus(),
      aiService: aiHealth,
      objectStorage: env.integrations.objectStorage,
      email: emailService.getStatus(),
      ocr: env.integrations.ocr,
      malwareScanner: env.integrations.malwareScanner,
      errorTracker: errorTracker.getStatus(),
      timestamp: new Date().toISOString()
    }
  });
}

export function getHealth(req, res) {
  const db = getDatabaseStatus();
  const isHealthy = db.readyState === 1;

  return sendSuccess(res, {
    statusCode: isHealthy ? 200 : 503,
    message: isHealthy ? 'Service is healthy' : 'Service degraded: database unavailable',
    data: {
      service: 'exportmate-backend',
      phase: 'phases-1-to-9-hardened',
      environment: env.NODE_ENV,
      uptimeSeconds: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
      database: db,
      queue: queueManager.getStatus(),
      integrations: {
        ...env.integrations,
        email: emailService.getStatus()
      }
    }
  });
}
