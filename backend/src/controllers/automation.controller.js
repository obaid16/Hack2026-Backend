import { communicationService } from '../services/automation/communication.service.js';
import { emailIntegrationService } from '../services/automation/emailIntegration.service.js';
import { integrationManagerService } from '../services/automation/integrationManager.service.js';
import { logisticsService } from '../services/automation/logistics.service.js';
import { notificationService } from '../services/automation/notification.service.js';
import { webhookService } from '../services/automation/webhook.service.js';
import { workflowService } from '../services/automation/workflow.service.js';
import { sendCreated, sendSuccess } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { extractRequestMeta } from '../utils/requestMeta.js';

// Module 1 — Email Integration
export const getEmailProviders = asyncHandler(async (_req, res) => {
  const providers = emailIntegrationService.getProviders();
  return sendSuccess(res, { message: 'Email providers retrieved', data: { providers } });
});

export const connectEmailAccount = asyncHandler(async (req, res) => {
  const result = await emailIntegrationService.connectAccount({
    companyId: req.companyContext.companyId,
    userId: req.user.id,
    payload: req.body,
    requestMeta: extractRequestMeta(req)
  });
  return sendCreated(res, { message: 'Email connection initialized', data: result });
});

export const handleEmailOAuthCallback = asyncHandler(async (req, res) => {
  const connection = await emailIntegrationService.handleOAuthCallback({
    companyId: req.companyContext.companyId,
    userId: req.user.id,
    connectionId: req.params.id,
    code: req.body.code,
    state: req.body.state,
    requestMeta: extractRequestMeta(req)
  });
  return sendSuccess(res, { message: 'Email OAuth connection completed', data: { connection } });
});

export const listEmailConnections = asyncHandler(async (req, res) => {
  const connections = await emailIntegrationService.listConnections({
    companyId: req.companyContext.companyId
  });
  return sendSuccess(res, { message: 'Email connections retrieved', data: { connections } });
});

export const disconnectEmailConnection = asyncHandler(async (req, res) => {
  const connection = await emailIntegrationService.disconnectConnection({
    companyId: req.companyContext.companyId,
    connectionId: req.params.id,
    userId: req.user.id,
    requestMeta: extractRequestMeta(req)
  });
  return sendSuccess(res, { message: 'Email connection disconnected', data: { connection } });
});

export const syncEmailConnection = asyncHandler(async (req, res) => {
  const result = await emailIntegrationService.syncConnectionMessages({
    companyId: req.companyContext.companyId,
    connectionId: req.params.id,
    userId: req.user.id,
    query: req.body?.query || '',
    requestMeta: extractRequestMeta(req)
  });
  return sendSuccess(res, { message: 'Email messages synchronized', data: result });
});

export const listEmailMessages = asyncHandler(async (req, res) => {
  const { items, meta } = await emailIntegrationService.listMessages({
    companyId: req.companyContext.companyId,
    connectionId: req.params.id,
    query: req.query
  });
  return sendSuccess(res, { message: 'Email messages retrieved', data: { messages: items }, meta });
});

export const getEmailMessage = asyncHandler(async (req, res) => {
  const result = await emailIntegrationService.getMessageById({
    companyId: req.companyContext.companyId,
    connectionId: req.params.id,
    messageId: req.params.messageId
  });
  return sendSuccess(res, { message: 'Email message retrieved', data: result });
});

export const linkEmailMessage = asyncHandler(async (req, res) => {
  const link = await emailIntegrationService.linkMessage({
    companyId: req.companyContext.companyId,
    messageId: req.params.id,
    userId: req.user.id,
    payload: req.body,
    requestMeta: extractRequestMeta(req)
  });
  return sendCreated(res, { message: 'Email linked to business record', data: { link } });
});

export const createEnquiryDraftFromEmail = asyncHandler(async (req, res) => {
  const enquiry = await emailIntegrationService.createEnquiryDraftFromMessage({
    companyId: req.companyContext.companyId,
    messageId: req.params.id,
    userId: req.user.id,
    payload: req.body,
    requestMeta: extractRequestMeta(req)
  });
  return sendCreated(res, { message: 'Enquiry draft created from email for human review', data: { enquiry } });
});

// Module 3 — Communication
export const listCommunicationTemplates = asyncHandler(async (req, res) => {
  const templates = await communicationService.listTemplates({
    companyId: req.companyContext.companyId
  });
  return sendSuccess(res, { message: 'Communication templates retrieved', data: { templates } });
});

export const createCommunicationTemplate = asyncHandler(async (req, res) => {
  const template = await communicationService.createTemplate({
    companyId: req.companyContext.companyId,
    userId: req.user.id,
    payload: req.body
  });
  return sendCreated(res, { message: 'Communication template created', data: { template } });
});

