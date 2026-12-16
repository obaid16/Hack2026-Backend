# ExportMate AI — Background Queue & Worker Reliability Report (Phase 9)

## 1. Registered BullMQ Queues & Executors

| Queue Name | Module | Max Attempts | Backoff Policy | Idempotency Key Strategy |
| --- | --- | --- | --- | --- |
| `document-verification` | Phase 3 Storage | `3` | Exponential | `doc-ver:{companyId}:{documentId}:v{version}` |
| `storage-cleanup` | Phase 3 Storage | `3` | Exponential | Storage key cleanup |
| `ai-document-processing` | Phase 4 OCR/AI | `AI_MAX_PROCESSING_ATTEMPTS` (`3`) | Exponential (`2000ms`) | `ai-proc:{companyId}:{processingId}` |
| `cross-document-validation` | Phase 6 Validation | `VALIDATION_MAX_ATTEMPTS` (`3`) | Exponential (`1500ms`) | `val-run:{companyId}:{validationRunId}` |
| `intelligence-jobs` | Phase 7 Intelligence | `INTELLIGENCE_MAX_JOB_ATTEMPTS` (`3`) | Exponential | `{jobType}:{companyId}:{recordId}` |
| `email-sync` | Phase 8 Email | `AUTOMATION_MAX_ATTEMPTS` (`3`) | Exponential (`1500ms`) | Connection sync job |
| `email-processing` | Phase 8 Email | `AUTOMATION_MAX_ATTEMPTS` (`3`) | Exponential (`1500ms`) | Message ID dedup |
| `communication` | Phase 8 Comms | `AUTOMATION_MAX_ATTEMPTS` (`3`) | Exponential (`1500ms`) | Explicit log ID |
| `shipment-tracking` | Phase 8 Logistics | `AUTOMATION_MAX_ATTEMPTS` (`3`) | Exponential (`1500ms`) | `eventHash` dedup |
| `notifications` | Phase 8 Alerts | `AUTOMATION_MAX_ATTEMPTS` (`3`) | Exponential (`1500ms`) | `dedupKey` + window |
| `reminders` | Phase 8 Alerts | `AUTOMATION_MAX_ATTEMPTS` (`3`) | Exponential (`1500ms`) | `PENDING` `dedupKey` |
| `workflow-execution` | Phase 8 Automation | `AUTOMATION_MAX_ATTEMPTS` (`3`) | Exponential (`1500ms`) | `wfx:{companyId}:{executionId}` + unique `{companyId, workflowId, triggerEventId}` |
| `webhook-delivery` | Phase 8 Webhooks | `WEBHOOK_MAX_ATTEMPTS` (`3`) | Exponential (`1500ms`) | `wh:{companyId}:{webhookEndpointId}:{eventId}` + unique `WebhookDelivery` |
| `integration-sync` | Phase 8 Integrations | `AUTOMATION_MAX_ATTEMPTS` (`3`) | Exponential (`1500ms`) | Connection sync log |

---

## 2. Production Redis + Dedicated Worker vs. Local In-Process Fallback

- **Durable Production Mode (`REDIS_URL` set):**
  - `queueManager.js` uses `IORedis` (`maxRetriesPerRequest: null`) + BullMQ `Queue`/`Worker` (`concurrency: 5`).
  - Dedicated worker process entrypoint added at [src/worker.js](file:///c:/Users/USER/Desktop/ExportMate/backend/src/worker.js) (`npm run worker`) with `SIGINT`/`SIGTERM` graceful shutdown and 15s forced-exit guard.
  - Persistent MongoDB trigger/execution records (`WorkflowTriggerEvent`, `WorkflowExecution`, `WebhookDelivery`, `DocumentProcessing`, `ValidationRun`) ensure domain events are persisted before dispatch, preventing silent loss when jobs retry after transient failures.
- **Local Development / CI Test Fallback (`REDIS_URL` empty):**
  - Uses bounded `setImmediate` in-process promises (`async-in-process` / `async-in-process-limited`), drained during graceful shutdown (`waitForLocalAutomationJobs()` in `server.js`).
  - **Limitation:** Local in-process jobs do NOT survive a process crash or multi-instance horizontal scaling. **Production deployments MUST provision Managed Redis and run `npm run worker`.**

---

## 3. Reliability Guarantees Verified
- Duplicate domain event arrivals hit MongoDB unique indexes on `WorkflowTriggerEvent` (`{ companyId, eventId }`) and `WorkflowExecution` (`{ companyId, workflowId, triggerEventId }`).
- Webhook endpoints auto-disable cleanly after `5` consecutive delivery failures (`AUTO_DISABLED_FAILURES`).
- Redis live failover could not be exercised locally because Redis was not running on the local Windows host (`queue.status === 'pending_configuration'`).
