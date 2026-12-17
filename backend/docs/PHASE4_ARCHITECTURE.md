# ExportMate AI – Phase 4 Architecture & Implementation Plan

## 1. Two-Service Architecture

Phase 4 introduces the **Python FastAPI AI & OCR Microservice** (`ai-service/`) alongside the existing **Node.js + Express Backend** (`backend/`).

- **Node.js Backend (`backend/`)**: Remains the sole public API, authentication, RBAC, tenant-isolation, document-access, job-orchestration, extraction-storage, human-review, usage-tracking, and audit-logging authority.
- **Python AI Microservice (`ai-service/`)**: Private internal service exposing `/internal/*` endpoints protected by shared service authentication (`X-Internal-Service-Token`). Never exposes public user auth or accesses MongoDB directly.

```text
Client ─► Node.js API (/api/v1/document-processing/*)
            ├─ Verifies JWT, x-company-id membership, RBAC & Document status
            ├─ Creates DocumentProcessing (QUEUED) & enqueues BullMQ / async task
            └─ Calls Python FastAPI (/internal/process-document) with short-lived downloadUrl
                 ├─ Validates service token & downloadUrl origin allowlist (SSRF guard)
                 ├─ Downloads file bytes & validates format/size/page limit
                 ├─ Runs OCRProvider (Azure Document Intelligence / Google Document AI / Local)
                 ├─ Runs OpenAI structured extraction with prompt-injection delimiting
                 ├─ Runs deterministic missing/ambiguity/evidence validation
                 └─ Returns structured fields, evidence, warnings & actual usage metrics
            └─ Node.js stores rawAiOutput + reviewable extractedFields + AiUsageLog + AuditLog
```

---

## 2. OCR Provider Architecture (`ai-service/app/providers/ocr/`)

Abstract `OCRProvider` interface with methods:
- `extract_text(file_bytes, mime_type, file_extension)`
- `extract_pages(file_bytes, mime_type, file_extension)`
- `extract_tables(file_bytes, mime_type, file_extension)`
- `extract_metadata(file_bytes, mime_type, file_extension)`

Supported providers:
1. **Azure AI Document Intelligence (`azure_document_intelligence.py`)**: Primary cloud OCR provider using the Document Intelligence `prebuilt-layout` REST API with polling, timeouts, retries, page-level text, and table extraction.
2. **Google Document AI (`google_documentai.py`)**: Optional cloud OCR provider supporting Google Cloud Document AI REST endpoints.
3. **Local Development Provider (`local_ocr.py`)**: Extracts embedded digital text from PDFs via `pypdf` for controlled development testing; explicitly refuses/reports when an image or scanned PDF requires a real cloud OCR provider instead of pretending to perform OCR.

---

## 3. AI Extraction Engine & Schemas (`ai-service/app/schemas/` & `app/providers/llm/`)

- **OpenAI Structured Extraction (`openai_extractor.py`)**: Uses the official `openai` SDK with strict JSON Schema structured outputs (`AsyncOpenAI`), treating all OCR text inside `<UNTRUSTED_DOCUMENT_TEXT>` tags as data (never instructions). When `OPENAI_API_KEY` is absent, reports `pending_configuration` and returns `503 AI_PROVIDER_NOT_CONFIGURED` instead of inventing facts.
- **Supported Document Types**:
  - `PURCHASE_ORDER`
  - `COMMERCIAL_INVOICE`
  - `PACKING_LIST`
  - `PROFORMA_INVOICE`
  - `CERTIFICATE_OF_ORIGIN`
- **Field Provenance Structure**: Every extracted field preserves `fieldKey`, `fieldLabel`, `section`, `lineItemIndex`, `value` (`null` if absent), `confidence` (`0.0–1.0`), `source` (`documentId`, `documentVersionId`, `page`, `evidenceText`), and `reviewStatus` (`PENDING`).
- **Deterministic Post-AI Validation (`validation_service.py`)**:
  - Verifies extracted `evidenceText` appears on the cited OCR page.
  - Detects missing required fields per document type, ambiguous dates/Incoterms, low-confidence fields (`< 0.75`), and arithmetic mismatches (`quantity * unitPrice` vs `lineTotal` or `totalAmount` using `Decimal`).

