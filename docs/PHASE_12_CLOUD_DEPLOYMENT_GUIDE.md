# ExportMate AI — Phase 12 Cloud Staging Deployment Guide

> **Purpose**: Step-by-step runbook to configure all external cloud infrastructure services and deploy **ExportMate AI** to **Render** (`exportmate-staging-api`, `exportmate-staging-worker`, `exportmate-staging-ai`) and **Vercel** (`frontend/`).  
> **Security Rule**: Never commit `.env` files, paste API keys into source files, or place backend secrets under `NEXT_PUBLIC_*`.

---

## Target Cloud Topology

```text
Browser ──HTTPS──▶ Vercel (Next.js App Router + HttpOnly Cookie BFF)
                        │  BACKEND_INTERNAL_URL (HTTPS)
                        ▼
               Render Web Service (exportmate-staging-api)
                 ├──▶ MongoDB Atlas Replica Set (MONGODB_URI)
                 ├──▶ Managed Redis (REDIS_URL) ◀── Render Worker (exportmate-staging-worker)
                 ├──▶ AWS S3 / Cloudflare R2 Private Bucket (Presigned URLs + Server Uploads)
                 ├──▶ Resend API (Transactional Emails) + ClamAV / VirusTotal
                 └──▶ Render Private Service (exportmate-staging-ai:8001 — Internal Only)
                        ├──▶ OpenAI API (OPENAI_API_KEY)
                        └──▶ Google Document AI / Azure Document Intelligence
```

---

## 1. MongoDB Atlas (Database & Transactions)

1. Create an **Atlas Replica Set** cluster (`M0` works for light staging; `M10+` recommended for Point-in-Time Recovery / automated snapshots).
2. Create a database user scoped cleanly with `readWrite` permission on the staging database (e.g., `exportmate_staging`).
3. Configure Network Access allowlisting your Render egress IPs (or temporary staging CIDR rules restricted cleanly).
4. **Environment Variables** (`exportmate-staging-api` & `exportmate-staging-worker`):
   - `MONGODB_URI=mongodb+srv://<username>:<password>@<cluster-host>/exportmate_staging?retryWrites=true&w=majority`
   - Optional pool tuning: `MONGODB_MAX_POOL_SIZE=20`, `MONGODB_MIN_POOL_SIZE=2`, `MONGODB_SOCKET_TIMEOUT_MS=30000`.
5. **Verification**:
   - After first Render API boot, open the Render shell in `exportmate-staging-api` and run:
     ```bash
     npm run indexes:sync
     node scripts/verifyStagingReadiness.js
     ```
   - Confirm `database.ok === true`, `database.transactionsSupported === true`, and `database.transactionSessionVerified === true`.

---

## 2. OpenAI API (`exportmate-staging-ai` Only)

1. Generate a scoped API key in OpenAI Platform with billing alerts enabled.
2. **Environment Variables** (Set **ONLY** on Render private service `exportmate-staging-ai`):
   - `OPENAI_API_KEY=<your-openai-api-key>`
   - `OPENAI_MODEL=gpt-4o-mini` *(or approved model)*
   - `LLM_TIMEOUT_SECONDS=60`
   - `MAX_ASSISTANT_CONTEXT_CHARS=24000`
3. **Never** place `OPENAI_API_KEY` on Vercel or browser builds.
4. **Verification**:
   - `GET /api/v1/health` shows `integrations.aiService.status === "configured"`.
   - Internal AI service `/internal/health` reports `providers.llm.configured === true`.
   - Ask a question in `/ai-assistant` and confirm the response header shows **`OpenAI LLM`** with recorded token usage (`usageMetrics.totalTokens > 0`).

---

## 3. Google Document AI (Scanned PDF & Image OCR)

1. In Google Cloud Console, enable the **Cloud Document AI API** (`documentai.googleapis.com`).
2. Create a Document AI processor (e.g., **Document OCR** or **Form Parser**) in region `us` or `eu` and record:
   - Project ID (`GOOGLE_DOCUMENT_AI_PROJECT_ID`)
   - Location (`GOOGLE_DOCUMENT_AI_LOCATION`, e.g., `us`)
   - Processor ID (`GOOGLE_DOCUMENT_AI_PROCESSOR_ID`)
