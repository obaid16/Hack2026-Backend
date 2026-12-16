# ExportMate AI — Phase 9 Complete Project Audit Report
**Audit Date:** 2026-12-14  
**Scope Inspected:** Node.js Express Backend (`backend/`), Python FastAPI AI Microservice (`ai-service/`), Frontend Directory (`frontend/`), MongoDB Schemas/Indexes, Queues, Storage, Deployments, Dependencies

---

## 1. Existing Architecture Summary

| Component | Current State in Repository | Status |
| --- | --- | --- |
| **Node.js Backend (`backend/`)** | Express.js (ES Modules), Mongoose 8.9.5, 59 Mongoose models, Zod validators, Pino logging, Helmet/CORS/Rate Limit, BullMQ/local queues, Playwright-core PDF renderer, Local & AWS S3/R2 storage providers | Implemented (Phases 1–8) |
| **Python AI Microservice (`ai-service/`)** | FastAPI + Pydantic v2, `X-Internal-Service-Token` HMAC auth, SSRF download origin allowlist, OCR adapters (`local`, `azure`, `google`), OpenAI structured outputs, Phase 7 & 8 intelligence routes | Implemented (Phases 4, 6, 7, 8) |
| **Next.js Frontend (`frontend/`)** | Directory exists at `frontend/` and is **empty (`0` source files)**; no frontend codebase or `package.json` exists yet | Not Implemented |
| **Database (`MongoDB`)** | Tested locally against standalone MongoDB (`127.0.0.1:27017`); replica-set detection exists in `database.js` (`hello.setName`), with `autoIndex: !env.isProduction` | Development Standalone Only |
| **Queue Infrastructure (`BullMQ` / `Redis`)** | `queueManager.js` enables BullMQ when `REDIS_URL` is configured; falls back to bounded in-process `setImmediate` when unset | Local Fallback Active |
| **Deployment & CI/CD** | No Dockerfiles, `docker-compose.yml`, reverse proxy config, worker entry script, or GitHub Actions CI workflows existed prior to Phase 9 | Missing |

---

## 2. Prioritized Audit Findings & Remediation Plan

### CRITICAL
1. **Production Dependency CVEs in Node.js (`npm audit --omit=dev`)**
   - **Finding**: `npm audit --omit=dev` reported **8 production dependency vulnerabilities** (3 critical, 3 high, 2 moderate): `mongodb` driver (< 7.x series under `mongoose@8.9.5`), `tar` (`@mapbox/node-pre-gyp` via `bcrypt@5.1.1`), `glob` (via `rimraf`), and `zod` (`^3.24.1`). Upgrades to `mongoose@9.x`, `bcrypt@6.x`, and `zod@4.x` involve major breaking API changes.
   - **Remediation Plan**: Run non-breaking patch audit check / document pinned lockfile compatibility constraints, validate Zod bounded inputs across all endpoints, and document planned major-version upgrade window (`mongoose 9`, `bcrypt 6`, `zod 4`) before public internet exposure.
2. **No Frontend Application Present in `frontend/`**
   - **Finding**: `frontend/` contains zero files (`package.json`, Next.js pages, components do not exist). A production deployment checklist cannot claim end-to-end UI readiness.
   - **Remediation Plan**: Disclose transparently in all Phase 9 reports, provide `frontend/.env.example` documenting expected non-secret public variables (`NEXT_PUBLIC_API_BASE_URL`), and restrict readiness classification honestly rather than claiming UI completion.

### HIGH
3. **Missing Per-Account Brute-Force Lockout (`auth.service.js`, `User.js`)**
   - **Finding**: Login relies only on IP-based `authRateLimiter` (skipped in test env) without per-user consecutive failure tracking (`failedLoginAttempts`, `lockedUntil`). Distributed credential-stuffing attacks from rotating IPs are not locked out per account.
   - **Remediation Plan**: Add `failedLoginAttempts` & `lockedUntil` fields on `User`, track failed attempts atomically on bad passwords, return `429 ACCOUNT_LOCKED` after threshold (e.g., 5 failures -> 15 min lock), and reset on successful login.
4. **DNS Rebinding & HTTP Redirect Bypass Risk in Phase 8 Webhooks & Logistics Fetch**
   - **Finding**: `cryptoVault.js` (`validateWebhookUrl`) checks literal IP ranges via `net.isIP(parsed.hostname)` only, without async `dns.lookup` verification before outbound `fetch()`, and `webhook.service.js` / `logistics.provider.js` do not enforce `redirect: 'error'`. A malicious webhook domain resolving to `127.0.0.1` or `169.254.169.254` or issuing a `302` redirect could bypass static SSRF checks.
   - **Remediation Plan**: Add async DNS resolution SSRF verification (`assertSafeExternalDestination`) in `cryptoVault.js` and enforce `redirect: 'error'` on outbound webhook and logistics `fetch` calls.
