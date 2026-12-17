import { DOMAIN_EVENT_TYPES } from '../../constants/automation.js';
import { logger } from '../../config/logger.js';
import { subscribeDomainEvent } from '../../events/domainEvents.js';
import { AUTOMATION_QUEUES, registerAutomationExecutor } from '../../jobs/automation.jobs.js';
import { WebhookEndpoint } from '../../models/WebhookEndpoint.js';
import { emailIntegrationService } from './emailIntegration.service.js';
import { logisticsService } from './logistics.service.js';
import { notificationService } from './notification.service.js';
import { webhookService } from './webhook.service.js';
import { workflowService } from './workflow.service.js';

let initialized = false;

export function registerAutomationListeners() {
  if (initialized) return;
  initialized = true;

  registerAutomationExecutor(AUTOMATION_QUEUES.WORKFLOW_EXECUTION, async (payload) => {
    await workflowService.runExecutionById({
      companyId: payload.companyId,
      executionId: payload.executionId,
      actorId: payload.actorId || null
    });
  });

  registerAutomationExecutor(AUTOMATION_QUEUES.WEBHOOK_DELIVERY, async (payload) => {
    const webhook = await WebhookEndpoint.findOne({
      _id: payload.webhookEndpointId,
      companyId: payload.companyId
    }).exec();
    if (!webhook) return;

    await webhookService.deliverToEndpoint({
      companyId: payload.companyId,
      webhook,
      webhookEventId: payload.webhookEventId,
      eventType: payload.eventType,
      resourceType: payload.resourceType,
      resourceId: payload.resourceId,
      payload: payload.payload,
      actorId: payload.actorId || null
    });
  });

  registerAutomationExecutor(AUTOMATION_QUEUES.NOTIFICATIONS, async (payload) => {
    await notificationService.createNotification(payload);
  });

  registerAutomationExecutor(AUTOMATION_QUEUES.SHIPMENT_TRACKING, async (payload) => {
    await logisticsService.syncTracking({
      companyId: payload.companyId,
      trackingId: payload.trackingId,
      userId: payload.userId
    });
  });

  registerAutomationExecutor(AUTOMATION_QUEUES.EMAIL_SYNC, async (payload) => {
    await emailIntegrationService.syncConnectionMessages({
      companyId: payload.companyId,
      connectionId: payload.connectionId,
      userId: payload.userId,
      query: payload.query || ''
    });
  });

  subscribeDomainEvent('*', async (triggerEvent) => {
    try {
      await workflowService.handleDomainEvent(triggerEvent);
    } catch (err) {
      logger.error({ eventId: triggerEvent.eventId, err: err.message }, 'Workflow dispatch failed');
    }

    try {
      await webhookService.dispatchEventToWebhooks({
        companyId: triggerEvent.companyId,
        eventId: triggerEvent.eventId,
        eventType: triggerEvent.eventType,
        resourceType: triggerEvent.resourceType,
        resourceId: triggerEvent.resourceId,
        payload: triggerEvent.payload,
        actorId: triggerEvent.actorId
      });
    } catch (err) {
      logger.error({ eventId: triggerEvent.eventId, err: err.message }, 'Webhook dispatch failed');
    }

    try {
      if (triggerEvent.eventType === DOMAIN_EVENT_TYPES.SHIPMENT_DELAYED && triggerEvent.actorId) {
        await notificationService.createNotification({
          companyId: triggerEvent.companyId,
          userId: triggerEvent.actorId,
          category: 'SHIPMENT_DELAY',
          priority: 'HIGH',
          title: 'Shipment delay detected',
          message: `Shipment ${triggerEvent.payload?.trackingNumber || triggerEvent.resourceId} reported a carrier delay.`,
          relatedEntityType: triggerEvent.resourceType,
          relatedEntityId: triggerEvent.resourceId,
          dedupKey: `delay:${triggerEvent.resourceId}`,
          actorId: triggerEvent.actorId
        });
      } else if (triggerEvent.eventType === DOMAIN_EVENT_TYPES.CRITICAL_FINDING_CREATED && triggerEvent.actorId) {
        await notificationService.createNotification({
          companyId: triggerEvent.companyId,
          userId: triggerEvent.actorId,
          category: 'CRITICAL_VALIDATION_ISSUE',
          priority: 'CRITICAL',
          title: 'Critical cross-document validation discrepancy',
          message: `Validation run detected ${triggerEvent.payload?.blockingIssueCount || 1} blocking issue(s).`,
          relatedEntityType: triggerEvent.resourceType,
          relatedEntityId: triggerEvent.resourceId,
          dedupKey: `val-crit:${triggerEvent.resourceId}`,
          actorId: triggerEvent.actorId
        });
      } else if (triggerEvent.eventType === DOMAIN_EVENT_TYPES.RISK_CRITICAL && triggerEvent.actorId) {
        await notificationService.createNotification({
          companyId: triggerEvent.companyId,
          userId: triggerEvent.actorId,
          category: 'COMPLIANCE_REQUIRES_REVIEW',
          priority: 'CRITICAL',
          title: 'Critical export risk identified',
          message: `Risk assessment flagged CRITICAL risk level.`,
          relatedEntityType: triggerEvent.resourceType,
          relatedEntityId: triggerEvent.resourceId,
          dedupKey: `risk-crit:${triggerEvent.resourceId}`,
          actorId: triggerEvent.actorId
        });
      }
    } catch (err) {
      logger.warn({ eventId: triggerEvent.eventId, err: err.message }, 'Built-in notification hook failed');
    }
  });
}
