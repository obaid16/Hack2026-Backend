import crypto from 'node:crypto';
import { logger } from '../config/logger.js';
import { WorkflowTriggerEvent } from '../models/WorkflowTriggerEvent.js';

const subscribers = new Map();

export function subscribeDomainEvent(eventType, handler) {
  if (!subscribers.has(eventType)) {
    subscribers.set(eventType, []);
  }
  subscribers.get(eventType).push(handler);
}

/**
 * Publishes a validated domain event AFTER database persistence.
 * Persists an idempotent WorkflowTriggerEvent record and dispatches asynchronously/safely
 * so consumer errors never roll back completed business transactions.
 */
export async function publishDomainEvent({
  companyId,
  eventType,
  resourceType,
  resourceId,
  actorId = null,
  payload = {},
  idempotencyKey = null,
  chainDepth = 0
}) {
  if (!companyId || !eventType || !resourceId) return null;

  const eventId = idempotencyKey || `${eventType}:${companyId}:${resourceId}:${crypto.randomUUID()}`;

  let triggerEvent;
  try {
    const existing = await WorkflowTriggerEvent.findOne({ companyId, eventId }).exec();
    if (existing) {
      return { event: existing, duplicate: true };
    }
    triggerEvent = await WorkflowTriggerEvent.create({
      companyId,
      eventId,
      eventType,
      resourceType,
      resourceId: String(resourceId),
      actorId,
      payload,
      chainDepth,
      status: 'RECEIVED'
    });
  } catch (err) {
    if (err?.code === 11000) {
      return { event: null, duplicate: true };
    }
    logger.warn({ eventType, companyId: String(companyId), err: err.message }, 'Failed persisting domain event');
    return null;
  }

  const handlers = [...(subscribers.get(eventType) || []), ...(subscribers.get('*') || [])];
  for (const handler of handlers) {
    try {
      await handler(triggerEvent);
    } catch (err) {
      logger.error(
        { eventType, eventId, err: err.message },
        'Domain event consumer failed (isolated from source business write)'
      );
    }
  }

  return { event: triggerEvent, duplicate: false };
}
