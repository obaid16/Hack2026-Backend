# ExportMate AI — Comprehensive Security Audit Report (Phase 9)
**Audit Date:** 2026-12-14  
**Auditor Role:** Application Security & SaaS Architecture Review

---

## 1. Domain-by-Domain Security Review

| Domain | Verified Strengths | Identified Weaknesses / Gaps | Severity & Remediation |
| --- | --- | --- | --- |
| **Authentication & Sessions** (`auth.service.js`, `authenticate.js`, `User.js`, `Session.js`) | `bcrypt` cost 12, distinct `JWT_SECRET` & `JWT_REFRESH_SECRET`, stateful `Session` lookup per request, refresh token rotation + `tokenFamily` reuse revocation, session invalidation on password reset & account suspension. | No per-account brute-force lockout (`failedLoginAttempts`, `lockedUntil`) beyond IP rate limiting. | **HIGH** — Implement per-account progressive lockout in `User` and `auth.service.js`. |
| **Authorization & RBAC** (`roles.js`, `authorize.js`, `tenantContext.js`) | Server-side derived permissions via verified `Membership`; ignores client-supplied `companyId`/`role`; financial redaction for unauthorized roles on Quotations/Orders; `APPROVE` permissions restricted to Reviewers/Admins. | Verified complete across Phases 1–8 routes (check `validate` + `requirePermissions` on every Phase 1–8 endpoint). | **PASS** |
| **Tenant Isolation** (`tenantContext.js`, `*repository.js`, `companyRefs.js`) | Company-scoped `findByIdForCompany` + `verifyEntityInCompany` across Buyers, Suppliers, Products, Enquiries, Quotations, Orders, Shipments, Documents, Processings, GeneratedDocs, Validations, Intelligence, Emails, Workflows, Webhooks, Integrations. | Verified via cross-company `404`/`403` integration tests across Phases 1–8. | **PASS** |
| **API Security & Input Validation** (`app.js`, `sanitize.js`, `errorHandler.js`) | Helmet headers, strict Zod schemas (`z.object().strict()`), MongoDB `$`/`.` key stripping (`sanitize.js`), `1mb` JSON limit, pagination bounds (`max 100`), production stack-trace suppression. | Swagger `/api/v1/docs` unconditionally mounted in production; `CORS_ORIGIN=*` allowed without warning in production. | **MEDIUM** — Gate Swagger docs in production via `ENABLE_SWAGGER_DOCS`. |
| **File Security & Storage** (`fileSecurity.js`, `localStorage.provider.js`, `s3Storage.provider.js`) | Strict extension & MIME allowlists, magic-byte buffer verification, SHA-256 checksum deduplication, directory traversal prevention, short-lived HMAC / S3 presigned URLs, no client storage keys accepted. Malware scanner honestly reports `UNAVAILABLE` if unset. | None critical; malware scanner requires external AV provider hook in production. | **LOW** |
| **SSRF & External Integrations** (`safeExternalFetch.js`, `cryptoVault.js`, `webhook.service.js`, `logistics.provider.js`, `security.py`) | Phase 7 uses `redirect: 'error'` + domain allowlist + IP blocker; Phase 8 OAuth validates SHA-256 `state` CSRF parameter; Python fetcher restricts `ALLOWED_DOCUMENT_DOWNLOAD_ORIGINS` and `follow_redirects=False`. | Phase 8 webhook & logistics outbound calls check literal host/IP without async `dns.lookup` DNS-rebinding defense and omit `redirect: 'error'`. | **HIGH** — Enforce DNS-resolved private-IP blocking and `redirect: 'error'` on Phase 8 outbound HTTP calls. |
| **Secrets, Vault & Logging** (`environment.js`, `cryptoVault.js`, `logger.js`) | AES-256-GCM encryption on OAuth tokens, webhook secrets, integration credentials; `.toJSON()` strips ciphertext; Pino redacts passwords/JWTs. | `INTEGRATION_ENCRYPTION_KEY` not required at production boot; no key rotation fallback (`INTEGRATION_ENCRYPTION_KEY_PREVIOUS`); logger redaction missing `apiKey`/`secret`/`credentials`/`x-internal-service-token`. | **HIGH** — Enforce production secret validation, add key-rotation support, and expand Pino `redactPaths`. |
| **AI Security** (`ai-service/app/`) | Internal endpoints protected by constant-time `hmac.compare_digest` on `X-Internal-Service-Token`; `<UNTRUSTED_DATA>` wrapping & prompt injection sanitizer; strict Pydantic schemas; AI never auto-confirms Orders or official certificates. | None critical; bounded concurrency semaphore needed to prevent memory/API exhaustion under bursts. | **MEDIUM** — Add `asyncio.Semaphore` limit in `ai-service`. |
| **Dependencies (`npm audit`)** | Zero custom eval/exec sinks; minimal Python package surface (`requirements.txt`). | `npm audit --omit=dev` flags 8 advisories (`mongodb` < 7.x via `mongoose@8.9.5`, `tar`/`glob` via `bcrypt@5.1.1`, `zod@3.24.1`), all tied to semver-major upgrades (`mongoose@9`, `bcrypt@6`, `zod@4`). | **CRITICAL (Supply Chain)** — Documented with `npm audit` evidence; plan scheduled semver-major dependency upgrade with full regression validation before public launch. |

---

## 2. Production Hardening Checklist Executed in Phase 9
1. Per-account login brute-force lockout (`User` + `auth.service.js`).
2. Async DNS-rebinding protection + `redirect: 'error'` on webhook & logistics HTTP transports (`cryptoVault.js`, `webhook.service.js`, `logistics.provider.js`).
3. Versioned AES-256-GCM vault with `INTEGRATION_ENCRYPTION_KEY_PREVIOUS` rotation fallback (`cryptoVault.js`).
4. Strict production boot validation (`environment.js`) and expanded Pino redaction (`logger.js`).
5. Swagger production gating (`routes/index.js`) and split health endpoints (`/health/live`, `/health/ready`, `/health/dependencies`).
