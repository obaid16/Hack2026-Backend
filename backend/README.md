# ExportMate AI – Backend (Phases 1–8)

Multi-tenant SaaS backend for **ExportMate AI – An Intelligent Export Operations Copilot**, built with Node.js (ES Modules), Express.js, and MongoDB (Mongoose), paired with a Python FastAPI AI & OCR microservice (`../ai-service`).

---

## Implemented Scope

- **Phase 1 – Foundation**: Auth, JWT + stateful refresh session rotation, Companies, Memberships, 6-role RBAC, AuditLog, OpenAPI/Swagger.
- **Phase 2 – Business Modules**: Buyers, Suppliers, Products, Enquiries, Quotations (`decimal.js` deterministic math), Orders (with PO comparison), and Shipments + Milestones.
- **Phase 3 – Document Management**: Secure upload-intent workflow, Local HMAC-signed & S3/R2 presigned private storage, magic-byte validation, SHA-256 checksums, immutable versioning, entity linking, and optional BullMQ queues.
- **Phase 4 – AI & OCR Processing (`/api/v1/document-processing`)**: Asynchronous OCR + OpenAI extraction pipeline with human review and immutable raw AI output.
- **Phase 5 – Intelligent Export Document Generation (`/api/v1/document-generation`)**: Deterministic A4 PDF engine via `playwright-core` for Proforma Invoice, Commercial Invoice, Packing List, and Certificate of Origin Draft.
- **Phase 6 – Cross-Document Validation (`/api/v1/validations`)**: Deterministic multi-document comparison matrix, tolerance engine, discrepancy workflow, stale detection, and JSON/HTML/PDF reports.
- **Phase 7 – Export Intelligence & Compliance Assistance (`/api/v1/intelligence`)**:
  - **HS Code Recommendation Assistant**: Reference-grounded WCO/national HS suggestions with uncertainty reporting and explicit human review approval (`INTELLIGENCE_HS_REVIEW`) before modifying `Product.selectedHsCode`.
  - **Export Compliance & Destination Country Intelligence**: Requirement applicability assessment (`APPLICABLE | POTENTIALLY_APPLICABLE | REQUIRES_REVIEW | OUTDATED_INFORMATION | SOURCE_UNAVAILABLE`), freshness/expiry tracking, official portal links, and multi-country comparison.
  - **Deterministic Export Costing & Landed Cost Calculator**: `decimal.js` export & destination costing, `Incoterms 2020` exporter/importer cost split, FX conversion (`INDICATIVE` vs `TRANSACTION_MANUAL`), and versioned estimate history.
  - **International Market Intelligence**: SSRF-protected Comtrade/World Bank trade statistics adapter with period-mismatch warnings and zero fabricated statistics.
  - **Export Risk Assessment**: Deterministic cross-module risk evaluation across documents, validation findings, HS verification, compliance/FX freshness, and resolution history.
  - **AI Export Intelligence Assistant**: Strictly tenant-isolated Q&A via Python FastAPI distinguishing verified records, official sources, estimates, AI suggestions, and missing data.
- **Phase 8 – Workflow Automation, Email, Logistics & External Integrations**:
  - **Email Integration (`/api/v1/integrations/email`)**: OAuth 2.0 flow for Gmail & Microsoft Outlook (encrypted AES-256-GCM tokens), message deduplication, file-security checks, AI enquiry classification (`/internal/classify-email`), and human-reviewed `Enquiry` draft creation.
  - **Buyer & Supplier Communication (`/api/v1/communications`)**: Versioned templates with strict placeholder validation, approval gates for quotations/commercial invoices, and `ResendEmailProvider` outbound delivery.
  - **Shipment Tracking & Logistics (`/api/v1/integrations/logistics`)**: Adapter interfaces for project44, FourKites, MarineTraffic, and generic carrier REST APIs; UTC normalization, event deduplication, automatic `CARRIER` milestones, and delay notifications.
  - **Notifications & Reminders (`/api/v1/notifications`, `/api/v1/reminders`)**: Quiet-hours UTC deferral, deduplication cooldown, read/unread management, and reminder lifecycle.
  - **Workflow Automation Engine (`/api/v1/automation/workflows`)**: Declarative condition evaluator (no `eval`), loop depth prevention, hourly rate limits, per-event idempotency, step logging, and pre-authorization gates.
  - **Webhooks & Integration Management (`/api/v1/integrations/webhooks`, `/api/v1/integrations`)**: HTTPS + SSRF-blocked webhooks, HMAC-SHA256 replay-safe signatures, secret rotation, 5-failure auto-disable, and unified credential management.

See also: [EXTERNAL_DATA_PROVIDERS.md](docs/EXTERNAL_DATA_PROVIDERS.md), [EXTERNAL_INTEGRATIONS_GUIDE.md](docs/EXTERNAL_INTEGRATIONS_GUIDE.md), and [WORKFLOW_AUTOMATION_GUIDE.md](docs/WORKFLOW_AUTOMATION_GUIDE.md).

---

## Running Locally (Both Services)

1. **Node.js Backend (`backend/`)**:
   ```bash
   cd backend
   npm install
   cp .env.example .env
   # Configure MONGODB_URI, JWT_SECRET, JWT_REFRESH_SECRET, AI_SERVICE_URL, AI_INTERNAL_SERVICE_TOKEN
   npm run dev
   ```
2. **Python AI Microservice (`ai-service/`)**:
   ```bash
   cd ai-service
   .\.venv\Scripts\activate
   uvicorn app.main:app --host 127.0.0.1 --port 8001 --reload
   ```
3. **Endpoints**:
   - Node.js Health: `GET http://localhost:5000/api/v1/health`
   - Node.js Swagger UI: `GET http://localhost:5000/api/v1/docs`
   - Python AI Health: `GET http://127.0.0.1:8001/internal/health`

---

## Running Tests

- Node.js regression suite (Phases 1–8):
  ```bash
  cd backend
  npm test
  ```
- Python AI & OCR test suite:
  ```bash
  cd ai-service
  .\.venv\Scripts\python.exe -m pytest -v
  ```