export const updateCommunicationTemplate = asyncHandler(async (req, res) => {
  const template = await communicationService.updateTemplate({
    companyId: req.companyContext.companyId,
    templateId: req.params.id,
    userId: req.user.id,
    payload: req.body
  });
  return sendSuccess(res, { message: 'Communication template updated', data: { template } });
});

export const previewCommunication = asyncHandler(async (req, res) => {
  const preview = await communicationService.previewCommunication({
    companyId: req.companyContext.companyId,
    payload: req.body
  });
  return sendSuccess(res, { message: 'Communication preview generated', data: { preview } });
});

export const sendCommunication = asyncHandler(async (req, res) => {
  const communication = await communicationService.sendCommunication({
    companyId: req.companyContext.companyId,
    userId: req.user.id,
    payload: req.body,
    requestMeta: extractRequestMeta(req)
  });
  return sendCreated(res, { message: 'Communication processed', data: { communication } });
});

export const listCommunications = asyncHandler(async (req, res) => {
  const { items, pagination, meta } = await communicationService.listHistory({
    companyId: req.companyContext.companyId,
    query: req.query
  });
  return sendSuccess(res, {
    message: 'Communications history retrieved',
    data: { communications: items },
    meta: meta || pagination
  });
});

export const getCommunication = asyncHandler(async (req, res) => {
  const communication = await communicationService.getById({
    companyId: req.companyContext.companyId,
    communicationId: req.params.id
  });
  return sendSuccess(res, { message: 'Communication retrieved', data: { communication } });
});

// Module 4 — Logistics & Tracking
export const getLogisticsProviders = asyncHandler(async (_req, res) => {
  const providers = logisticsService.getProviders();
  return sendSuccess(res, { message: 'Logistics providers retrieved', data: { providers } });
});

export const registerShipmentTracking = asyncHandler(async (req, res) => {
  const tracking = await logisticsService.registerTracking({
    companyId: req.companyContext.companyId,
    userId: req.user.id,
    payload: req.body,
    requestMeta: extractRequestMeta(req)
  });
  return sendCreated(res, { message: 'Shipment tracking registered', data: { tracking } });
});

export const listShipmentTrackings = asyncHandler(async (req, res) => {
  const { items, meta } = await logisticsService.listTrackings({
    companyId: req.companyContext.companyId,
    query: req.query
  });
  return sendSuccess(res, { message: 'Shipment trackings retrieved', data: { trackings: items }, meta });
});

export const getShipmentTracking = asyncHandler(async (req, res) => {
  const tracking = await logisticsService.getTrackingById({
    companyId: req.companyContext.companyId,
    trackingId: req.params.id
  });
  return sendSuccess(res, { message: 'Shipment tracking retrieved', data: { tracking } });
});

export const syncShipmentTracking = asyncHandler(async (req, res) => {
  const result = await logisticsService.syncTracking({
    companyId: req.companyContext.companyId,
    trackingId: req.params.id,
    userId: req.user.id,
    requestMeta: extractRequestMeta(req)
  });
  return sendSuccess(res, { message: 'Shipment tracking synchronized', data: result });
});

export const listShipmentTrackingEvents = asyncHandler(async (req, res) => {
  const { items, meta } = await logisticsService.listEvents({
    companyId: req.companyContext.companyId,
    trackingId: req.params.id,
    query: req.query
  });
  return sendSuccess(res, { message: 'Tracking events retrieved', data: { events: items }, meta });
});

export const deleteShipmentTracking = asyncHandler(async (req, res) => {
  await logisticsService.deleteTracking({
    companyId: req.companyContext.companyId,
    trackingId: req.params.id
  });
  return sendSuccess(res, { message: 'Shipment tracking removed' });
});

// Module 5 — Notifications & Reminders
export const listNotifications = asyncHandler(async (req, res) => {
  const { items, unreadCount, pagination } = await notificationService.listNotifications({
    companyId: req.companyContext.companyId,
    userId: req.user.id,
    query: req.query
  });
  return sendSuccess(res, {
    message: 'Notifications retrieved',
    data: { notifications: items, unreadCount },
    meta: pagination
  });
});

export const markNotificationRead = asyncHandler(async (req, res) => {
  const notification = await notificationService.markRead({
    companyId: req.companyContext.companyId,
    userId: req.user.id,
    notificationId: req.params.id
  });
  return sendSuccess(res, { message: 'Notification marked as read', data: { notification } });
});

export const markAllNotificationsRead = asyncHandler(async (req, res) => {
  const result = await notificationService.markAllRead({
    companyId: req.companyContext.companyId,
    userId: req.user.id
  });
  return sendSuccess(res, { message: 'All notifications marked as read', data: result });
});

