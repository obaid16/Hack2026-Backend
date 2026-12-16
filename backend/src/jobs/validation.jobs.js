import { env } from '../config/environment.js';
import { logger } from '../config/logger.js';
import { queueManager } from './queueManager.js';

export const VALIDATION_QUEUE = 'cross-document-validation';

const inFlightValidationPromises = new Map();
let registeredWorker = false;
let jobProcessor = null;

export function registerValidationExecutor(executorFn) {
  jobProcessor = executorFn;

  if (queueManager.isEnabled() && !registeredWorker) {
    registeredWorker = true;
    queueManager.registerWorker(VALIDATION_QUEUE, async (job) => {
      return jobProcessor(job.data);
    });
  }
}

/**
 * Enqueues cross-document validation via BullMQ when Redis is configured,
 * or runs asynchronously in-process when Redis is unconfigured in local development.
 */
export async function enqueueValidationJob({ companyId, validationRunId }) {
  const payload = {
    companyId: String(companyId),
    validationRunId: String(validationRunId)
  };

  if (queueManager.isEnabled()) {
    const queue = queueManager.getQueue(VALIDATION_QUEUE);
    const jobId = `val-run:${companyId}:${validationRunId}`;
    await queue.add('run-validation', payload, {
      jobId,
      attempts: env.VALIDATION_MAX_ATTEMPTS,
      backoff: { type: 'exponential', delay: 1500 }
    });
    return { mode: 'bullmq', jobId };
  }

  const key = String(validationRunId);
  const promise = new Promise((resolve) => {
    setImmediate(async () => {
      try {
        if (!jobProcessor) {
          throw new Error('Validation job executor is not registered');
        }
        await jobProcessor(payload);
      } catch (err) {
        logger.error({ validationRunId: key, err }, 'In-process validation job execution failed');
      } finally {
        inFlightValidationPromises.delete(key);
        resolve();
      }
    });
  });

  inFlightValidationPromises.set(key, promise);
  return { mode: 'async-in-process', jobId: key };
}

/**
 * Waits for an in-process validation job (used for synchronous mode or integration tests).
 */
export async function waitForLocalValidationJob(validationRunId) {
  const pending = inFlightValidationPromises.get(String(validationRunId));
  if (pending) {
    await pending;
  }
}
