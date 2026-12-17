# ExportMate AI – Phase 6 Architecture: Cross-Document Validation, Consistency Engine & Discrepancy Management

## 1. Objective & Architectural Principles

Phase 6 introduces a **deterministic, multi-source cross-document validation and discrepancy resolution engine** under `/api/v1/validations`. It compares export documents and business records across the ExportMate lifecycle without mutating source records or treating unverified AI outputs as facts.

### Core Principles
1. **Deterministic Evaluation**: All exact matches, text normalizations, date parsing, unit conversions, currency checks, and `decimal.js` financial tolerances execute deterministically in Node.js—never delegated to an LLM.
2. **Source-of-Truth Hierarchy**:
   1. Confirmed / active business records (`Order`, `Shipment`, `Quotation`, `Buyer`, `Company`, `Product` with `VERIFIED` HS codes)
   2. Approved `GeneratedDocument` snapshots (`APPROVED` preferred; `GENERATED`/`UNDER_REVIEW` explicitly tagged as draft/unapproved)
   3. Human-approved `DocumentProcessing` fields (`reviewDecision === 'APPROVED'` and field `reviewStatus` in `['ACCEPTED', 'EDITED', 'MANUAL']`, carrying source page & evidence text)
   4. Explicitly configured/verified supporting documents
   5. Unreviewed AI extractions (never authoritative; surfaced only as comparison candidates / `REVIEW_REQUIRED` when explicitly requested)
3. **Traceable Immutable History**: Historical `ValidationRun` and `ValidationFinding` records are never silently overwritten. When source data, document versions, approved extractions, generated documents, or validation rules change, existing runs are marked `isStale: true` (and `SUPERSEDED` upon revalidation).
4. **No Fake Compliance Claims**: Reports explicitly state that ExportMate consistency checks do **not** guarantee customs clearance, legal compliance, or regulatory acceptance.
5. **Graceful Degradation**: Asynchronous validation runs via BullMQ when `REDIS_URL` is configured, and falls back to idempotent in-process async execution in local development. Optional AI discrepancy assistance gracefully degrades when `ai-service` is unavailable.

---

## 2. Database Design (`backend/src/models/`)

### 2.1 `ValidationRun` (`validation_runs`)
Tracks each cross-document validation execution for a company-scoped target record or document set:
- `companyId`, `validationNumber` (`VAL-YYYY-00001`), `validationProfile`, `ruleSetVersion`
- `sourceEntityType` (`ORDER | SHIPMENT | QUOTATION | DOCUMENT | GENERATED_DOCUMENT`) & `sourceEntityId`
- `sourceDocumentIds`, `sourceDocumentVersions`, `sourceSnapshots` (immutable summary of participating record IDs, versions, approval statuses, and timestamps at run time)
- `status`: `QUEUED | RUNNING | COMPLETED | COMPLETED_WITH_ISSUES | FAILED | CANCELLED | SUPERSEDED`
- `overallResult`: `PENDING | PASSED | PASSED_WITH_WARNINGS | REVIEW_REQUIRED | FAILED_BLOCKING | CANCELLED`
- Aggregates: `totalChecks`, `passedChecks`, `failedChecks`, `warningChecks`, `unresolvedChecks`, `blockingIssueCount`, `summary` (counts by severity & status)
- Stale tracking: `isStale`, `staleReason`, `staleMarkedAt`, `supersededByRunId`
- Execution metadata: `idempotencyKey`, `executionMode` (`bullmq | async-in-process | sync`), `reportDocumentId`, `aiAssistance`, `errorCode`, `errorMessage`, `startedAt`, `completedAt`, `requestedBy`, `cancelledBy`, `cancelledAt`
- **Indexes**:
  - `{ companyId: 1, validationNumber: 1 }` (`unique: true`, `deletedAt: null`)
  - `{ companyId: 1, idempotencyKey: 1 }` (`unique: true`, partial on `idempotencyKey: { $type: 'string' }`)
  - `{ companyId: 1, sourceEntityType: 1, sourceEntityId: 1, createdAt: -1 }`
  - `{ companyId: 1, status: 1, isStale: 1, createdAt: -1 }`

