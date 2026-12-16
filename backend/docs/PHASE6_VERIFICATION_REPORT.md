# ExportMate AI – Phase 6 Verification Report

## 1. Executive Summary

Phase 6 (**Cross-Document Validation, Consistency Engine & Discrepancy Management**) has been implemented across the Node.js backend (plus an optional non-authoritative discrepancy commentary helper in `ai-service`), verified through the complete Node.js and Python test suites, and verified live against running Node.js and FastAPI servers.

All Phase 1–5 modules remain intact, and Phase 7 has not been started.

---

## 2. Files Created & Modified

### Documentation & Configuration
- `backend/docs/PHASE6_ARCHITECTURE.md`
- `backend/docs/PHASE6_VERIFICATION_REPORT.md`
- `backend/README.md` — Added Phase 6 overview, endpoint summary, and configuration notes.
- `backend/.env.example` — Added `VALIDATION_MAX_ATTEMPTS` and `VALIDATION_AI_ASSIST_ENABLED`.
- `backend/src/config/environment.js` — Added Zod validation for `VALIDATION_MAX_ATTEMPTS` and `VALIDATION_AI_ASSIST_ENABLED`.
- `backend/src/config/swagger.js` — Bumped OpenAPI version to `1.5.0` and documented `/validations/*` routes.

### Constants, RBAC, Models & Repositories
- `backend/src/constants/validations.js` — `VALIDATION_PROFILES`, `VALIDATION_COMPARISON_PAIRS`, `VALIDATION_RULE_TYPES`, `VALIDATION_SEVERITIES`, `VALIDATION_RUN_STATUS`, `VALIDATION_OVERALL_RESULT`, `FINDING_STATUS`, `TOLERANCE_TYPES`, `SYSTEM_RULESET_VERSION`.
- `backend/src/constants/roles.js` — Added 9 `VALIDATIONS_*` / `VALIDATION_RULES_*` / `VALIDATION_REPORTS_DOWNLOAD` permissions mapped across the 6 company roles.
- `backend/src/constants/auditActions.js` — Added 15 Phase 6 audit action constants.
- `backend/src/models/ValidationRun.js` (`validation_runs`)
- `backend/src/models/ValidationFinding.js` (`validation_findings`)
- `backend/src/models/ValidationRule.js` (`validation_rules`)
- `backend/src/repositories/validationRun.repository.js`
- `backend/src/repositories/validationFinding.repository.js`
- `backend/src/repositories/validationRule.repository.js`

### Validation Engine, Stale Hooks, Queues & APIs
- `backend/src/services/validation/normalizers.js` — Whitespace/case normalization, strict unambiguous date parsing (`03/04/2026` -> `AMBIGUOUS`), ISO currency precision, and controlled weight conversion (`convertWeightToKg`).
- `backend/src/services/validation/ruleCatalog.js` — Built-in declarative rules across all 7 comparison pairs and 7 validation profiles.
- `backend/src/services/validation/sourceDatasetBuilder.js` — Company-scoped resolution preserving `sourceDocumentId`, `documentVersionId`, approval statuses, and `APPROVED`-only AI extraction fields.
- `backend/src/services/validation/ruleEvaluator.js` — Deterministic `decimal.js` evaluation, line-item matching, tolerance checking, and internal arithmetic checks.
- `backend/src/services/validation/reportRenderer.js` — JSON & A4 HTML report renderer paired with Phase 5 `PlaywrightPdfRenderer` + Phase 3 private PDF storage.
- `backend/src/services/validation/staleValidation.service.js` — Marks active prior validation runs stale on updates to `Order`, `Shipment`, `Product`, `Document`, `DocumentProcessing` approval, `GeneratedDocument`, or `ValidationRule`.
- `backend/src/jobs/validation.jobs.js` — BullMQ queue when `REDIS_URL` is configured, falling back to idempotent async in-process execution cleanly.
- `backend/src/services/validation/validation.service.js`
- `backend/src/validators/validation.validator.js`
- `backend/src/controllers/validation.controller.js`
- `backend/src/routes/validation.routes.js`
- `backend/src/routes/index.js` — Mounted `/api/v1/validations`.
- Surgical stale-marking hooks added in `order.service.js`, `shipment.service.js`, `product.service.js`, `extractionReview.service.js`, `document.service.js`, and `documentGeneration.service.js`.
- Optional non-authoritative helper `assistValidation` added in `backend/src/integrations/ai/aiService.client.js` and `POST /internal/assist-validation` in `ai-service/app/api/routes/internal.py`.

### Tests
- `backend/tests/unit/validation-normalizers.test.js`
- `backend/tests/integration/validations.test.js`

---

## 3. MongoDB Indexes Verified

