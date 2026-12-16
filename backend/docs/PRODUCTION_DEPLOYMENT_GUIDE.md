# ExportMate AI — Production Deployment & Operations Guide

## 1. Deployment Architecture

| Tier | Runtime | Recommended Hosting | Exposure |
| --- | --- | --- | --- |
| **API Server** | Node.js 20+ (`npm start`) | Render Web Service / ECS / Fly.io (persistent service) | Public HTTPS (`443` -> `5000`) |
| **Background Worker** | Node.js 20+ (`npm run worker`) | Render Background Worker / ECS task | Private network only |
| **AI & OCR Microservice** | Python 3.12+ FastAPI (`uvicorn app.main:app`) | Render Private Service / Private VPC service | **Private network ONLY** (`X-Internal-Service-Token`) |
| **Primary Database** | MongoDB 7+ Replica Set | MongoDB Atlas (M10+ for transactions + PITR) | VPC / IP-allowlisted TLS |
| **Queue Broker** | Redis 7+ (`appendonly yes`) | Managed Redis (Upstash / Render Redis / ElastiCache) | Private network TLS (`rediss://`) |
| **Object Storage** | Private Bucket | AWS S3 or Cloudflare R2 (`STORAGE_PROVIDER=s3`) | Private presigned URLs only |
| **Frontend *(Pending)*** | Next.js (`frontend/`) | Vercel *(once Next.js UI is implemented; `frontend/` currently only holds `.env.example`)* | Public HTTPS |

---

## 2. Containerization & Local Full-Stack Compose
- Production Dockerfiles:
  - [backend/Dockerfile](file:///c:/Users/USER/Desktop/ExportMate/backend/Dockerfile) (non-root `exportmate` user, system `chromium` for Playwright PDF generation, `/api/v1/health/live` healthcheck).
  - [ai-service/Dockerfile](file:///c:/Users/USER/Desktop/ExportMate/ai-service/Dockerfile) (non-root `aiservice` user, multi-worker `uvicorn`, `/internal/health` healthcheck).
- Full integration stack (MongoDB `rs0` replica set + Redis + Backend API + BullMQ Worker + Private AI Service):
  - [docker-compose.yml](file:///c:/Users/USER/Desktop/ExportMate/docker-compose.yml)

```bash
docker compose up --build
```
> **Note:** Docker CLI was not installed on the local Windows verification machine, so live container builds run in the GitHub Actions CI pipeline ([ci.yml](file:///c:/Users/USER/Desktop/ExportMate/.github/workflows/ci.yml)).

---

## 3. Mandatory Production Startup Checklist

1. **Generate Strong Distinct Secrets (>= 32 chars each):**
   - `JWT_SECRET`, `JWT_REFRESH_SECRET` (must differ)
   - `INTEGRATION_ENCRYPTION_KEY` (required in production; keep previous key in `INTEGRATION_ENCRYPTION_KEY_PREVIOUS` during key rotation)
   - `AI_INTERNAL_SERVICE_TOKEN` (must match `INTERNAL_SERVICE_TOKEN` on Python AI service)
   - `WEBHOOK_SIGNING_SECRET`
2. **Restrict CORS & Docs:**
   - Set exact comma-separated HTTPS frontend domains in `CORS_ORIGIN` (`*` is rejected in `NODE_ENV=production`).
   - Keep `ENABLE_SWAGGER_DOCS=false` in production (default disabled).
3. **Sync MongoDB Indexes:**
   ```bash
   cd backend && NODE_ENV=production npm run indexes:sync
   ```
4. **Provision External Credentials (when activating optional providers):**
   - **Email:** `RESEND_API_KEY`, `EMAIL_FROM`, plus Google/Microsoft OAuth client IDs/secrets.
   - **OCR & AI:** `OPENAI_API_KEY`, `OCR_PROVIDER=azure|google` + credentials, and configure `ALLOWED_DOCUMENT_DOWNLOAD_ORIGINS` on `ai-service` to match your backend/S3 presigned host.
   - **Logistics:** `LOGISTICS_PROVIDER`, `LOGISTICS_PROVIDER_API_KEY`, `LOGISTICS_PROVIDER_URL`.
5. **Configure Uptime Monitoring:** Point probes at `GET /api/v1/health/live` and `GET /api/v1/health/ready`.
