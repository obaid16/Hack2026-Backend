import { connectDatabase, disconnectDatabase } from './config/database.js';
import { env } from './config/environment.js';
import { logger } from './config/logger.js';
import { queueManager } from './jobs/queueManager.js';
import { registerAutomationListeners } from './services/automation/eventListeners.js';
import './services/documentProcessing.service.js';
import './services/validation/validation.service.js';
import './services/intelligence/jobDispatcher.js';

async function startWorker() {
  if (!queueManager.isEnabled()) {
    logger.warn(
      'REDIS_URL is not configured; BullMQ workers cannot run persistently in worker mode. Exiting cleanly.'
    );
    process.exit(1);
  }

  await connectDatabase(env.MONGODB_URI);
  registerAutomationListeners();

  logger.info(
    {
      queues: queueManager.getStatus().activeQueues,
      env: env.NODE_ENV
    },
    'ExportMate AI BullMQ background worker started'
  );
}

async function shutdown(signal) {
  logger.info({ signal }, 'Worker graceful shutdown initiated');
  const forceTimer = setTimeout(() => {
    logger.error('Worker shutdown timed out; forcing exit');
    process.exit(1);
  }, 15000);
  forceTimer.unref();

  await queueManager.shutdown();
  await disconnectDatabase();
  clearTimeout(forceTimer);
  logger.info('Worker shutdown complete');
  process.exit(0);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

startWorker().catch(async (err) => {
  logger.fatal({ err }, 'Failed starting ExportMate AI background worker');
  await disconnectDatabase().catch(() => {});
  process.exit(1);
});