5. **Production Mandatory Secrets & Encryption Key Rotation Gaps (`environment.js`, `cryptoVault.js`)**
   - **Finding**: In `environment.js`, `INTEGRATION_ENCRYPTION_KEY` is optional in production (causing deferred runtime failure in `cryptoVault.js` instead of startup fail-fast), and `AI_INTERNAL_SERVICE_TOKEN` is not enforced when `AI_SERVICE_URL` is configured in production. Additionally, `cryptoVault.js` only supports a single key without versioned rotation fallback (`INTEGRATION_ENCRYPTION_KEY_PREVIOUS`), risking data loss on key rotation.
   - **Remediation Plan**: Enforce mandatory `INTEGRATION_ENCRYPTION_KEY` (>= 32 chars) and `AI_INTERNAL_SERVICE_TOKEN` (>= 32 chars when `AI_SERVICE_URL` set) in `NODE_ENV=production`; implement versioned vault ciphertexts (`v2:...`) with `INTEGRATION_ENCRYPTION_KEY_PREVIOUS` decryption fallback.
6. **Pino Logger Redaction Coverage Gaps (`logger.js`)**
   - **Finding**: `redactPaths` omits Phase 8 credentials (`*.apiKey`, `*.clientSecret`, `*.secret`, `*.encryptedCredentials`, `*.signingSecretOnce`, `*.signingSecret`, `*.credentials`, `req.headers['x-internal-service-token']`, `*.authorizationCode`, `*.code`).
   - **Remediation Plan**: Expand `redactPaths` comprehensively across nested objects and headers.

### MEDIUM
7. **Swagger UI Publicly Mounted in Production & Outdated `/health` Metadata**
   - **Finding**: `routes/index.js` mounts `/api/v1/docs` & `/docs.json` unconditionally (even when `NODE_ENV=production`), and `health.controller.js` returns `phase: 'phase-1-foundation'` without distinguishing `/health/live`, `/health/ready`, or dependency health (MongoDB, Redis, Storage, AI service).
   - **Remediation Plan**: Gate Swagger mounting behind `!env.isProduction || env.ENABLE_SWAGGER_DOCS`, add `/health/live`, `/health/ready`, and `/health/dependencies` endpoints, and never let optional external outages fail core liveness.
8. **Database Connection Pooling & Missing Query Indexes**
   - **Finding**: `database.js` lacks `maxPoolSize`, `minPoolSize`, and `socketTimeoutMS`; high-volume Phase 3–8 queries (`AuditLog` action+company+timestamp, `Document` pending/status, `Notification` cleanup/unread, `WebhookDelivery` endpoint+status+createdAt, `EmailMessage` companyId+receivedAt) benefit from targeted compound indexes, and an explicit production index-sync script (`scripts/ensureIndexes.js`) is needed because `autoIndex: false` in production.
   - **Remediation Plan**: Add explicit pool configuration, missing compound indexes on key schemas, and `backend/scripts/ensureIndexes.js`.
9. **Concurrency Controls, Graceful Shutdown & Error Tracking**
   - **Finding**: `ai-service` lacks an async concurrency semaphore for CPU/network-heavy OCR & LLM calls; `pdf.renderer.js` lacks a bounded concurrency queue for Playwright pages; `server.js` shutdown does not drain local in-process queues or enforce a forced exit timeout; no Sentry/error-tracking adapter exists.
   - **Remediation Plan**: Add `ai-service` `asyncio.Semaphore` concurrency bound, `PlaywrightPdfRenderer` concurrency limiter, hardened `server.js` graceful shutdown, and a clean optional `errorTracker.js` adapter (`SENTRY_DSN`).
10. **Missing Containerization, Worker Entrypoint & CI/CD Pipeline**
    - **Finding**: No `Dockerfile`s, `docker-compose.yml`, dedicated BullMQ `worker.js` entrypoint, or `.github/workflows/ci.yml` exist.
    - **Remediation Plan**: Create production-ready `backend/Dockerfile`, `ai-service/Dockerfile`, `docker-compose.yml`, `backend/src/worker.js`, `frontend/.env.example`, and `.github/workflows/ci.yml`.

### LOW / INFORMATIONAL
11. **In-Memory Fallback Queues (`*.jobs.js`) Non-Durable Across Restarts**: Document clearly that local in-process `setImmediate` queues are strictly for development/tests; production deployments MUST provision Redis + BullMQ workers (`src/worker.js`).
12. **Malware Scanning Adapter Stub**: `MALWARE_SCANNER_PROVIDER` reports `UNAVAILABLE` / `PENDING` honestly when unconfigured; real ClamAV/external AV integration remains pending configuration.