export const getNotificationPreferences = asyncHandler(async (req, res) => {
  const preferences = await notificationService.getPreferences({
    companyId: req.companyContext.companyId,
    userId: req.user.id
  });
  return sendSuccess(res, { message: 'Notification preferences retrieved', data: { preferences } });
});

export const updateNotificationPreferences = asyncHandler(async (req, res) => {
  const preferences = await notificationService.updatePreferences({
    companyId: req.companyContext.companyId,
    userId: req.user.id,
    payload: req.body
  });
  return sendSuccess(res, { message: 'Notification preferences updated', data: { preferences } });
});

export const listReminders = asyncHandler(async (req, res) => {
  const { items, pagination } = await notificationService.listReminders({
    companyId: req.companyContext.companyId,
    userId: req.user.id,
    query: req.query
  });
  return sendSuccess(res, {
    message: 'Reminders retrieved',
    data: { reminders: items },
    meta: pagination
  });
});

export const createReminder = asyncHandler(async (req, res) => {
  const reminder = await notificationService.createReminder({
    companyId: req.companyContext.companyId,
    userId: req.user.id,
    payload: req.body,
    requestMeta: extractRequestMeta(req)
  });
  return sendCreated(res, { message: 'Reminder created', data: { reminder } });
});

export const completeReminder = asyncHandler(async (req, res) => {
  const reminder = await notificationService.completeReminder({
    companyId: req.companyContext.companyId,
    userId: req.user.id,
    reminderId: req.params.id,
    requestMeta: extractRequestMeta(req)
  });
  return sendSuccess(res, { message: 'Reminder completed', data: { reminder } });
});

// Module 6 — Workflows
export const listWorkflows = asyncHandler(async (req, res) => {
  const { items, pagination } = await workflowService.listWorkflows({
    companyId: req.companyContext.companyId,
    query: req.query
  });
  return sendSuccess(res, { message: 'Workflows retrieved', data: { workflows: items }, meta: pagination });
});

export const createWorkflow = asyncHandler(async (req, res) => {
  const workflow = await workflowService.createWorkflow({
    companyId: req.companyContext.companyId,
    userId: req.user.id,
    payload: req.body,
    requestMeta: extractRequestMeta(req)
  });
  return sendCreated(res, { message: 'Workflow created', data: { workflow } });
});

export const getWorkflow = asyncHandler(async (req, res) => {
  const workflow = await workflowService.getWorkflowById({
    companyId: req.companyContext.companyId,
    workflowId: req.params.id
  });
  return sendSuccess(res, { message: 'Workflow retrieved', data: { workflow } });
});

export const updateWorkflow = asyncHandler(async (req, res) => {
  const workflow = await workflowService.updateWorkflow({
    companyId: req.companyContext.companyId,
    workflowId: req.params.id,
    userId: req.user.id,
    payload: req.body
  });
  return sendSuccess(res, { message: 'Workflow updated', data: { workflow } });
});

export const activateWorkflow = asyncHandler(async (req, res) => {
  const workflow = await workflowService.activateWorkflow({
    companyId: req.companyContext.companyId,
    workflowId: req.params.id,
    userId: req.user.id,
    requestMeta: extractRequestMeta(req)
  });
  return sendSuccess(res, { message: 'Workflow activated', data: { workflow } });
});

export const pauseWorkflow = asyncHandler(async (req, res) => {
  const workflow = await workflowService.pauseWorkflow({
    companyId: req.companyContext.companyId,
    workflowId: req.params.id,
    userId: req.user.id,
    requestMeta: extractRequestMeta(req)
  });
  return sendSuccess(res, { message: 'Workflow paused', data: { workflow } });
});

export const testWorkflow = asyncHandler(async (req, res) => {
  const result = await workflowService.testWorkflow({
    companyId: req.companyContext.companyId,
    workflowId: req.params.id,
    sampleContext: req.body?.context || {}
  });
  return sendSuccess(res, { message: 'Workflow dry-run evaluated', data: { result } });
});

export const executeWorkflow = asyncHandler(async (req, res) => {
  const result = await workflowService.executeWorkflow({
    companyId: req.companyContext.companyId,
    workflowId: req.params.id,
    userId: req.user.id,
    triggerEventId: req.body?.triggerEventId || null,
    context: req.body?.context || {},
    chainDepth: req.body?.chainDepth ?? 0
  });
  return sendCreated(res, { message: 'Workflow executed', data: result });
});

export const listWorkflowExecutions = asyncHandler(async (req, res) => {
  const { items, pagination } = await workflowService.listExecutions({
    companyId: req.companyContext.companyId,
    workflowId: req.params.id || null,
    query: req.query
  });
  return sendSuccess(res, {
    message: 'Workflow executions retrieved',
    data: { executions: items },
    meta: pagination
  });
});