3. Create a dedicated Service Account with minimal role **`roles/documentai.apiUser`** and generate a JSON key.
4. **Environment Variables** (Set **ONLY** on Render private service `exportmate-staging-ai`):
   - `OCR_PROVIDER=google`
   - `GOOGLE_DOCUMENT_AI_PROJECT_ID=<gcp-project-id>`
   - `GOOGLE_DOCUMENT_AI_LOCATION=us`
   - `GOOGLE_DOCUMENT_AI_PROCESSOR_ID=<processor-id>`
   - Supply credentials using **one** of:
     - **Recommended for Render**: `GOOGLE_SERVICE_ACCOUNT_JSON=<raw-json-or-base64-encoded-json>`
     - **Or mounted secret file**: `GOOGLE_APPLICATION_CREDENTIALS=/etc/secrets/gcp-documentai.json`
   - *(Alternative optional provider: Azure AI Document Intelligence using `OCR_PROVIDER=azure`, `AZURE_DOCUMENT_INTELLIGENCE_ENDPOINT`, `AZURE_DOCUMENT_INTELLIGENCE_KEY`.)*
5. **Verification**:
   - Upload a **scanned/image Purchase Order PDF or PNG** in `/documents` → trigger **AI Review** → verify `ocrProvider: "google"`, page text, confidence scores, and evidence snippets populate cleanly.

---

## 4. Private Object Storage (AWS S3 or Cloudflare R2)

Never enable public bucket access or public ACLs.

### Option A: Cloudflare R2
1. Create a private R2 bucket (e.g., `exportmate-staging-docs`) and S3-compatible API token (`Object Read & Write`).
2. Configure bucket CORS allowing `PUT` and `GET` from your Vercel domain (`https://<your-vercel-domain>`), allowing headers `Content-Type`.
3. **Environment Variables** (`exportmate-staging-api` & `exportmate-staging-worker`):
   - `STORAGE_PROVIDER=s3`
   - `AWS_REGION=auto`
   - `AWS_S3_BUCKET=exportmate-staging-docs`
   - `AWS_S3_ENDPOINT=https://<cloudflare-account-id>.r2.cloudflarestorage.com`
   - `AWS_S3_FORCE_PATH_STYLE=false`
   - `AWS_ACCESS_KEY_ID=<r2-access-key-id>`
   - `AWS_SECRET_ACCESS_KEY=<r2-secret-access-key>`
   - `STORAGE_PRESIGNED_URL_TTL=300`

### Option B: AWS S3
1. Create a private S3 bucket with **Block all public access** enabled and S3 bucket CORS allowing `PUT` / `GET` from your Vercel domain.
2. **Environment Variables** (`exportmate-staging-api` & `exportmate-staging-worker`):
   - `STORAGE_PROVIDER=s3`
   - `AWS_REGION=us-east-1` *(bucket region)*
   - `AWS_S3_BUCKET=<bucket-name>`
   - `AWS_S3_ENDPOINT=` *(leave empty for standard AWS S3)*
   - `AWS_S3_FORCE_PATH_STYLE=false`
   - `AWS_ACCESS_KEY_ID=<iam-access-key-id>`
   - `AWS_SECRET_ACCESS_KEY=<iam-secret-access-key>`

3. **Important AI Service Setting (`exportmate-staging-ai`)**:
   - Add your presigned storage download origin AND Render API origin to `ALLOWED_DOCUMENT_DOWNLOAD_ORIGINS` (comma-separated, e.g., `https://exportmate-staging-api.onrender.com,https://exportmate-staging-docs.s3.us-east-1.amazonaws.com` or your R2 bucket host).
4. **Verification**:
   - `node scripts/verifyStagingReadiness.js` confirms `storage.ok === true` via `HeadBucketCommand`.
   - Upload a >5 MB PDF via `/documents` and confirm presigned PUT succeeds directly to S3/R2, then download and trigger AI processing cleanly.

---

## 5. Managed Redis & Render Background Worker

1. Create a **Render Key Value / Redis** instance (or **Upstash Redis** supporting `rediss://` TLS).
2. **Environment Variables** (`exportmate-staging-api` & `exportmate-staging-worker`):
   - `REDIS_URL=redis://...` or `rediss://...`
3. **Worker Service** (`exportmate-staging-worker` in `render.yaml`):
   - Runs `npm run worker` (`node src/worker.js`) using the exact same `MONGODB_URI`, `REDIS_URL`, `STORAGE_PROVIDER`, `AI_SERVICE_URL`, `AI_INTERNAL_SERVICE_TOKEN`, `RESEND_API_KEY`, and malware scanner secrets as the API service.
4. **Verification**:
   - `node scripts/verifyStagingReadiness.js` confirms `redis.ok === true` (`PONG`).
   - Check `exportmate-staging-worker` logs for `"ExportMate AI BullMQ background worker started"`.

---

## 6. Resend (Transactional Email)

1. Verify your sending domain in **Resend** (`SPF` + `DKIM` DNS records) and create an API key.
2. **Environment Variables** (`exportmate-staging-api` & `exportmate-staging-worker`):
   - `RESEND_API_KEY=<resend-api-key>`
   - `EMAIL_FROM=ExportMate AI <noreply@yourdomain.com>`
   - `FRONTEND_BASE_URL=https://<your-vercel-domain>` *(ensures verification and password reset links route to the Next.js UI)*
