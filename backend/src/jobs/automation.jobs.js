import { env } from '../config/environment.js';
import { logger } from '../config/logger.js';
import { queueManager } from './queueManager.js';

export const AUTOMATION_QUEUES = Object.freeze({
  EMAIL_SYNC: 'email-sync',
  EMAIL_PROCESSING: 'email-processing',
  COMMUNICATION: 'communication',
  SHIPMENT_TRACKING: 'shipment-tracking',
  NOTIFICATIONS: 'notifications',
  REMINDERS: 'reminders',
  WORKFLOW_EXECUTION: 'workflow-execution',
  WEBHOOK_DELIVERY: 'webhook-delivery',
  INTEGRATION_SYNC: 'integration-sync'
});

const executors = new Map();
const registeredWorkers = new Set();
const inFlightPromises = new Set();

export function registerAutomationExecutor(queueName, executorFn) {
  executors.set(queueName, executorFn);

  if (queueManager.isEnabled() && !registeredWorkers.has(queueName)) {
    registeredWorkers.add(queueName);
    queueManager.registerWorker(queueName, async (job) => {
      return executorFn(job.data);
    });
  }
}

export async function enqueueAutomationJob({ queueName, jobName, jobId = null, payload, attempts = null }) {
  const maxAttempts =
    attempts ||
    (queueName === AUTOMATION_QUEUES.WEBHOOK_DELIVERY
      ? env.WEBHOOK_MAX_ATTEMPTS
      : env.AUTOMATION_MAX_ATTEMPTS);

  if (queueManager.isEnabled()) {
    const queue = queueManager.getQueue(queueName);
    const effectiveJobId = jobId || `${queueName}:${Date.now()}`;
    await queue.add(jobName || queueName, payload, {
      jobId: effectiveJobId,
      attempts: maxAttempts,
      backoff: { type: 'exponential', delay: 1500 }
    });
    return { mode: 'bullmq', jobId: effectiveJobId };
  }

  // Limited local development in-process execution fallback when Redis is unavailable
  const executor = executors.get(queueName);
  const key = jobId || `${queueName}:${Date.now()}`;
  const promise = new Promise((resolve) => {
    setImmediate(async () => {
      try {
        if (!executor) {
          throw new Error(`No automation executor registered for queue ${queueName}`);
        }
        await executor(payload);
      } catch (err) {
        logger.error({ queueName, jobId: key, err: err.message }, 'In-process automation job failed');
      } finally {
        inFlightPromises.delete(promise);
        resolve();
      }
    });
  });

  inFlightPromises.add(promise);
  return { mode: 'async-in-process-limited', jobId: key };
}

export async function waitForLocalAutomationJobs() {
  if (inFlightPromises.size > 0) {
    await Promise.allSettled([...inFlightPromises]);
  }
}
