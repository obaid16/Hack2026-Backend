import crypto from 'node:crypto';
import { AUDIT_ACTIONS } from '../../constants/auditActions.js';
import { env } from '../../config/environment.js';
import { AUTOMATION_QUEUES, enqueueAutomationJob } from '../../jobs/automation.jobs.js';
import { WebhookDelivery } from '../../models/WebhookDelivery.js';
import { WebhookEndpoint } from '../../models/WebhookEndpoint.js';
import { WebhookEvent } from '../../models/WebhookEvent.js';
import { ApiError } from '../../utils/ApiError.js';
import {
  assertSafeExternalUrlDns,
  decryptSecret,
  encryptSecret,
  signWebhookPayload,
  validateWebhookUrl
} from '../../utils/cryptoVault.js';
import { parsePagination } from '../../utils/pagination.js';
import { auditService } from '../audit.service.js';

let webhookDeliveryOverride = null;

export function setWebhookDeliveryOverride(mockFn) {
  webhookDeliveryOverride = mockFn;
}

export function resetWebhookDeliveryOverride() {
  webhookDeliveryOverride = null;
}

async function defaultHttpPost({ url, bodyString, headers }) {
  await assertSafeExternalUrlDns(url);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), env.WEBHOOK_TIMEOUT_MS || 8000);
  try {
    const response = await fetch(url, {
      method: 'POST',
      redirect: 'error',
      headers,
      body: bodyString,
      signal: controller.signal
    });
    const text = await response.text().catch(() => '');
    return {
      ok: response.ok,
      status: response.status,
      snippet: text.slice(0, 500)
    };
  } finally {
    clearTimeout(timeout);
  }
}

class WebhookService {
  async listWebhooks({ companyId, query = {} }) {
    const { page, limit, skip } = parsePagination(query);
    const filter = { companyId };
    if (query.status) filter.status = query.status;

    const [items, total] = await Promise.all([
      WebhookEndpoint.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).exec(),
      WebhookEndpoint.countDocuments(filter)
    ]);