### 2.2 `ValidationFinding` (`validation_findings`)
Stores each rule evaluation outcome that detected a discrepancy, missing required value, conflict, or review requirement:
- `companyId`, `validationRunId`, `ruleId`, `ruleVersion`, `category`, `comparisonPair`
- `fieldPath`, `fieldLabel`
- `sourceA` / `sourceB`: `{ sourceType, label, entityType, entityId, documentId, documentVersionId, documentNumber, approvalStatus, page, evidenceText }`
- `valueA`, `valueB`, `normalizedValueA`, `normalizedValueB`
- `difference` (`{ numericDiff, percentageDiff, unit, detail }`), `toleranceApplied` (`{ type, value, currency, unit, passed }`)
- `severity`: `CRITICAL | HIGH | MEDIUM | LOW | INFO | REVIEW_REQUIRED`
- `blocking` (Boolean), `status`: `OPEN | UNDER_REVIEW | ACCEPTED_DIFFERENCE | CORRECTED | REJECTED | WAIVED | RESOLVED | REOPENED`
- `explanation`, `recommendedAction`, `evidence`, `aiSuggestion`
- `comments` (`[{ authorId, comment, createdAt }]`), `resolutionHistory` (`[{ action, fromStatus, toStatus, reason, changedBy, changedAt }]`)
- `resolvedBy`, `resolvedAt`, `resolutionReason`, `previousStatus`
- **Indexes**:
  - `{ companyId: 1, validationRunId: 1, severity: 1, status: 1 }`
  - `{ companyId: 1, ruleId: 1, status: 1 }`

### 2.3 `ValidationRule` (`validation_rules`)
Stores declarative comparison rules (global defaults seeded/resolved in memory + optional company-specific overrides stored safely in MongoDB):
- `companyId` (`null` for global baseline or `ObjectId` for company override)
- `ruleId`, `name`, `description`, `comparisonPair`, `comparisonType`, `sourceDocumentTypes`
- `fieldMappings`: `{ fieldA, fieldB, unitFieldA, unitFieldB, description }`
- `defaultSeverity`, `toleranceConfig` (`{ type: 'NONE' | 'ABSOLUTE' | 'PERCENTAGE', value, currency, unit, roundingDecimals }`), `blocking`, `isEnabled`, `ruleVersion`
- `createdBy`, `updatedBy`
- **Security**: Rules are strictly declarative metadata (enum `comparisonType` + field paths + tolerance config). Arbitrary executable JavaScript is never stored or evaluated.
- **Index**: `{ companyId: 1, ruleId: 1, ruleVersion: 1 }` (`unique: true`)

---

## 3. Comparison Matrix, Rule Types & Profiles

### 3.1 Comparison Pairs
- `PO_VS_PI`: Purchase Order vs Proforma Invoice
- `PO_VS_CI`: Purchase Order vs Commercial Invoice
- `PI_VS_CI`: Proforma Invoice vs Commercial Invoice
- `CI_VS_PL`: Commercial Invoice vs Packing List
- `CI_VS_COO`: Commercial Invoice vs Certificate of Origin Draft
- `ORDER_VS_SHIPMENT`: Order vs Shipment
- `PL_VS_SHIPMENT`: Packing List vs Shipment

### 3.2 Reusable Deterministic Rule Types
1. `EXACT_MATCH` — Exact string/scalar match without lossy normalization.
2. `NORMALIZED_TEXT_MATCH` — Whitespace/punctuation/case normalization while retaining raw values.
3. `NUMERIC_EQUALITY` — Exact `decimal.js` numeric equality (`tolerance = 0`).
4. `NUMERIC_TOLERANCE` — `decimal.js` equality within explicit `ABSOLUTE` or `PERCENTAGE` tolerance, plus controlled weight conversion (`KG`, `G`, `MT`, `LB`). Incompatible or missing units trigger a finding rather than guessing.
5. `DATE_COMPARISON` — Normalizes unambiguous ISO/month-named dates. Ambiguous `DD/MM/YYYY` vs `MM/DD/YYYY` formats (e.g., `03/04/2026`) produce `REVIEW_REQUIRED` rather than silently assuming day/month order.
6. `CURRENCY_MATCH` — Exact ISO-4217 currency comparison.
7. `CURRENCY_AWARE_AMOUNT_COMPARISON` — Compares monetary values with `decimal.js` only when currencies match (unless an explicit approved exchange rate is present); currency mismatch blocks direct numeric comparison.
8. `REQUIRED_FIELD` — Verifies mandatory presence on participating source records.
9. `CROSS_FIELD_CONSISTENCY` — Verifies internal math or structural consistency (e.g., sum of line totals + charges + taxes - discount vs grand total).
10. `REFERENCE_MATCH` — Verifies PO numbers, invoice references, and booking/shipment references.
11. `ENUM_COMPATIBILITY` — Checks Incoterms, payment terms, transport modes, or order/shipment status compatibility.
12. `HUMAN_REVIEW_REQUIRED` — Flags unverified HS codes, unapproved AI candidates, or uncertain product description pairings.