Verified via live Mongoose collection inspection (`exportmate_p6_smoke`):
- `validation_runs`: `13` total indexes (including unique `{ companyId: 1, validationNumber: 1 }` and unique partial `{ companyId: 1, idempotencyKey: 1 }`)
- `validation_findings`: `11` total indexes (including `{ companyId: 1, validationRunId: 1, severity: 1, status: 1 }` and `{ companyId: 1, validationRunId: 1, blocking: 1 }`)
- `validation_rules`: `5` total indexes (including unique `{ companyId: 1, ruleId: 1, ruleVersion: 1 }`)

---

## 4. Automated Test Results

### Node.js Backend (`cd backend && npm test`)
Executed cleanly after all final edits:
- **Test Files**: `20 passed (20)`
- **Tests**: `48 passed (48)` (`0` failed, `0` skipped)
  - All Phase 1–5 tests preserved unchanged (`18` files, `43` tests) plus `tests/unit/validation-normalizers.test.js` (`2` tests) and `tests/integration/validations.test.js` (`3` tests covering profiles, rules, PO vs Invoice, CI vs Packing List, CI vs COO Draft, quantity/weight mismatches, currency mismatches, `decimal.js` arithmetic, tolerances, RBAC critical waive restrictions, immutable source documents, JSON/HTML/real Playwright PDF reports, stale-run detection, revalidation, cancellation, idempotency, unreviewed AI blocking, AI-service unavailability resilience, and multi-tenant isolation).

### Python AI Service (`cd ai-service && .\.venv\Scripts\python.exe -m pytest -v`)
Executed cleanly:
- **Tests**: `8 passed (8)` (`0` failed, `0` skipped) in `1.87s`.

---

## 5. Live Server & End-to-End Verification

Both services were started simultaneously on isolated local ports (`Node.js` on `127.0.0.1:5016` connected to `exportmate_p6_smoke`; `uvicorn app.main:app` on `127.0.0.1:8016`):
- **Health Checks**: `GET /api/v1/health` -> `success: true`; `GET /internal/health` -> `success: true`.
- **Swagger**: `GET /api/v1/docs.json` returned version `1.5.0` with `/validations/runs` registered.
- **Validation Execution & Discrepancy Resolution**:
  - Generated `PROFORMA_INVOICE`, `COMMERCIAL_INVOICE` (qty `500`), `PACKING_LIST` (mismatched qty `480`), and `CERTIFICATE_OF_ORIGIN_DRAFT` linked to confirmed `Order` + `Shipment`.
  - `POST /api/v1/validations/runs` (`FINAL_EXPORT_DOCUMENT_REVIEW`, `VAL-2026-00001`) completed with `status: COMPLETED_WITH_ISSUES`, `overallResult: FAILED_BLOCKING`, `aiAssistance.status: PROVIDED`.
  - Detected exact quantity mismatch (`CI_PL_LINE_ITEMS_QTY_QTY`: `valueA: 500`, `valueB: 480`).
  - `POST /findings/:findingId/waive` transitioned finding to `WAIVED` while confirming source Packing List remained unchanged (`quantity: 480`).
- **Validation Reports (`JSON`, `HTML`, `PDF`)**:
  - `format=json`: `activeBlockingCount: 1` (reopened/remaining critical finding) + explicit compliance disclaimer.
  - `format=html`: HTTP `200` printable HTML report.
  - `format=pdf`: `66,508` bytes downloaded via Phase 3 signed URL; `pypdf` confirmed `1` A4 page (`595.92x842.88pts`), `1,764` extracted chars, containing `"CROSS-DOCUMENT VALIDATION REPORT"` and `"does not guarantee customs clearance"`.
- **Stale Detection, Tenant Isolation & AI Unavailability**:
  - `PATCH /api/v1/shipments/:id` automatically set `isStale: true` on `VAL-2026-00001`.
  - Cross-tenant `GET /api/v1/validations/runs/:id` returned HTTP `404`.
  - After stopping `ai-service`, deterministic validation (`PACKING_LIST_REVIEW`) still completed cleanly (`status: COMPLETED_WITH_ISSUES`, `aiAssistance.status: UNAVAILABLE`).
  - `12` Phase 6 `VALIDATION_*` audit log entries confirmed in MongoDB.

---

## 6. Known Limitations & Pending Configuration

1. **Redis Queueing in Local Development**: Tested in async in-process execution mode (`REDIS_URL` empty). In production, configure `REDIS_URL` for durable distributed BullMQ worker execution.
2. **Optional AI Commentary with OpenAI**: `/internal/assist-validation` currently provides structured baseline commentary without requiring a live `OPENAI_API_KEY`; live OpenAI key configuration remains optional and non-authoritative.
3. **Standalone MongoDB**: Runs without multi-document replica-set transactions locally and uses ACID sessions automatically on MongoDB Atlas replica sets.
4. **Pending Phase 7**: Full production security hardening/load/API readiness checks and final deployment packaging belong to **Phase 7**, which has not been started.
