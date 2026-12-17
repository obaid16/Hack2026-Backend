# ExportMate AI — Performance Benchmark Report (Phase 9)
**Benchmark Date:** 2026-12-14  
**Environment:** Local Windows Host (`NODE_ENV=production`), Node.js v22.19.0, Standalone MongoDB (`127.0.0.1:27017`), Single Node Process (`backend/src/server.js`)

---

## 1. Phase 9 Implemented Optimizations

1. **MongoDB Connection Pooling (`backend/src/config/database.js`)**: Configured explicit `maxPoolSize: 20`, `minPoolSize: 2`, `socketTimeoutMS: 30000`, `heartbeatFrequencyMS: 10000`, and `autoIndex: !env.isProduction`.
2. **Query Index Additions & Sync Script (`backend/scripts/ensureIndexes.js`)**: Added targeted compound indexes on `AuditLog` (`companyId + action + timestamp`), `EmailMessage` (`companyId + connectionId + receivedAt`), `Notification` (`companyId + userId + dedupKey + createdAt`), and `WebhookDelivery` (`companyId + webhookEndpointId + createdAt`).
3. **Playwright PDF Concurrency Limiter (`pdf.renderer.js`)**: Bounded concurrent Chromium contexts using `PDF_MAX_CONCURRENCY` (default `3`) to prevent unbounded memory spikes during concurrent invoice/packing list renders.
4. **AI Microservice Concurrency Semaphore (`pipeline_service.py`)**: Bounded concurrent OCR/LLM document pipelines via `asyncio.Semaphore(AI_MAX_CONCURRENCY)` (default `8`).
5. **Production Swagger Gating**: Disabled `/api/v1/docs` and `/api/v1/docs.json` overhead and exposure in `NODE_ENV=production` (verified `404` during benchmark run).

---

## 2. Measured HTTP Load Benchmark Results (`benchmark_load.mjs`)

> All values below were measured directly against the live Node.js process running under `NODE_ENV=production` (with `BCRYPT_SALT_ROUNDS=8` and local rate limits raised solely for benchmark concurrency).

| Scenario | Requests | Concurrency | Wall Time (ms) | RPS | Avg Latency (ms) | p95 Latency (ms) | p99 Latency (ms) | Error % |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `GET /api/v1/health/live` | 200 | 20 | 568.4 | 351.9 | 54.33 | 84.98 | 87.66 | 0.00% |
| `GET /api/v1/buyers` (authenticated tenant list) | 150 | 15 | 2195.4 | 68.3 | 217.22 | 330.27 | 340.22 | 0.00% |
| `POST /api/v1/enquiries` (validated write + atomic counter + audit + event) | 80 | 8 | 2793.0 | 28.6 | 278.37 | 327.26 | 327.86 | 0.00% |
| `GET /api/v1/quotations` (authenticated tenant list) | 120 | 15 | 1817.1 | 66.0 | 224.73 | 247.30 | 252.10 | 0.00% |

- **Benchmark Harness RSS Memory:** `73.8 MB`
- **Production Swagger Gating (`GET /api/v1/docs.json`):** `404` (`docsBlockedInProd: true`)

## 3. Caching Boundaries & Limitations
- Country intelligence caches (`CountryProfile`) store `sourceTimestamp`, `retrievedAt`, `expiresAt`, and `status` (`FRESH` / `STALE` / `EXPIRED`) rather than caching company-private records globally.
- Heavy AI/OCR and Playwright PDF endpoints were not load-saturated with live OpenAI/Azure calls because live external OCR/LLM credentials are not configured in this environment.
