# ExportMate AI — Monitoring, Health Probes & Logging Guide

## 1. Health Endpoints

| Endpoint | Purpose | Success Condition | Failure / Degraded Behavior |
| --- | --- | --- | --- |
| `GET /api/v1/health/live` | Container / load-balancer liveness probe | Process event loop responsive (`200`) | Non-blocking; never queries MongoDB or external APIs |
| `GET /api/v1/health/ready` | Traffic readiness probe | MongoDB `readyState === 1` (`200`) | Returns `503` if MongoDB disconnected; includes Redis queue status |
| `GET /api/v1/health/dependencies` | Operational dependency telemetry | MongoDB connected (`200` / `503`) | Reports live status of MongoDB, BullMQ/Redis, Storage, Python AI service, Email, OCR, Malware Scanner, Error Tracker without crashing unrelated routes |
| `GET /api/v1/health` | Compatibility readiness summary | MongoDB `readyState === 1` (`200`) | Reports `phases-1-to-9-hardened` and integration configuration map |
| `GET /internal/health` *(Python AI)* | Private AI microservice health | Service responsive (`200`) | Reports OCR provider, LLM config, and `internalAuthConfigured` |

---

## 2. Structured Logging (`Pino`) & Redaction

- **Correlation IDs:** `requestLogger.js` reads/generates `x-request-id` UUID per request and echoes it on responses and `errorHandler` JSON payloads.
- **Base Fields:** `service: 'exportmate-backend'`, `env`, `level`, `time`.
- **Sensitive Field Redaction (`src/config/logger.js`):** Automatically redacts `req.headers.authorization`, `req.headers.cookie`, `req.headers['x-internal-service-token']`, `*.password`, `*.passwordHash`, `*.refreshToken`, `*.accessToken`, `*.token`, `*.apiKey`, `*.clientSecret`, `*.secret`, `*.signingSecret`, `*.signingSecretOnce`, `*.encryptedCredentials`, `*.encryptedAccessToken`, `*.encryptedRefreshToken`, `*.credentials`, `*.authorizationCode`, and secret env vars.
- **Production Error Masking (`errorHandler.js`):** Never returns stack traces when `NODE_ENV=production`.

---

## 3. Error Tracking (`src/utils/errorTracker.js`)

- Controlled by `SENTRY_DSN`.
- When `SENTRY_DSN` is unset (local dev/tests), `errorTracker.getStatus().status === 'pending_configuration'` and `5xx` errors are logged safely via Pino without requiring a paid SaaS account.
- In production, configure `SENTRY_DSN` and attach `@sentry/node` transport inside `errorTracker.captureException()` or forward Pino JSON stdout directly to Datadog / Better Stack / Grafana Loki.
