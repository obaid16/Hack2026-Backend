import { z } from 'zod';
import {
  COMMUNICATION_TEMPLATE_TYPES,
  DOMAIN_EVENT_TYPES,
  EMAIL_PROVIDERS,
  LOGISTICS_PROVIDERS,
  NOTIFICATION_CATEGORIES,
  WORKFLOW_ACTION_TYPES,
  WORKFLOW_CONDITION_OPERATORS,
  WORKFLOW_TRIGGERS
} from '../constants/automation.js';
import { objectIdSchema, paginationQuerySchema } from './common.validator.js';

export const idParamSchema = {
  params: z.object({ id: objectIdSchema })
};

export const connectionMessageParamSchema = {
  params: z.object({
    id: objectIdSchema,
    messageId: objectIdSchema
  })
};

// Module 1 — Email Integration
export const connectEmailSchema = {
  body: z
    .object({
      provider: z.enum(Object.values(EMAIL_PROVIDERS)),
      accountEmail: z.string().trim().email().max(254),
      scopes: z.array(z.string().trim().max(200)).optional()
    })
    .strict()
};

export const emailOAuthCallbackSchema = {
  params: z.object({ id: objectIdSchema }),
  body: z
    .object({
      code: z.string().trim().min(1).max(2000),
      state: z.string().trim().min(1).max(500)
    })
    .strict()
};

export const syncEmailSchema = {
  params: z.object({ id: objectIdSchema }),
  body: z
    .object({
      query: z.string().trim().max(300).optional()
    })
    .strict()
    .optional()
};

export const listEmailMessagesSchema = {
  params: z.object({ id: objectIdSchema }),
  query: paginationQuerySchema.extend({
    search: z.string().trim().max(200).optional()
  })
};

export const linkEmailMessageSchema = {
  params: z.object({ id: objectIdSchema }),
  body: z
    .object({
      entityType: z.enum(['Buyer', 'Supplier', 'Product', 'Enquiry', 'Quotation', 'Order', 'Shipment']),
      entityId: objectIdSchema
    })
    .strict()
};

export const createEnquiryDraftFromEmailSchema = {
  params: z.object({ id: objectIdSchema }),
  body: z
    .object({
      buyerId: objectIdSchema.optional(),
      destinationCountry: z.string().trim().max(100).optional(),
      currency: z.string().trim().max(10).optional(),
      requestedIncoterm: z.string().trim().max(20).optional(),
      notes: z.string().trim().max(2000).optional(),
      products: z
        .array(
          z.object({
            productId: objectIdSchema,
            requestedQuantity: z.number().positive(),
            unitOfMeasurement: z.string().trim().max(30).optional(),
            targetPrice: z.number().nonnegative().optional()
          })
        )
        .min(1)
    })
    .strict()
};

// Module 3 — Communication & Templates
export const createCommunicationTemplateSchema = {
  body: z
    .object({
      templateKey: z.string().trim().min(2).max(100),
      templateType: z.enum(COMMUNICATION_TEMPLATE_TYPES),
      name: z.string().trim().min(2).max(160),
      language: z.string().trim().max(16).optional(),
      subjectTemplate: z.string().trim().min(1).max(300),
      bodyTemplate: z.string().trim().min(1).max(20000),
      requiredPlaceholders: z.array(z.string().trim().max(80)).optional(),
      status: z.enum(['DRAFT', 'APPROVED', 'ARCHIVED']).optional()
    })
    .strict()
};

export const updateCommunicationTemplateSchema = {
  params: z.object({ id: objectIdSchema }),
  body: z
    .object({
      name: z.string().trim().min(2).max(160).optional(),
      subjectTemplate: z.string().trim().min(1).max(300).optional(),
      bodyTemplate: z.string().trim().min(1).max(20000).optional(),
      requiredPlaceholders: z.array(z.string().trim().max(80)).optional(),
      status: z.enum(['DRAFT', 'APPROVED', 'ARCHIVED']).optional()
    })
    .strict()
};

export const previewCommunicationSchema = {
  body: z
    .object({
      templateId: objectIdSchema.optional(),
      subject: z.string().trim().max(300).optional(),
      body: z.string().trim().max(20000).optional(),
      variables: z.record(z.any()).optional()
    })
    .strict()
};