---

## 4. Processing Lifecycle & Models (`backend/`)

### `DocumentProcessing` (`document_processings` collection)
- Fields: `companyId`, `documentId`, `documentVersionId`, `processingNumber` (`PRC-YYYY-00001`), `idempotencyKey`, `documentCategory`, `detectedDocumentType`, `status` (`QUEUED | DOWNLOADING | PREPROCESSING | OCR_PROCESSING | AI_EXTRACTION | VALIDATING | REVIEW_REQUIRED | COMPLETED | FAILED | CANCELLED`), `ocrProvider`, `aiProvider`, `ocrOutputReference`, `rawAiOutput` (immutable original AI snapshot), `extractedFields[]` (with human corrections separated from `originalValue`), `confidenceSummary`, `missingFields[]`, `ambiguousFields[]`, `lowConfidenceFields[]`, `warnings[]`, `validationErrors[]`, `errorCode`, `errorMessage`, `retryCount`, `parentProcessingId`, `startedAt`, `completedAt`, `requestedBy`, `reviewedBy`, `reviewedAt`, `reviewDecision`, `reviewComment`.
- Retries create a new `DocumentProcessing` linked via `parentProcessingId` so prior processing attempts and results are never overwritten.

### `AiUsageLog` (`ai_usage_logs` collection)
- Fields: `companyId`, `processingId`, `documentId`, `provider`, `model`, `inputTokens`, `outputTokens`, `pagesProcessed`, `processingDurationMs`, `estimatedCost` (`null` if provider cost is unknown), `currency`, `costKnown`, `recordedAt`.

---

## 5. Human Review Workflow & Business Isolation

- AI extraction results NEVER automatically mutate `Buyer`, `Product`, `Order`, or `Shipment` records.
- Authorized reviewers can accept, edit, reject, or manually supply individual fields (`PATCH/POST .../fields/:fieldId*`) and approve or reject the overall extraction (`POST .../approve`, `POST .../reject`).
- Original AI output remains preserved in `rawAiOutput` and `extractedFields[].originalValue`.

---

## 6. Node.js & Python API Contracts

### Node.js (`/api/v1/document-processing`)
- `POST /documents/:documentId/process` (`202 Accepted`, async queue or non-blocking background runner)
- `GET /documents/:documentId/processings`
- `GET /processings/:processingId`
- `GET /processings/:processingId/result`
- `POST /processings/:processingId/retry`
- `POST /processings/:processingId/cancel`
- `GET /processings/:processingId/review`
- `PATCH /processings/:processingId/fields/:fieldId`
- `POST /processings/:processingId/fields/:fieldId/approve`
- `POST /processings/:processingId/fields/:fieldId/reject`
- `POST /processings/:processingId/approve`
- `POST /processings/:processingId/reject`

### Python FastAPI (`/internal`)
- `GET /internal/health`
- `GET /internal/providers`
- `POST /internal/process-document` (requires `X-Internal-Service-Token`, enforces `ALLOWED_DOCUMENT_DOWNLOAD_ORIGINS` and rejects arbitrary URLs / filesystem paths)

---

## 7. Security, Data Policy & Testing Plan

- **External Provider Policy**: Only authorized document bytes/text needed for OCR and structured extraction are sent to configured OCR/OpenAI providers; internal secrets, user credentials, and other companies' records are never transmitted or logged.
- **Resilience**: If the Python AI service or Redis is unavailable, the Node.js backend remains fully operational across Phases 1–3 and marks queued jobs `FAILED` with clear `AI_SERVICE_UNAVAILABLE` error codes.
- **Test Suites**:
  - `ai-service/tests/`: OCR providers, structured extraction, missing/ambiguous field detection, invalid LLM output, hallucination/evidence checks, internal auth, SSRF/URL/path rejection, prompt injection defense.
  - `backend/tests/integration/`: processing workflow, retries, idempotency, cross-company/unauthorized access, human review & business record isolation, usage tracking, AI service & Redis unavailability.
