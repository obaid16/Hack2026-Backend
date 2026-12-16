import { env } from '../config/environment.js';
import { logger } from '../config/logger.js';
import { queueManager } from './queueManager.js';

export const AI_PROCESSING_QUEUE = 'ai-document-processing';

const inFlightLocalPromises = new Map();
let registeredWorker = false;
let jobProcessor = null;

export function registerAiProcessingExecutor(executorFn) {
  jobProcessor = executorFn;

  if (queueManager.isEnabled() && !registeredWorker) {
    registeredWorker = true;
    queueManager.registerWorker(AI_PROCESSING_QUEUE, async (job) => {
      return jobProcessor(job.data);
    });
  }
}

/**
 * Enqueues document AI processing via BullMQ when Redis is configured,
 * or executes asynchronously in-process without blocking the HTTP request.
 */
export async function enqueueAiProcessingJob({ companyId, processingId }) {
  const payload = { companyId: String(companyId), processingId: String(processingId) };

  if (queueManager.isEnabled()) {
    const queue = queueManager.getQueue(AI_PROCESSING_QUEUE);
    const jobId = `ai-proc:${companyId}:${processingId}`;
    await queue.add('process-document', payload, {
      jobId,
      attempts: env.AI_MAX_PROCESSING_ATTEMPTS,
      backoff: { type: 'exponential', delay: 2000 }
    });
    return { mode: 'bullmq', jobId };
  }

  const key = String(processingId);
  const promise = new Promise((resolve) => {
    setImmediate(async () => {
      try {
        if (!jobProcessor) {
          throw new Error('AI processing executor not registered');
        }
        await jobProcessor(payload);
      } catch (err) {
        logger.error({ processingId: key, err }, 'In-process AI processing execution failed');
      } finally {
        inFlightLocalPromises.delete(key);
        resolve();
      }
    });
  });

  inFlightLocalPromises.set(key, promise);
  return { mode: 'async-in-process', jobId: key };
}

/**
 * Awaits completion of an in-process background job (useful in deterministic tests).
 */
export async function waitForLocalProcessingJob(processingId) {
  const pending = inFlightLocalPromises.get(String(processingId));
  if (pending) {
    await pending;
  }
}