### 3.3 Validation Profiles
- `PURCHASE_ORDER_REVIEW`
- `PROFORMA_INVOICE_REVIEW`
- `COMMERCIAL_INVOICE_REVIEW`
- `PACKING_LIST_REVIEW`
- `CERTIFICATE_OF_ORIGIN_DRAFT_REVIEW`
- `PRE_SHIPMENT_REVIEW`
- `FINAL_EXPORT_DOCUMENT_REVIEW`

Each profile specifies: target comparison pairs, required sources, applicable rule IDs, blocking severities (e.g., `CRITICAL` always blocks, `HIGH` blocks in `FINAL_EXPORT_DOCUMENT_REVIEW` / `PRE_SHIPMENT_REVIEW`), and explicit default tolerances (`0` unless explicitly configured).

---

## 4. Discrepancy Resolution & Stale Detection

- **Discrepancy Lifecycle**:
  - `OPEN` / `REVIEW_REQUIRED` -> `UNDER_REVIEW` -> `ACCEPTED_DIFFERENCE` | `CORRECTED` | `REJECTED` | `WAIVED` -> `RESOLVED` (and `REOPENED` when re-evaluated or escalated).
  - Resolving a finding records `resolvedBy`, `resolvedAt`, `previousStatus`, `resolutionReason`, and pushes to `resolutionHistory`, without mutating source documents.
  - Critical findings cannot be waived/accepted without `VALIDATIONS_WAIVE` / `VALIDATIONS_ACCEPT_DIFFERENCE` and a non-empty justification.
- **Automatic Stale Detection**:
  - Updates to `Order`, `Shipment`, `Product`, `DocumentVersion`, `DocumentProcessing` review approvals, `GeneratedDocument`, or `ValidationRule` call `staleValidationService.markRunsStaleForEntity(...)` to set `isStale: true` and `staleReason` on prior active runs while preserving their findings and resolution audit trail.

---

## 5. Validation Reports (JSON, HTML, PDF)

- `GET /api/v1/validations/runs/:id/report?format=json|html|pdf`
  - **`json`** (default): Structured summary, source documents/versions, blocking status, unresolved vs resolved/accepted findings grouped by severity, and disclaimers.
  - **`html`**: Clean printable A4 HTML discrepancy report.
  - **`pdf`**: Renders via Phase 5 `PlaywrightPdfRenderer`, stores the PDF in Phase 3 private storage (`VALIDATION_REPORT` / `OTHER` metadata), records `VALIDATION_REPORT_DOWNLOADED`, and returns a short-lived signed/presigned download URL (or streams if requested with `download=stream`).

---

## 6. RBAC & Security Boundaries

### New Permissions (`src/constants/roles.js`)
- `VALIDATIONS_VIEW`
- `VALIDATIONS_CREATE`
- `VALIDATIONS_CANCEL`
- `VALIDATIONS_RESOLVE` (`mark-corrected`, `reject`, `reopen`, `comments`)
- `VALIDATIONS_ACCEPT_DIFFERENCE`
- `VALIDATIONS_WAIVE` (required for waiving `CRITICAL` / blocking findings)
- `VALIDATION_RULES_VIEW`
- `VALIDATION_RULES_MANAGE`
- `VALIDATION_REPORTS_DOWNLOAD`

Role mapping:
- `EXPORTER_OPERATOR`: view, create, cancel, resolve (correct/reject/reopen/comment), download reports, view rules (cannot waive critical findings or mutate rules).
- `DOCUMENTATION_EXECUTIVE`: view, create, cancel, resolve, accept difference (non-critical unless authorized), download reports, view rules.
- `REVIEWER_APPROVER`: view, resolve, accept difference, waive findings (including `CRITICAL`), download reports, view rules.
- `COMPANY_OWNER` / `COMPANY_ADMIN` / `PLATFORM_SUPER_ADMIN`: all Phase 6 permissions including `VALIDATION_RULES_MANAGE`.

### Tenant Isolation
- Every query filters strictly by `req.companyContext.companyId`.
- All linked source entity IDs, generated documents, Phase 3 documents, and AI processing IDs are verified inside the same company before validation starts.