export const sendCommunicationSchema = {
  body: z
    .object({
      recipientType: z.enum(['BUYER', 'SUPPLIER', 'INTERNAL', 'CUSTOM']).optional(),
      recipientEmail: z.string().trim().email().max(254),
      recipientName: z.string().trim().max(160).optional(),
      cc: z.array(z.string().trim().email()).optional(),
      templateId: objectIdSchema.optional(),
      subject: z.string().trim().max(300).optional(),
      body: z.string().trim().max(20000).optional(),
      variables: z.record(z.any()).optional(),
      relatedEntityType: z.string().trim().max(60).optional(),
      relatedEntityId: objectIdSchema.optional(),
      attachmentDocumentIds: z.array(objectIdSchema).optional(),
      approvalGranted: z.boolean().optional()
    })
    .strict()
};

export const listCommunicationsSchema = {
  query: paginationQuerySchema.extend({
    recipientType: z.enum(['BUYER', 'SUPPLIER', 'INTERNAL', 'CUSTOM']).optional(),
    status: z.enum(['DRAFT', 'QUEUED', 'SENT', 'PENDING_INTEGRATION', 'FAILED', 'REJECTED']).optional(),
    relatedEntityType: z.string().trim().max(60).optional(),
    relatedEntityId: objectIdSchema.optional()
  })
};

// Module 4 — Logistics & Tracking
export const registerTrackingSchema = {
  body: z
    .object({
      shipmentId: objectIdSchema,
      providerConnectionId: objectIdSchema.optional(),
      provider: z.enum(Object.values(LOGISTICS_PROVIDERS)),
      trackingNumber: z.string().trim().min(2).max(120),
      carrierName: z.string().trim().max(120).optional(),
      transportMode: z.enum(['SEA', 'AIR', 'ROAD', 'RAIL', 'COURIER', 'MULTIMODAL']).optional(),
      containerNumber: z.string().trim().max(60).optional(),
      bookingReference: z.string().trim().max(80).optional(),
      billOfLadingRef: z.string().trim().max(80).optional(),
      airWaybillRef: z.string().trim().max(80).optional()
    })
    .strict()
};

export const listTrackingsSchema = {
  query: paginationQuerySchema.extend({
    shipmentId: objectIdSchema.optional(),
    provider: z.enum(Object.values(LOGISTICS_PROVIDERS)).optional(),
    trackingStatus: z.string().trim().max(60).optional()
  })
};

// Module 5 — Notifications & Reminders
export const listNotificationsSchema = {
  query: paginationQuerySchema.extend({
    isRead: z.enum(['true', 'false']).optional(),
    category: z.enum(NOTIFICATION_CATEGORIES).optional(),
    priority: z.enum(['LOW', 'NORMAL', 'HIGH', 'CRITICAL']).optional()
  })
};

export const updateNotificationPreferencesSchema = {
  body: z
    .object({
      channels: z
        .object({
          inApp: z.boolean().optional(),
          email: z.boolean().optional(),
          sms: z.boolean().optional()
        })
        .strict()
        .optional(),
      mutedCategories: z.array(z.enum(NOTIFICATION_CATEGORIES)).optional(),
      quietHours: z
        .object({
          enabled: z.boolean().optional(),
          startHourUtc: z.number().int().min(0).max(23).optional(),
          endHourUtc: z.number().int().min(0).max(23).optional()
        })
        .strict()
        .optional(),
      dedupWindowMinutes: z.number().int().min(0).max(1440).optional()
    })
    .strict()
};

export const listRemindersSchema = {
  query: paginationQuerySchema.extend({
    status: z.enum(['PENDING', 'SENT', 'COMPLETED', 'CANCELLED']).optional(),
    reminderType: z.string().trim().max(80).optional()
  })
};

export const createReminderSchema = {
  body: z
    .object({
      userId: objectIdSchema.optional(),
      reminderType: z
        .enum([
          'PENDING_ENQUIRY',
          'QUOTATION_APPROVAL',
          'UNANSWERED_QUOTATION',
          'MISSING_DOCUMENT',
          'VALIDATION_ISSUE',
          'SHIPMENT_DEPARTURE',
          'SHIPMENT_ARRIVAL',
          'DELAYED_SHIPMENT',
          'EXPIRING_DOCUMENT',
          'OVERDUE_PAYMENT',
          'GENERAL_FOLLOW_UP'
        ])
        .optional(),
      title: z.string().trim().min(2).max(200),
      notes: z.string().trim().max(1000).optional(),
      dueAt: z.string().datetime(),
      relatedEntityType: z.string().trim().max(60).optional(),
      relatedEntityId: objectIdSchema.optional(),
      dedupKey: z.string().trim().max(160).optional()
    })
    .strict()
};

