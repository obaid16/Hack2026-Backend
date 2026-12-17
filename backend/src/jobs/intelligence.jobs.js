import { env } from '../config/environment.js';
import { logger } from '../config/logger.js';
import { queueManager } from './queueManager.js';

export const INTELLIGENCE_QUEUE = 'export-intelligence-jobs';

const inFlightIntelligencePromises = new Map();
let registeredWorker = false;
let jobProcessor = null;

export function registerIntelligenceExecutor(executorFn) {
  jobProcessor = executorFn;

  if (queueManager.isEnabled() && !registeredWorker) {
    registeredWorker = true;
    queueManager.registerWorker(INTELLIGENCE_QUEUE, async (job) => {
      return jobProcessor(job.data);
    });
  }
}

export async function enqueueIntelligenceJob({ jobType, companyId, recordId, payload = {} }) {
  const jobPayload = {
    jobType,
    companyId: String(companyId),
    recordId: String(recordId),
    payload
  };

  if (queueManager.isEnabled()) {
    const queue = queueManager.getQueue(INTELLIGENCE_QUEUE);
    const jobId = `intel:${jobType}:${companyId}:${recordId}`;
    await queue.add(jobType, jobPayload, {
      jobId,
      attempts: env.INTELLIGENCE_MAX_JOB_ATTEMPTS,
      backoff: { type: 'exponential', delay: 1500 }
    });
    return { mode: 'bullmq', jobId };
  }

  const key = `${jobType}:${recordId}`;
  const promise = new Promise((resolve) => {
    setImmediate(async () => {
      try {
        if (!jobProcessor) {
          throw new Error('Intelligence executor is not registered');
        }
        await jobProcessor(jobPayload);
      } catch (err) {
        logger.error({ jobType, recordId: String(recordId), err }, 'In-process intelligence job failed');
      } finally {
        inFlightIntelligencePromises.delete(key);
        resolve();
      }
    });
  });

  inFlightIntelligencePromises.set(key, promise);
  return { mode: 'async-in-process', jobId: key };
}

export async function waitForLocalIntelligenceJob(jobType, recordId) {
  const pending = inFlightIntelligencePromises.get(`${jobType}:${String(recordId)}`);
  if (pending) {
    await pending;
  }
}