    return {
      items,
      pagination: { page, limit, total, pages: Math.ceil(total / limit) || 1 }
    };
  }

  async createWebhook({ companyId, userId, payload, requestMeta = {} }) {
    const validatedUrl = validateWebhookUrl(payload.url);
    const rawSecret = payload.secret || crypto.randomBytes(32).toString('hex');

    const webhook = await WebhookEndpoint.create({
      companyId,
      name: payload.name,
      url: validatedUrl,
      events: payload.events,
      encryptedSecret: encryptSecret(rawSecret),
      status: 'ACTIVE',
      createdBy: userId,
      updatedBy: userId
    });

    await auditService.record({
      companyId,
      userId,
      action: AUDIT_ACTIONS.WEBHOOK_CREATED,
      resourceType: 'WebhookEndpoint',
      resourceId: webhook._id,
      metadata: {
        ...requestMeta,
        events: webhook.events
      }
    });

    return {
      webhook,
      signingSecretPreview: `${rawSecret.slice(0, 4)}****${rawSecret.slice(-4)}`,
      signingSecretOnce: rawSecret
    };
  }

  async getWebhookById({ companyId, webhookId }) {
    const webhook = await WebhookEndpoint.findOne({ _id: webhookId, companyId }).exec();
    if (!webhook) {
      throw ApiError.notFound('Webhook endpoint not found', 'WEBHOOK_NOT_FOUND');
    }
    return webhook;
  }

  async updateWebhook({ companyId, webhookId, userId, payload }) {
    const webhook = await this.getWebhookById({ companyId, webhookId });
    if (payload.url !== undefined) {
      webhook.url = validateWebhookUrl(payload.url);
    }
    if (payload.name !== undefined) webhook.name = payload.name;
    if (payload.events !== undefined) webhook.events = payload.events;
    if (payload.status !== undefined) {
      webhook.status = payload.status;
      if (payload.status === 'ACTIVE') {
        webhook.consecutiveFailures = 0;
        webhook.lastFailureReason = '';
      }
    }
    webhook.updatedBy = userId;
    await webhook.save();
    return webhook;
  }

  async deleteWebhook({ companyId, webhookId }) {
    const webhook = await WebhookEndpoint.findOneAndDelete({ _id: webhookId, companyId }).exec();
    if (!webhook) {
      throw ApiError.notFound('Webhook endpoint not found', 'WEBHOOK_NOT_FOUND');
    }
    return { deleted: true, id: webhookId };
  }

  async rotateSecret({ companyId, webhookId, userId }) {
    const webhook = await this.getWebhookById({ companyId, webhookId });
    const newSecret = crypto.randomBytes(32).toString('hex');
    webhook.encryptedSecret = encryptSecret(newSecret);
    webhook.updatedBy = userId;
    await webhook.save();

    return {
      webhook,
      signingSecretOnce: newSecret,
      signingSecretPreview: `${newSecret.slice(0, 4)}****${newSecret.slice(-4)}`
    };
  }

  async listDeliveries({ companyId, webhookId, query = {} }) {
    await this.getWebhookById({ companyId, webhookId });
    const { page, limit, skip } = parsePagination(query);
    const filter = { companyId, webhookEndpointId: webhookId };

    const [items, total] = await Promise.all([
      WebhookDelivery.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).exec(),
      WebhookDelivery.countDocuments(filter)
    ]);

    return {
      items,
      pagination: { page, limit, total, pages: Math.ceil(total / limit) || 1 }
    };
  }

  async testWebhook({ companyId, webhookId, userId }) {
    const webhook = await this.getWebhookById({ companyId, webhookId });
    const eventId = `test:${crypto.randomUUID()}`;

    await WebhookEvent.create({
      companyId,
      eventId,
      eventType: 'webhook.test',
      resourceType: 'WebhookEndpoint',
      resourceId: String(webhook._id),
      payload: { test: true, triggeredBy: String(userId) }
    });

    return this.deliverToEndpoint({
      companyId,
      webhook,
      webhookEventId: eventId,
      eventType: 'webhook.test',
      resourceType: 'WebhookEndpoint',
      resourceId: String(webhook._id),
      payload: { test: true },
      actorId: userId
    });
  }

  async dispatchEventToWebhooks({
    companyId,
    eventId,
    eventType,
    resourceType,
    resourceId,
    payload = {},
    actorId = null
  }) {
    const endpoints = await WebhookEndpoint.find({
      companyId,
      status: 'ACTIVE',
      $or: [{ events: eventType }, { events: '*' }]
    }).exec();

    if (endpoints.length === 0) return [];

    try {
      await WebhookEvent.create({
        companyId,
        eventId,
        eventType,
        resourceType,
        resourceId: String(resourceId),
        payload
      });
    } catch (err) {
      if (err?.code !== 11000) throw err;
    }

    const queued = [];
    for (const endpoint of endpoints) {
      await enqueueAutomationJob({
        queueName: AUTOMATION_QUEUES.WEBHOOK_DELIVERY,
        jobName: 'deliver-webhook',
        jobId: `wh:${companyId}:${endpoint._id}:${eventId}`,
        payload: {
          companyId: String(companyId),
          webhookEndpointId: String(endpoint._id),
          webhookEventId: eventId,
          eventType,
          resourceType,
          resourceId: String(resourceId),
          payload,
          actorId: actorId ? String(actorId) : null
        }
      });
      queued.push(String(endpoint._id));
    }

    return queued;
  }

  async deliverToEndpoint({
    companyId,
    webhook,
    webhookEventId,
    eventType,
    resourceType,
    resourceId,
    payload = {},
    actorId = null
  }) {
    validateWebhookUrl(webhook.url);

    let delivery = await WebhookDelivery.findOne({
      companyId,
      webhookEndpointId: webhook._id,
      webhookEventId
    }).exec();

    if (delivery && delivery.status === 'DELIVERED') {
      return delivery;
    }

    if (!delivery) {
      delivery = await WebhookDelivery.create({
        companyId,
        webhookEndpointId: webhook._id,
        webhookEventId,
        eventType,
        targetUrl: webhook.url,
        status: webhook.status === 'ACTIVE' ? 'QUEUED' : 'SKIPPED_DISABLED'
      });
    }

    if (webhook.status !== 'ACTIVE') {
      delivery.status = 'SKIPPED_DISABLED';
      await delivery.save();
      return delivery;
    }

    const secret = decryptSecret(webhook.encryptedSecret);
    const bodyObj = {
      eventId: webhookEventId,
      eventType,
      eventVersion: '1.0',
      timestamp: new Date().toISOString(),
      companyId: String(companyId),
      resourceType,
      resourceId: String(resourceId),
      data: payload
    };
    const bodyString = JSON.stringify(bodyObj);
    const tsSec = Math.floor(Date.now() / 1000);
    const signature = signWebhookPayload({
      secret,
      timestamp: tsSec,
      payloadJson: bodyString
    });

    const headers = {
      'Content-Type': 'application/json',
      'X-ExportMate-Event': eventType,
      'X-ExportMate-Delivery-Id': String(delivery._id),
      'X-ExportMate-Signature': signature
    };

    const transport = webhookDeliveryOverride || defaultHttpPost;
    const maxAttempts = webhookDeliveryOverride ? 1 : Math.min(Number(env.WEBHOOK_MAX_ATTEMPTS || 3), 3);

    let lastRes = null;
    let lastErr = null;
    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      delivery.attempts += 1;
      try {
        lastRes = await transport({ url: webhook.url, bodyString, headers, body: bodyObj });
        if (lastRes?.ok) {
          delivery.status = 'DELIVERED';
          delivery.httpStatus = lastRes.status || 200;
          delivery.responseSnippet = lastRes.snippet || '';
          delivery.errorMessage = '';
          delivery.deliveredAt = new Date();
          await delivery.save();

          webhook.consecutiveFailures = 0;
          webhook.lastDeliveredAt = new Date();
          webhook.lastFailureReason = '';
          await webhook.save();

          await auditService.record({
            companyId,
            userId: actorId,
            action: AUDIT_ACTIONS.WEBHOOK_DELIVERED,
            resourceType: 'WebhookDelivery',
            resourceId: delivery._id,
            metadata: { webhookEndpointId: String(webhook._id), eventType, httpStatus: delivery.httpStatus }
          });

          return delivery;
        }
        lastErr = `HTTP ${lastRes?.status || 'UNKNOWN'}`;
      } catch (err) {
        lastErr = err.message || 'Webhook delivery request failed';
      }
    }

    delivery.status = 'FAILED';
    delivery.httpStatus = lastRes?.status || null;
    delivery.responseSnippet = lastRes?.snippet || '';
    delivery.errorMessage = lastErr || 'Webhook delivery failed';
    await delivery.save();

    webhook.consecutiveFailures = (webhook.consecutiveFailures || 0) + 1;
    webhook.lastFailureReason = delivery.errorMessage;
    if (webhook.consecutiveFailures >= 5) {
      webhook.status = 'AUTO_DISABLED_FAILURES';
    }
    await webhook.save();

    await auditService.record({
      companyId,
      userId: actorId,
      action: AUDIT_ACTIONS.WEBHOOK_FAILED,
      resourceType: 'WebhookDelivery',
      resourceId: delivery._id,
      metadata: {
        webhookEndpointId: String(webhook._id),
        eventType,
        error: delivery.errorMessage,
        consecutiveFailures: webhook.consecutiveFailures,
        autoDisabled: webhook.status === 'AUTO_DISABLED_FAILURES'
      }
    });

    return delivery;
  }
}

export const webhookService = new WebhookService();
