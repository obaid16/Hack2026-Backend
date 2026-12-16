import { createApp } from './app.js';
import { connectDatabase, disconnectDatabase } from './config/database.js';
import { env } from './config/environment.js';
import { logger } from './config/logger.js';
import { queueManager } from './jobs/queueManager.js';
import { waitForLocalAutomationJobs } from './jobs/automation.jobs.js';
import { shutdownPdfRenderer } from './services/document-generation/renderers/pdf.renderer.js';

let server;

async function startServer() {
  try {
    await connectDatabase(env.MONGODB_URI);

    const app = createApp();
    server = app.listen(env.PORT, () => {
      logger.info(
        {
          port: env.PORT,
          env: env.NODE_ENV,
          docsUrl: `${env.APP_BASE_URL}/api/v1/docs`,
          integrations: Object.fromEntries(
            Object.entries(env.integrations).map(([k, v]) => [k, v.status])
          )
        },
        'ExportMate AI backend listening'
      );
    });
  } catch (err) {
    logger.fatal({ err }, 'Failed to start ExportMate AI backend');
    process.exit(1);
  }
}

async function shutdown(signal) {
  logger.info({ signal }, 'Graceful shutdown initiated');
  const forceTimer = setTimeout(() => {
    logger.error('Graceful shutdown timed out after 15s; forcing exit');
    process.exit(1);
  }, 15000);
  forceTimer.unref();

  try {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await waitForLocalAutomationJobs();
    await queueManager.shutdown();
    await shutdownPdfRenderer();
    await disconnectDatabase();
    clearTimeout(forceTimer);
    logger.info('Shutdown complete');
    process.exit(0);
  } catch (err) {
    logger.error({ err }, 'Error during graceful shutdown');
    process.exit(1);
  }
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

process.on('unhandledRejection', (reason) => {
  logger.error({ reason }, 'Unhandled Promise Rejection');
});

process.on('uncaughtException', (err) => {
  logger.fatal({ err }, 'Uncaught Exception');
  process.exit(1);
});

startServer();
