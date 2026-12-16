# ExportMate AI — Phase 10 Live AI Integration & Cloud Staging Readiness Report

> **Assessment Date**: 2026-12-16  
> **Scope**: Node.js + Express Backend (`backend/`), Python FastAPI AI Microservice (`ai-service/`), Next.js App Router Frontend (`frontend/`), Render Blueprint (`render.yaml`), and Vercel Config (`frontend/vercel.json`).  
> **Policy**: Zero fabricated provider behavior; local fallbacks and unconfigured cloud credentials are stated explicitly below.

---

## 1. Phase 10 Engineering Hardening Applied

1. **Render `hostport` URL Normalization (`backend/src/config/environment.js`)**
   - `render.yaml` injects `AI_SERVICE_URL` from the private service `exportmate-staging-ai` using `property: hostport` (e.g., `exportmate-staging-ai:8001`, which omits `http://`).
   - Added normalization in `loadEnvironment()` so bare `host:port` values automatically receive an `http://` prefix while preserving full `http://` / `https://` URLs. Verified in `backend/tests/unit/environment.test.js`.
2. **OpenAI Client Retry, Timeout, Usage Metrics & Conversation History (`ai-service/app/services/export_intelligence_service.py`)**
   - Unified all Phase 7/8 OpenAI calls (`recommend_hs_codes_ai`, `summarize_market_intelligence`, `answer_assistant_query`, `classify_email_content`) behind shared helpers:
     - `_build_openai_client()`: enforces `LLM_TIMEOUT_SECONDS` and `max_retries=2`.
     - `_extract_openai_usage()`: captures normalized `inputTokens`, `outputTokens`, `totalTokens`, and `model` (`costKnown: false`).
     - `_classify_openai_error()`: classifies `APITimeoutError`, `AuthenticationError`, and generic `OpenAIError` into explicit `fallbackReason` metadata without claiming an LLM answer was produced.
   - Added bounded `conversationHistory` support (last 6 turns, sanitized and budgeted within `MAX_ASSISTANT_CONTEXT_CHARS`) across `assistant.service.js` and `AssistantConversation.js`.
3. **Conversation Breakdown & Usage Persistence (`backend/src/models/AssistantConversation.js`, `backend/src/services/intelligence/assistant.service.js`)**
   - Added `recommendedActions` to `structuredBreakdown` and `usageMetrics` to `assistantMessageSchema`, audited token usage, and returned `usageMetrics` cleanly without exposing credentials.
4. **Honest Frontend Provider Status Banners (`frontend/src/app/ai-assistant/page.js`, `frontend/src/components/ai/ContextualAiPanel.jsx`)**
   - Accurately distinguishes:
     - `openai` (`OpenAI LLM` + token count badge)
     - `grounded_context_synthesis` (`OPENAI_API_KEY` missing — database-grounded synthesis)
     - `grounded_context_synthesis_fallback` (OpenAI request error/timeout fallback)
     - `UNAVAILABLE` / `AI_SERVICE_UNAVAILABLE` (Python AI microservice unreachable fallback)

---

## 2. Safe Cloud Staging Configuration Checklist

Configure these server-only variables in **Render** (`backend` Web Service, `backend` Worker, and Private `ai-service`) and **Vercel** (`frontend`). Never expose secret tokens under `NEXT_PUBLIC_*`.