export const cancelWorkflowExecution = asyncHandler(async (req, res) => {
  const execution = await workflowService.cancelExecution({
    companyId: req.companyContext.companyId,
    executionId: req.params.id
  });
  return sendSuccess(res, { message: 'Workflow execution cancelled', data: { execution } });
});

// Module 7 — Webhooks
export const listWebhooks = asyncHandler(async (req, res) => {
  const { items, pagination } = await webhookService.listWebhooks({
    companyId: req.companyContext.companyId,
    query: req.query
  });
  return sendSuccess(res, { message: 'Webhooks retrieved', data: { webhooks: items }, meta: pagination });
});

export const createWebhook = asyncHandler(async (req, res) => {
  const result = await webhookService.createWebhook({
    companyId: req.companyContext.companyId,
    userId: req.user.id,
    payload: req.body,
    requestMeta: extractRequestMeta(req)
  });
  return sendCreated(res, { message: 'Webhook endpoint created', data: result });
});

export const updateWebhook = asyncHandler(async (req, res) => {
  const webhook = await webhookService.updateWebhook({
    companyId: req.companyContext.companyId,
    webhookId: req.params.id,
    userId: req.user.id,
    payload: req.body
  });
  return sendSuccess(res, { message: 'Webhook endpoint updated', data: { webhook } });
});

export const deleteWebhook = asyncHandler(async (req, res) => {
  await webhookService.deleteWebhook({
    companyId: req.companyContext.companyId,
    webhookId: req.params.id
  });
  return sendSuccess(res, { message: 'Webhook endpoint deleted' });
});

export const rotateWebhookSecret = asyncHandler(async (req, res) => {
  const result = await webhookService.rotateSecret({
    companyId: req.companyContext.companyId,
    webhookId: req.params.id,
    userId: req.user.id
  });
  return sendSuccess(res, { message: 'Webhook signing secret rotated', data: result });
});

export const testWebhook = asyncHandler(async (req, res) => {
  const delivery = await webhookService.testWebhook({
    companyId: req.companyContext.companyId,
    webhookId: req.params.id,
    userId: req.user.id
  });
  return sendSuccess(res, { message: 'Webhook test delivery processed', data: { delivery } });
});

export const listWebhookDeliveries = asyncHandler(async (req, res) => {
  const { items, pagination } = await webhookService.listDeliveries({
    companyId: req.companyContext.companyId,
    webhookId: req.params.id,
    query: req.query
  });
  return sendSuccess(res, {
    message: 'Webhook deliveries retrieved',
    data: { deliveries: items },
    meta: pagination
  });
});

// Module 8 — Integration Management Dashboard
export const getIntegrationsOverview = asyncHandler(async (req, res) => {
  const overview = await integrationManagerService.getOverview({
    companyId: req.companyContext.companyId
  });
  return sendSuccess(res, { message: 'Integrations overview retrieved', data: { overview } });
});

export const getAvailableIntegrations = asyncHandler(async (_req, res) => {
  const providers = integrationManagerService.getAvailableProviders();
  return sendSuccess(res, { message: 'Available integration providers retrieved', data: { providers } });
});

export const upsertIntegrationConnection = asyncHandler(async (req, res) => {
  const connection = await integrationManagerService.upsertConnection({
    companyId: req.companyContext.companyId,
    userId: req.user.id,
    payload: req.body,
    requestMeta: extractRequestMeta(req)
  });
  return sendCreated(res, { message: 'Integration connection saved', data: { connection } });
});

export const testIntegrationConnection = asyncHandler(async (req, res) => {
  const result = await integrationManagerService.testConnection({
    companyId: req.companyContext.companyId,
    connectionId: req.params.id
  });
  return sendSuccess(res, { message: 'Integration connection tested', data: result });
});

export const syncIntegrationConnection = asyncHandler(async (req, res) => {
  const result = await integrationManagerService.syncConnection({
    companyId: req.companyContext.companyId,
    connectionId: req.params.id,
    userId: req.user.id,
    requestMeta: extractRequestMeta(req)
  });
  return sendSuccess(res, { message: 'Integration sync completed', data: result });
});

export const disconnectIntegrationConnection = asyncHandler(async (req, res) => {
  const connection = await integrationManagerService.disconnectConnection({
    companyId: req.companyContext.companyId,
    connectionId: req.params.id,
    userId: req.user.id,
    requestMeta: extractRequestMeta(req)
  });
  return sendSuccess(res, { message: 'Integration connection disconnected', data: { connection } });
});

export const listIntegrationSyncLogs = asyncHandler(async (req, res) => {
  const { items, pagination } = await integrationManagerService.listSyncLogs({
    companyId: req.companyContext.companyId,
    query: req.query
  });
  return sendSuccess(res, {
    message: 'Integration sync logs retrieved',
    data: { syncLogs: items },
    meta: pagination
  });
});
