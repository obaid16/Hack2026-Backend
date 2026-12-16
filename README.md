# ExportMate AI — An Intelligent Export Operations Copilot

ExportMate AI automates and governs end-to-end international trade and export operations — from buyer enquiries and `decimal.js` quotations to PO comparison, private document storage, AI/OCR extraction with human review, A4 PDF generation, cross-document consistency validation, HS/compliance/costing intelligence, and declarative workflow automation.

---

## Architecture

- **`backend/` (Node.js + Express + ES Modules + MongoDB/Mongoose):** Core multi-tenant SaaS REST API (`/api/v1/*`), 6-role RBAC + strict tenant isolation, 59 Mongoose schemas, AES-256-GCM credential vault, `playwright-core` A4 PDF renderer, Pino observability, and BullMQ background worker (`src/worker.js`).
- **`ai-service/` (Python 3.12 + FastAPI):** Private internal AI/OCR microservice (`X-Internal-Service-Token`), OCR adapters (`local`, `azure`, `google`), OpenAI structured extraction, prompt-injection sanitization, HS/market/assistant endpoints, and email classification.
- **`frontend/`:** Reserved for the Next.js web application (currently contains [frontend/.env.example](file:///c:/Users/USER/Desktop/ExportMate/frontend/.env.example); UI source code not yet implemented).

---

## Quick Start

### 1. Node.js Backend (`backend/`)
```bash
cd backend
npm install
cp .env.example .env
# Configure MONGODB_URI, JWT_SECRET (>=32 chars), JWT_REFRESH_SECRET (>=32 chars), INTEGRATION_ENCRYPTION_KEY (>=32 chars)
npm run lint
npm test
npm start        # API server on :5000
npm run worker   # BullMQ background worker (requires REDIS_URL)
```

### 2. Python FastAPI AI Microservice (`ai-service/`)
```bash
cd ai-service
.\.venv\Scripts\activate   # or source .venv/bin/activate on Linux/macOS
cp .env.example .env
# Configure INTERNAL_SERVICE_TOKEN matching AI_INTERNAL_SERVICE_TOKEN
uvicorn app.main:app --host 127.0.0.1 --port 8001
.\.venv\Scripts\python.exe -m pytest -v
```

### 3. Docker Compose Full Stack
See [docker-compose.yml](file:///c:/Users/USER/Desktop/ExportMate/docker-compose.yml) (MongoDB `rs0` replica set + Redis + Backend API + BullMQ Worker + Private AI Service).

---

## Key Documentation (Phases 1–9)
- Audit & Security: [PHASE9_AUDIT_REPORT.md](file:///c:/Users/USER/Desktop/ExportMate/backend/docs/PHASE9_AUDIT_REPORT.md), [SECURITY_AUDIT_REPORT.md](file:///c:/Users/USER/Desktop/ExportMate/backend/docs/SECURITY_AUDIT_REPORT.md)
- Performance, Reliability & Backup: [PERFORMANCE_BENCHMARK_REPORT.md](file:///c:/Users/USER/Desktop/ExportMate/backend/docs/PERFORMANCE_BENCHMARK_REPORT.md), [QUEUE_RELIABILITY_REPORT.md](file:///c:/Users/USER/Desktop/ExportMate/backend/docs/QUEUE_RELIABILITY_REPORT.md), [DATABASE_BACKUP_RECOVERY_GUIDE.md](file:///c:/Users/USER/Desktop/ExportMate/backend/docs/DATABASE_BACKUP_RECOVERY_GUIDE.md)
- Monitoring & Deployment: [MONITORING_AND_LOGGING_GUIDE.md](file:///c:/Users/USER/Desktop/ExportMate/backend/docs/MONITORING_AND_LOGGING_GUIDE.md), [PRODUCTION_DEPLOYMENT_GUIDE.md](file:///c:/Users/USER/Desktop/ExportMate/backend/docs/PRODUCTION_DEPLOYMENT_GUIDE.md)
- Final Acceptance & Status: [PHASE9_E2E_ACCEPTANCE_REPORT.md](file:///c:/Users/USER/Desktop/ExportMate/backend/docs/PHASE9_E2E_ACCEPTANCE_REPORT.md), [FINAL_PROJECT_VERIFICATION_REPORT.md](file:///c:/Users/USER/Desktop/ExportMate/backend/docs/FINAL_PROJECT_VERIFICATION_REPORT.md)
- Readiness Classification: **`STAGING READY`** (Backend API & Python AI Service; see [FINAL_PROJECT_VERIFICATION_REPORT.md](file:///c:/Users/USER/Desktop/ExportMate/backend/docs/FINAL_PROJECT_VERIFICATION_REPORT.md) for pending frontend, dependency upgrades, and infrastructure items).