| Service | Platform | Required Server Environment Variables | Notes |
|---|---|---|---|
| **Frontend** | Vercel (`frontend/vercel.json`) | `BACKEND_INTERNAL_URL=https://<render-api-host>/api/v1`, `NEXT_PUBLIC_API_BASE_URL=/api/proxy`, `NEXT_PUBLIC_APP_NAME=ExportMate AI`, `NEXT_PUBLIC_APP_ENV=staging`, `COOKIE_SECURE=true` | Same-origin BFF keeps `em_access`, `em_refresh`, `em_company_id` in `HttpOnly` cookies with `verifyCsrfOrigin()` protection. |
| **Backend API & Worker** | Render (`render.yaml`) | `NODE_ENV=production`, `MONGODB_URI` (Atlas replica set), `REDIS_URL`, `JWT_SECRET` (≥32 chars), `JWT_REFRESH_SECRET` (≥32 chars, distinct), `INTEGRATION_ENCRYPTION_KEY` (≥32 chars), `WEBHOOK_SIGNING_SECRET`, `AI_INTERNAL_SERVICE_TOKEN` (≥32 chars), `APP_BASE_URL`, `CORS_ORIGIN=https://<vercel-domain>`, `STORAGE_PROVIDER=s3`, `AWS_REGION`, `AWS_S3_BUCKET`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_S3_ENDPOINT` (R2), `QUARANTINE_UNSCANNED_FILES=true`, `RESEND_API_KEY`, `EMAIL_FROM`, `MALWARE_SCANNER_PROVIDER`, `CLAMD_HOST` or `MALWARE_SCANNER_API_KEY`, `SENTRY_DSN` | Set `AI_SERVICE_URL` via Render `fromService: hostport` (normalized to `http://host:port`). Rejects `CORS_ORIGIN=*` and short secrets when `NODE_ENV=production`. |
| **AI Microservice** | Render Private Service (`render.yaml`) | `APP_ENV=production`, `INTERNAL_SERVICE_TOKEN` (exact match to `AI_INTERNAL_SERVICE_TOKEN`), `ALLOWED_DOCUMENT_DOWNLOAD_ORIGINS=https://<render-api-host>,https://<s3-or-r2-host>`, `OPENAI_API_KEY`, `OPENAI_MODEL=gpt-4o-mini`, `LLM_TIMEOUT_SECONDS=60`, `MAX_ASSISTANT_CONTEXT_CHARS=24000`, `OCR_PROVIDER=azure` (or `google`) | Private networking (`type: pserv`) keeps `/internal/*` inaccessible from public internet. Never expose `OPENAI_API_KEY` outside `ai-service`. |
| **Cloud OCR Provider** | `ai-service` | **Azure Document Intelligence**: `OCR_PROVIDER=azure`, `AZURE_DOCUMENT_INTELLIGENCE_ENDPOINT`, `AZURE_DOCUMENT_INTELLIGENCE_KEY` **OR** **Google Document AI**: `OCR_PROVIDER=google`, `GOOGLE_DOCUMENT_AI_PROJECT_ID`, `GOOGLE_DOCUMENT_AI_LOCATION`, `GOOGLE_DOCUMENT_AI_PROCESSOR_ID`, `GOOGLE_DOCUMENT_AI_ACCESS_TOKEN` | Note: `GoogleDocumentAIProvider` uses REST bearer auth via `GOOGLE_DOCUMENT_AI_ACCESS_TOKEN` (not automated JSON key exchange). |

---

## 3. Feature & Verification Classification (Exact Reality Matrix)

### 1. Working and Tested
- Authentication, JWT rotation, account lockout, session management, BFF HttpOnly cookies, and CSRF origin guard.
- Multi-company tenant isolation and RBAC enforcement across Business, Document, AI Assistant, Validation, and Automation endpoints (verified cross-company `403` isolation).
- Complete trade lifecycle: Buyers, Suppliers, Products (candidate vs verified HS separation), Enquiries, Quotations (`Decimal.js` totals & approval), Orders, Shipments & Milestones.
- Private document upload-intent/multipart/complete-upload, SHA-256 checksums, immutable `DocumentVersion` history, Playwright HTML-to-PDF drafts (Proforma Invoice, Commercial Invoice, Packing List, watermarked COO Draft).
- Cross-document deterministic validation engine, findings resolution, stale-run detection, and JSON/HTML/PDF reports.
- Public Landing Page (`/`), Redesigned Dashboard (`/dashboard`), AI Export Copilot (`/ai-assistant`), Contextual AI Modals across all 6 modules (`/quotations`, `/orders`, `/shipments`, `/documents`, `/validations`, `/intelligence`), and `AI_SERVICE_URL` hostport normalization.
- Node.js ↔ FastAPI authenticated internal API link (`/internal/health`, `/internal/assistant-query`, `/internal/process-document`, etc.) verified live locally (`internalAuthConfigured: true`).

