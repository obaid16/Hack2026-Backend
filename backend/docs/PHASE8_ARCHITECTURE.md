# ExportMate AI – Phase 8 Architecture: Automation, Email Intake, Logistics, Notifications, Workflows & Webhooks

## 1. Objective & Architectural Principles

Phase 8 connects ExportMate AI to external messaging, logistics, and webhook ecosystems while preserving strict **human control**, **tenant isolation**, **idempotency**, and **credential encryption**.

### Core Guardrails
1. **Human Approval Before Binding Commitments**: Automated rules and email intake never confirm orders, approve HS classifications, waive critical validation findings, or send unapproved quotations/invoices.
2. **Declarative Conditions Only**: Workflow automation rules evaluate validated declarative operators (`eq`, `neq`, `gt`, `gte`, `lt`, `lte`, `in`, `contains`) — arbitrary code execution or dynamic JS evaluation is strictly forbidden.
3. **Encrypted Credentials**: OAuth refresh tokens, logistics keys, and integration credentials are encrypted at rest via AES-256-GCM (`cryptoVault.js`) using `INTEGRATION_ENCRYPTION_KEY`, and are redacted from all API responses and audit logs.
4. **Honest External Statuses**: Unconfigured providers return explicit `pending_configuration` / `PROVIDER_UNAVAILABLE` states and never fabricate emails sent or carrier tracking milestones.
5. **SSRF & Webhook Hardening**: Outbound webhooks and external OAuth/logistics HTTP calls validate URLs against private/loopback IP ranges and enforce HTTPS.

---

## 2. Database Models (`backend/src/models/`)

- **Email & Document Intake**: `EmailConnection`, `EmailMessage`, `EmailAttachment`, `EmailBusinessLink`
- **Communication**: `CommunicationTemplate`, `CommunicationLog`
- **Logistics & Tracking**: `LogisticsProviderConnection`, `ShipmentTracking`, `TrackingEvent`
- **Notifications & Reminders**: `Notification`, `NotificationPreference`, `Reminder`
- **Workflow Automation**: `Workflow`, `WorkflowExecution`, `WorkflowExecutionStep`, `WorkflowTriggerEvent`
- **Webhooks & Integration Dashboard**: `WebhookEndpoint`, `WebhookEvent`, `WebhookDelivery`, `IntegrationConnection`, `IntegrationSyncLog`

Every tenant-scoped model indexes `companyId`, status, timestamps, and unique keys for duplicate protection (e.g., `{ companyId, connectionId, providerMessageId }`, `{ companyId, shipmentTrackingId, eventHash }`, `{ companyId, workflowId, triggerEventId }`). No permanent business history models use destructive TTL expiry.

---

## 3. Event-Driven Architecture & Background Queues

### Domain Events (`src/events/domainEvents.js`)
Published **after** DB commit by business services:
- `enquiry.created`, `enquiry.assigned`
- `quotation.created`, `quotation.approved`
- `order.confirmed`
- `document.uploaded`, `document.processing.completed`
- `validation.completed`, `risk.critical`
- `shipment.dispatched`, `shipment.arrived`, `shipment.delayed`

Events persist to `WorkflowTriggerEvent` (unique `eventId`), trigger matching active workflows, notify users per preferences, and enqueue signed deliveries to subscribed `WebhookEndpoint`s. Consumer failures are isolated and logged without rolling back completed source transactions.

### BullMQ Queues (`src/jobs/automation.jobs.js`)
Extends `queueManager.js` cleanly with queues:
- `email-sync`, `email-processing`, `communication`, `shipment-tracking`, `notifications`, `reminders`, `workflow-execution`, `webhook-delivery`, `integration-sync`.

In production (`REDIS_URL` configured), jobs run durably via BullMQ with exponential backoff (`AUTOMATION_MAX_ATTEMPTS`, `WEBHOOK_MAX_ATTEMPTS`). In local development without Redis, execution falls back to a clearly logged limited in-process async mode (`waitForLocalAutomationJobs()`).

---

## 4. Security, RBAC & API Namespaces

Adds granular permissions to `src/constants/roles.js`:
- Email: `EMAIL_CONNECTION_VIEW`, `EMAIL_CONNECTION_MANAGE`, `EMAIL_MESSAGES_VIEW`, `EMAIL_MESSAGES_LINK`
- Communication: `COMMUNICATION_VIEW`, `COMMUNICATION_SEND`, `COMMUNICATION_TEMPLATE_MANAGE`
- Tracking: `SHIPMENT_TRACKING_VIEW`, `SHIPMENT_TRACKING_MANAGE`
- Notifications: `NOTIFICATIONS_VIEW`, `NOTIFICATIONS_MANAGE`
- Automation: `AUTOMATION_VIEW`, `AUTOMATION_CREATE`, `AUTOMATION_UPDATE`, `AUTOMATION_EXECUTE`, `AUTOMATION_MANAGE`
- Webhooks & Integrations: `WEBHOOK_VIEW`, `WEBHOOK_MANAGE`, `INTEGRATIONS_VIEW`, `INTEGRATIONS_MANAGE`

API Namespaces mounted under `/api/v1`:
- `/integrations/email`
- `/communications`
- `/integrations/logistics`
- `/notifications`
- `/reminders`
- `/automation/workflows`
- `/integrations/webhooks`
- `/integrations`
