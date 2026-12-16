import { logger } from '../config/logger.js';
import { queueManager } from './queueManager.js';

export const DOCUMENT_QUEUES = Object.freeze({
  VERIFICATION: 'document-verification',
  CLEANUP: 'document-cleanup'
});

/**
 * Enqueues an idempotent document verification job when Redis/BullMQ is configured.
 * Returns { queued: false, mode: 'inline' } when Redis is unavailable.
 */
export async function enqueueDocumentVerification({ companyId, documentId, versionNumber }) {
  if (!queueManager.isEnabled()) {
    logger.debug(
      { companyId, documentId, versionNumber },
      'Redis not configured; document verification runs synchronously'
    );
    return { queued: false, mode: 'inline', reason: 'REDIS_URL not configured' };
  }

  const queue = queueManager.getQueue(DOCUMENT_QUEUES.VERIFICATION);
  const jobId = `verify:${companyId}:${documentId}:v${versionNumber}`;
  await queue.add(
    'verify-uploaded-document',
    { companyId, documentId, versionNumber },
    { jobId }
  );

  return { queued: true, mode: 'bullmq', jobId };
}

/**
 * Enqueues an idempotent cleanup job for abandoned pending uploads or deleted storage objects.
 */
export async function enqueueStorageCleanup({ companyId, documentId, storageKey, reason }) {
  if (!queueManager.isEnabled()) {
    return { queued: false, mode: 'inline', reason: 'REDIS_URL not configured' };
  }

  const queue = queueManager.getQueue(DOCUMENT_QUEUES.CLEANUP);
  const jobId = `cleanup:${companyId}:${documentId}:${Buffer.from(storageKey).toString('base64url').slice(0, 24)}`;
  await queue.add(
    'cleanup-storage-object',
    { companyId, documentId, storageKey, reason },
    { jobId }
  );

  return { queued: true, mode: 'bullmq', jobId };
}