// Module 6 — Workflows
const workflowConditionSchema = z
  .object({
    field: z.string().trim().min(1).max(100),
    operator: z.enum(WORKFLOW_CONDITION_OPERATORS),
    value: z.any()
  })
  .strict();

const workflowActionSchema = z
  .object({
    actionType: z.enum(WORKFLOW_ACTION_TYPES),
    config: z.record(z.any()).optional(),
    requiresPreAuthorization: z.boolean().optional()
  })
  .strict();

export const createWorkflowSchema = {
  body: z
    .object({
      workflowKey: z.string().trim().min(2).max(80).optional(),
      name: z.string().trim().min(2).max(160),
      description: z.string().trim().max(600).optional(),
      trigger: z.enum(Object.values(WORKFLOW_TRIGGERS)),
      conditions: z.array(workflowConditionSchema).optional(),
      actions: z.array(workflowActionSchema).min(1),
      executionPolicy: z
        .object({
          preAuthorized: z.boolean().optional(),
          maxExecutionsPerHour: z.number().int().min(1).max(1000).optional(),
          maxChainDepth: z.number().int().min(1).max(5).optional(),
          eligibleRecipientEmails: z.array(z.string().trim().email()).optional()
        })
        .strict()
        .optional()
    })
    .strict()
};

export const updateWorkflowSchema = {
  params: z.object({ id: objectIdSchema }),
  body: z
    .object({
      name: z.string().trim().min(2).max(160).optional(),
      description: z.string().trim().max(600).optional(),
      conditions: z.array(workflowConditionSchema).optional(),
      actions: z.array(workflowActionSchema).min(1).optional(),
      executionPolicy: z
        .object({
          preAuthorized: z.boolean().optional(),
          maxExecutionsPerHour: z.number().int().min(1).max(1000).optional(),
          maxChainDepth: z.number().int().min(1).max(5).optional(),
          eligibleRecipientEmails: z.array(z.string().trim().email()).optional()
        })
        .strict()
        .optional()
    })
    .strict()
};

export const testOrExecuteWorkflowSchema = {
  params: z.object({ id: objectIdSchema }),
  body: z
    .object({
      context: z.record(z.any()).optional(),
      triggerEventId: z.string().trim().max(200).optional(),
      chainDepth: z.number().int().min(0).max(10).optional()
    })
    .strict()
    .optional()
};

export const listWorkflowsSchema = {
  query: paginationQuerySchema.extend({
    status: z.enum(['DRAFT', 'ACTIVE', 'PAUSED', 'ARCHIVED']).optional(),
    trigger: z.enum(Object.values(WORKFLOW_TRIGGERS)).optional()
  })
};

export const listExecutionsSchema = {
  query: paginationQuerySchema.extend({
    status: z.enum(['QUEUED', 'RUNNING', 'COMPLETED', 'COMPLETED_WITH_ERRORS', 'FAILED', 'CANCELLED', 'SKIPPED_CONDITION']).optional()
  })
};

// Module 7 — Webhooks
export const createWebhookSchema = {
  body: z
    .object({
      name: z.string().trim().min(2).max(160),
      url: z.string().trim().url().max(500),
      events: z.array(z.union([z.literal('*'), z.enum(Object.values(DOMAIN_EVENT_TYPES))])).min(1),
      secret: z.string().trim().min(16).max(256).optional()
    })
    .strict()
};

export const updateWebhookSchema = {
  params: z.object({ id: objectIdSchema }),
  body: z
    .object({
      name: z.string().trim().min(2).max(160).optional(),
      url: z.string().trim().url().max(500).optional(),
      events: z.array(z.union([z.literal('*'), z.enum(Object.values(DOMAIN_EVENT_TYPES))])).min(1).optional(),
      status: z.enum(['ACTIVE', 'DISABLED']).optional()
    })
    .strict()
};

// Module 8 — Integrations Dashboard
export const createIntegrationConnectionSchema = {
  body: z
    .object({
      category: z.enum(['EMAIL', 'LOGISTICS', 'EXCHANGE_RATE', 'ERP', 'ACCOUNTING', 'CRM']),
      providerKey: z.string().trim().min(2).max(80),
      displayName: z.string().trim().min(2).max(160),
      settings: z.record(z.any()).optional(),
      credentials: z.record(z.any()).optional()
    })
    .strict()
};

export const listSyncLogsSchema = {
  query: paginationQuerySchema.extend({
    category: z.string().trim().max(40).optional(),
    status: z.enum(['STARTED', 'COMPLETED', 'PENDING_CREDENTIALS', 'FAILED']).optional()
  })
};
