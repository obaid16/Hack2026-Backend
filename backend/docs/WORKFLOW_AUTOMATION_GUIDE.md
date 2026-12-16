# ExportMate AI — Workflow Automation & Notifications Guide (Phase 8)

## 1. Domain Event Bus (`src/events/domainEvents.js`)

After verified DB persistence, Phase 2–7 services emit domain events safely via `publishDomainEvent()`:
- `enquiry.created`, `enquiry.assigned`
- `quotation.created`, `quotation.approved`
- `order.confirmed`
- `document.uploaded`
- `document.processing.completed`
- `document.validation.completed`, `validation.critical_finding`
- `shipment.dispatched`, `shipment.delayed`, `shipment.arrived`
- `risk.critical`

Every event is persisted idempotently in `WorkflowTriggerEvent` (`{ companyId, eventId }`). Consumer failures are logged and isolated so core business writes never fail.

---

## 2. Declarative Workflow Engine (`/api/v1/automation/workflows`)

Workflows are company-scoped, versioned, and strictly declarative (zero `eval`, `Function`, or dynamic JavaScript).

### Supported Condition Operators
`eq`, `neq`, `gt`, `gte`, `lt`, `lte`, `in`, `contains` against dotted field paths (`getNestedValue(context, field)`).

### Supported Action Types
- `CREATE_NOTIFICATION`
- `CREATE_REMINDER`
- `CREATE_FOLLOW_UP_TASK`
- `SEND_APPROVED_TEMPLATE` (enforces `executionPolicy.preAuthorizedBy` and `eligibleRecipientEmails` allowlist, plus communication approval gates for quotations/invoices)
- `ASSIGN_RECORD`
- `TRIGGER_SHIPMENT_SYNC`
- `START_VALIDATION` / `REQUEST_DOCUMENT_PROCESSING` / `CREATE_DRAFT_QUOTATION` / `CREATE_RISK_ASSESSMENT` (guarded with `SKIPPED_APPROVAL_REQUIRED` if unapproved)

### Safety & Loop Guards
1. **Chain Depth Limit**: `chainDepth <= executionPolicy.maxChainDepth` (default `2`). Exceeding throws `422 WORKFLOW_LOOP_PREVENTED`.
2. **Hourly Rate Limit**: Checks `WorkflowExecution` count over the last hour against `maxExecutionsPerHour` (default `60`).
3. **Idempotency**: Unique index on `{ companyId, workflowId, triggerEventId }`.
4. **Cancellation**: `POST /automation/workflows/executions/:id/cancel` stops execution between steps.

---

## 3. Notifications & Reminders (`/api/v1/notifications`, `/api/v1/reminders`)

- **Quiet Hours**: Configurable per user (`quietHours.enabled`, `startHourUtc`, `endHourUtc` with midnight wraparound). Non-critical notifications created inside quiet hours receive `deliveryStatus: 'DEFERRED_QUIET_HOURS'`. `CRITICAL` alerts bypass quiet hours.
- **Deduplication**: Matching `{ companyId, userId, dedupKey }` within `dedupWindowMinutes` (default `60`) prevents alert fatigue.
- **Reminders**: Deduplicated per `PENDING` `dedupKey`, filterable by `status` and `reminderType`, and completable via `PATCH /api/v1/reminders/:id/complete`.