### 2. Working with Deterministic / Local Fallback
- **AI Export Copilot, HS Recommendation Ranking, Market Summary, and Email Classification**: Running live on grounded company records, seeded reference tables, deterministic `Decimal.js` math, and prompt-injection sanitization (`aiProviderUsed: "grounded_context_synthesis"`, `"reference_matching"`, `"deterministic_summary"`, `"heuristic"`). OpenAI SDK integration paths, timeout/auth fallback, and token tracking were verified via mocked `AsyncOpenAI` tests in `ai-service/tests/test_export_intelligence.py`.
- **AI Microservice Offline Fallback**: Verified against live Node.js backend with FastAPI stopped — cleanly returns HTTP `200`, `aiProviderUsed: "AI_SERVICE_UNAVAILABLE"`, verified record count summary, and citations.
- **Document Text Ingestion (`OCR_PROVIDER=local`)**: Extracts selectable text from digital PDFs/CSVs for local development; does **not** perform OCR on scanned images/PDFs.
- **Local Object Storage (`STORAGE_PROVIDER=local`) & Inline Job Execution**: Files persist to private local disk and jobs execute synchronously when S3/R2 and Redis are unset.

### 3. Implemented but Awaiting Credentials / Cloud Resources (Not Live-Verified Against External Cloud APIs)
- **Live OpenAI LLM (`OPENAI_API_KEY`)**: Code complete with `max_retries=2`, timeout handling, and token usage tracking; awaits real `OPENAI_API_KEY`.
- **Scanned PDF & Image OCR (`OCR_PROVIDER=azure` / `google`)**: `AzureDocumentIntelligenceProvider` and `GoogleDocumentAIProvider` providers + normalized error/page/table outputs + mock HTTP tests exist in `ai-service/tests/test_ocr_providers.py`, awaiting real cloud credentials and real scanned-document testing.
- **MongoDB Atlas Replica Set (`transactionsSupported: false` locally)**: Local MongoDB runs standalone; Atlas replica set needed for ACID transactions (`verifyStagingReadiness.js` verified topology flag accurately).
- **Private AWS S3 / Cloudflare R2 (`STORAGE_PROVIDER=s3`)**: Presigned S3/R2 provider implemented (`@aws-sdk/client-s3`), awaiting cloud bucket credentials.
- **Managed Redis + BullMQ Worker (`REDIS_URL` / `src/worker.js`)**: Persistent queue worker and retries implemented, awaiting Redis connection string.
- **Resend Outbound Email (`RESEND_API_KEY`, `EMAIL_FROM`)**, **Gmail/Outlook OAuth Sync**, **External Carrier Tracking APIs**, and **ClamAV / VirusTotal Malware Scanner (`MALWARE_SCANNER_PROVIDER`)**.

### 4. Not Implemented
- Automated GCP service-account JSON JWT exchange inside `GoogleDocumentAIProvider` (currently requires a pre-issued bearer token in `GOOGLE_DOCUMENT_AI_ACCESS_TOKEN`).
- Automatic paid live tariff/FX subscriptions beyond existing seeded reference tables and optional SSRF-allowlisted HTTP adapters.

### 5. Failed Verification / Current Blockers
- **Zero code test or build failures** (`backend`: 26 files / 66 tests passed; `ai-service`: 15 tests passed; `frontend`: lint `0` warnings, 8 files / 19 tests passed, Next.js build `32/32` routes compiled; Playwright browser check: `34/34` viewports `0` overflow, `0` console/page/5xx errors).
- **Staging Readiness Blockers (`node scripts/verifyStagingReadiness.js` exit code `1` locally)**: Live cloud staging cannot pass until the 5 unconfigured external dependencies are supplied: (1) MongoDB replica set / Atlas, (2) `REDIS_URL`, (3) `OPENAI_API_KEY`, (4) `MALWARE_SCANNER_PROVIDER`, and (5) `RESEND_API_KEY` + `EMAIL_FROM` (plus S3/R2 and Azure/Google OCR credentials for production parity).