3. **Verification**:
   - Register a test user or trigger **Forgot Password** on `/login` and confirm email arrival with valid `/verify-email` / `/reset-password` link.

---

## 7. Malware Scanner (ClamAV or VirusTotal)

1. **Option A — ClamAV (`clamd`)** *(private network sidecar/service reachable on TCP port 3310)*:
   - `MALWARE_SCANNER_PROVIDER=clamav`
   - `CLAMD_HOST=<private-clamd-hostname>`
   - `CLAMD_PORT=3310`
2. **Option B — VirusTotal v3 API** *(by SHA-256 hash lookup)*:
   - `MALWARE_SCANNER_PROVIDER=virustotal`
   - `MALWARE_SCANNER_API_KEY=<virustotal-api-key>`
3. Always enforce:
   - `QUARANTINE_UNSCANNED_FILES=true`
4. **Verification**:
   - Upload a clean PDF and an EICAR test buffer via `/documents` and verify clean `AVAILABLE` vs blocked `QUARANTINED` lifecycle handling.

---

## 8. Render Blueprint Deployment (`render.yaml`)

1. Connect the repository in **Render → Blueprints → New Blueprint Instance** pointing to `render.yaml`.
2. Generate strong random ≥32-character secrets (do **not** reuse values across keys):
   - `JWT_SECRET`
   - `JWT_REFRESH_SECRET` *(must differ from `JWT_SECRET`)*
   - `INTEGRATION_ENCRYPTION_KEY`
   - `WEBHOOK_SIGNING_SECRET`
   - Matching pair: `AI_INTERNAL_SERVICE_TOKEN` (API + Worker) **=** `INTERNAL_SERVICE_TOKEN` (Private AI Service)
3. Set public URL & origin settings on `exportmate-staging-api`:
   - `APP_BASE_URL=https://<render-api-service>.onrender.com`
   - `FRONTEND_BASE_URL=https://<your-vercel-app>.vercel.app`
   - `CORS_ORIGIN=https://<your-vercel-app>.vercel.app`
   - *(Playwright Chromium for PDF rendering builds automatically on `exportmate-staging-api` via `buildCommand`.)*
4. Confirm `exportmate-staging-ai` has `type: pserv` (no public Render `.onrender.com` ingress) and note `render.yaml` `fromService.property: hostport` is automatically normalized with `http://` by `backend/src/config/environment.js`.

---

## 9. Vercel Frontend Deployment (`frontend/`)

1. Import the repository in **Vercel** with **Root Directory** set to `frontend` (`frontend/vercel.json` is auto-detected).
2. Configure **Vercel Environment Variables** (Preview/Staging & Production separately):
   - `BACKEND_INTERNAL_URL=https://<render-api-service>.onrender.com/api/v1`
   - `NEXT_PUBLIC_API_BASE_URL=/api/proxy`
   - `NEXT_PUBLIC_APP_NAME=ExportMate AI`
   - `NEXT_PUBLIC_APP_ENV=staging`
   - `COOKIE_SECURE=true`
3. Verify auth security after deploy:
   - Inspect DevTools → Application → Cookies on login: `em_access`, `em_refresh`, and `em_company_id` must all show **`HttpOnly`**, **`Secure`**, and **`SameSite=Lax`**.
   - Cross-origin state-changing requests to `/api/auth/*` or `/api/proxy/*` must be blocked by `verifyCsrfOrigin` (`403`).

---

## 10. Post-Deploy Staging Acceptance Runbook

Run these checks once all services above report green:
1. Check `GET https://<render-api-service>.onrender.com/api/v1/health` and `/api/v1/health/ready` → verify MongoDB (`transactionsSupported: true`), Redis, S3/R2, AI Service, Email, and Malware Scanner statuses cleanly.
2. Open the Render shell (`exportmate-staging-api`) and run:
   ```bash
   npm run indexes:sync
   node scripts/verifyStagingReadiness.js
   ```
   Confirm exit code **`0`** (`blockers: []`).
3. Execute complete UI flow on `https://<your-vercel-app>.vercel.app`:
   - Register → verify email → create company → create Buyer, Supplier, Product → Enquiry → Quotation + Approve → Order + Confirm → Shipment + Milestone → upload scanned PO PDF to S3/R2 → Malware Scan + Google Document AI OCR + OpenAI extraction → Human review approval → Generate Proforma/Commercial/Packing/COO PDFs → Run Cross-Document Validation → Query AI Export Copilot (`OpenAI LLM` badge + token tracking + citations) → Check Notifications & Audit Logs.
