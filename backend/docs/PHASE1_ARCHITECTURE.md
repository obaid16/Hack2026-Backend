# ExportMate AI – Phase 1 Architecture & Implementation Plan

## 1. Requirements Analysis (Phase 1 – Foundation)

Phase 1 establishes the secure, multi-tenant SaaS backend foundation for **ExportMate AI** inside `backend/` using **Node.js (ES Modules)**, **Express.js**, and **MongoDB (Mongoose)**.

Phase 1 delivers:
1. Project initialization with modular MVC + Service + Repository architecture.
2. Validated environment configuration and pending-integration reporting (no hardcoded secrets, no fake external service claims).
3. MongoDB connection lifecycle management and transaction support helper.
4. Structured logging (Pino) with sensitive-field redaction and centralized error handling.
5. Health-check endpoint reporting database and integration readiness.
6. Complete authentication & session lifecycle: registration, login, logout, refresh token rotation with reuse detection, forgot/reset password, email verification, profile retrieval, session invalidation, and account status management.
7. Multi-tenant Company creation, Membership management, and Role-Based Access Control (RBAC) across the 6 platform roles:
   - `COMPANY_OWNER`
   - `COMPANY_ADMIN`
   - `EXPORTER_OPERATOR`
   - `DOCUMENTATION_EXECUTIVE`
   - `REVIEWER_APPROVER`
   - `PLATFORM_SUPER_ADMIN`
8. Audit logging for authentication, company, membership, and security-sensitive operations.
9. OpenAPI 3.0 / Swagger documentation and automated unit + integration tests.

---

## 2. Detailed Folder Structure

```text
backend/
├── src/
│   ├── config/
│   │   ├── database.js          # Mongoose connection, indexing options, graceful shutdown
│   │   ├── environment.js       # Zod-validated env config & integration readiness flags
│   │   ├── logger.js            # Pino structured logger with redaction
│   │   └── swagger.js           # OpenAPI 3.0 specification builder
│   ├── constants/
│   │   ├── roles.js             # Role enums and role-to-permission matrix
│   │   ├── statuses.js          # User, Company, Membership, Session status enums
│   │   └── auditActions.js      # Standardized audit action constants
│   ├── controllers/
│   │   ├── health.controller.js
│   │   ├── auth.controller.js
│   │   ├── user.controller.js
│   │   ├── company.controller.js
│   │   └── audit.controller.js
│   ├── integrations/
│   │   └── email/
│   │       ├── emailProvider.interface.js
│   │       ├── resend.provider.js
│   │       └── email.service.js # Honest provider wrapper (reports pending when unconfigured)
│   ├── middleware/
│   │   ├── authenticate.js      # Verifies JWT access token, loads user, checks account status
│   │   ├── authorize.js         # RBAC permission & role enforcement
│   │   ├── tenantContext.js     # Verifies company membership from DB (never trusts body)
│   │   ├── validate.js          # Zod request validation (body, params, query)
│   │   ├── rateLimiter.js       # Express rate limiting (general & auth-strict)
│   │   ├── errorHandler.js      # Centralized Mongoose/Zod/JWT/ApiError handler
│   │   └── requestLogger.js     # Pino HTTP middleware + request ID correlation
│   ├── models/
│   │   ├── User.js
│   │   ├── Company.js
│   │   ├── Membership.js
│   │   ├── Session.js
│   │   └── AuditLog.js
│   ├── repositories/
│   │   ├── base.repository.js   # Pagination, soft-delete, tenant-scoped query helpers
│   │   ├── user.repository.js
│   │   ├── company.repository.js
│   │   ├── membership.repository.js
│   │   ├── session.repository.js
│   │   └── auditLog.repository.js
│   ├── routes/
│   │   ├── index.js             # Mounts /api/v1/* routes and Swagger docs
│   │   ├── health.routes.js
│   │   ├── auth.routes.js
│   │   ├── user.routes.js
│   │   ├── company.routes.js
│   │   └── audit.routes.js
│   ├── services/
│   │   ├── auth.service.js
│   │   ├── user.service.js
│   │   ├── company.service.js
│   │   ├── membership.service.js
│   │   └── audit.service.js
│   ├── utils/
│   │   ├── ApiError.js
│   │   ├── apiResponse.js
│   │   ├── asyncHandler.js
│   │   ├── pagination.js
│   │   ├── tokens.js            # JWT sign/verify + SHA-256 token hashing utilities
│   │   └── transaction.js       # MongoDB transaction helper
│   ├── validators/
│   │   ├── auth.validator.js
│   │   ├── user.validator.js
│   │   ├── company.validator.js
│   │   └── common.validator.js
│   ├── app.js                   # Express app setup, security middleware, routes, errors
│   └── server.js                # Entry point: env validation, DB connect, HTTP listen
├── tests/
│   ├── setup.js                 # Test DB setup & cleanup
│   ├── unit/
│   │   ├── roles.test.js
│   │   └── tokens.test.js
│   └── integration/
│       ├── health.test.js
│       ├── auth.test.js
│       └── company-rbac.test.js
├── docs/
│   └── PHASE1_ARCHITECTURE.md
├── .env.example
├── .gitignore
├── package.json
└── README.md
```

---

## 3. Database Architecture (Phase 1 Models)

All schemas include `timestamps: true`, explicit validation, and targeted indexes.

1. **User (`users`)**:
   - `name`, `email` (unique, lowercase, indexed), `passwordHash` (`select: false`), `status` (`ACTIVE | SUSPENDED | DEACTIVATED`), `platformRole` (`USER | PLATFORM_SUPER_ADMIN`, default `USER`), `emailVerified` (`Boolean`), `emailVerificationTokenHash`, `emailVerificationExpiresAt`, `passwordResetTokenHash`, `passwordResetExpiresAt`, `lastLogin`, `deletedAt`.
2. **Company (`companies`)**:
   - `companyName`, `companyAddress` (structured subdocument), `country`, `businessIdentifiers` (taxId, iecCode, registrationNumber), `logo`, `settings` (defaultCurrency, defaultIncoterm, timezone), `status` (`ACTIVE | SUSPENDED | ARCHIVED`), `createdBy`, `deletedAt`.
3. **Membership (`memberships`)**:
   - `userId` (ref User), `companyId` (ref Company), `role` (5 company roles), `permissions` (optional explicit overrides/additions), `status` (`ACTIVE | INVITED | SUSPENDED`), `invitedBy`, `deletedAt`.
   - Compound unique index on `{ userId, companyId }` (where `deletedAt: null`) to prevent duplicate memberships.
4. **Session (`sessions`)**:
   - `userId` (ref User), `refreshTokenHash`, `tokenFamily`, `isRevoked`, `revokedAt`, `revokedReason`, `expiresAt` (TTL index for automatic cleanup), `userAgent`, `ipAddress`, `lastUsedAt`.
5. **AuditLog (`audit_logs`)**:
   - `companyId` (nullable for user-level auth events), `userId`, `action`, `resourceType`, `resourceId`, `timestamp`, `metadata` (requestId, ip, userAgent, changedFields).
   - Indexed on `{ companyId: 1, timestamp: -1 }` and `{ userId: 1, timestamp: -1 }`.

---

## 4. Security & Authentication Decisions

- **Password Hashing**: `bcrypt` with configurable salt rounds (default 12 in production, 10 in dev/test for safe speed).
- **Stateless Access + Stateful Refresh Sessions**:
  - Short-lived JWT Access Token (`15m`) signed with `JWT_SECRET` containing `{ sub, sid, platformRole, type: 'access' }`.
  - Refresh Token (`7d`) is a cryptographically random token (or JWT with unique `jti`) whose SHA-256 hash is stored in MongoDB `Session`.
  - **Refresh Token Rotation & Reuse Detection**: Every refresh rotates the session hash inside a token family; presenting a previously rotated/revoked refresh token revokes the entire token family immediately.
- **Tenant & Identity Integrity**:
  - `req.user` is always derived from verified JWT + live DB `User` lookup (verifies account is `ACTIVE`).
  - Company context is resolved exclusively from verified URL `:id` or `x-company-id` header cross-checked against an `ACTIVE` `Membership` record in MongoDB. `companyId`, `userId`, and `role` in request bodies are ignored or rejected by strict Zod schemas.
- **Transport & App Hardening**: `helmet`, strict `cors`, `express-rate-limit` (stricter limits on `/auth/*`), JSON body size limits (`1mb`), MongoDB query sanitization against `$` / `.` operator injection, and Pino log redaction.

---

## 5. API Design (Phase 1 Endpoints)

Standard response envelope:
- Success: `{ success: true, message, data, meta? }`
- Error: `{ success: false, error: { code, message, details? }, requestId }`

Routes:
- `GET /api/v1/health` – Service & DB health + pending integration status
- `POST /api/v1/auth/register`
- `POST /api/v1/auth/login`
- `POST /api/v1/auth/logout`
- `POST /api/v1/auth/refresh`
- `POST /api/v1/auth/forgot-password`
- `POST /api/v1/auth/reset-password`
- `POST /api/v1/auth/verify-email`
- `GET /api/v1/auth/me`
- `GET /api/v1/auth/sessions`
- `DELETE /api/v1/auth/sessions/:sessionId`
- `POST /api/v1/auth/logout-all`
- `PATCH /api/v1/users/me`
- `PATCH /api/v1/users/:id/status` (Platform Super Admin)
- `POST /api/v1/companies`
- `GET /api/v1/companies/:id`
- `PATCH /api/v1/companies/:id`
- `GET /api/v1/companies/:id/members`
- `POST /api/v1/companies/:id/members`
- `PATCH /api/v1/companies/:id/members/:memberId`
- `DELETE /api/v1/companies/:id/members/:memberId`
- `GET /api/v1/audit-logs` (Company Owner/Admin or Platform Super Admin)
- `GET /api/v1/docs` & `GET /api/v1/docs.json` (Swagger UI & OpenAPI JSON)

---

## 6. Required Dependencies (Phase 1)

**Production**:
- `express`, `mongoose`, `dotenv`, `zod`
- `bcrypt`, `jsonwebtoken`
- `helmet`, `cors`, `express-rate-limit`
- `pino`, `pino-http`
- `swagger-ui-express`, `resend` (optional provider SDK or native `fetch` to Resend REST API — using native Node 22 `fetch` avoids unnecessary dependency bloat while staying clean)

**Development / Testing**:
- `vitest`, `supertest`, `pino-pretty` (dev transport), `nodemon`

---

## 7. Step-by-Step Phase 1 Implementation Plan

1. Initialize `backend/package.json` (ES Modules) and `.gitignore` + `.env.example`, and install dependencies.
2. Build `config/environment.js`, `config/logger.js`, `config/database.js`, and `utils/` (`ApiError`, `apiResponse`, `asyncHandler`, `tokens`, `pagination`, `transaction`).
3. Build `constants/` (`roles.js`, `statuses.js`, `auditActions.js`) and `models/` (`User`, `Company`, `Membership`, `Session`, `AuditLog`).
4. Build `repositories/` (`base`, `user`, `company`, `membership`, `session`, `auditLog`).
5. Build `integrations/email/` provider interface and `services/` (`audit`, `auth`, `user`, `company`, `membership`).
6. Build `validators/` and `middleware/` (`authenticate`, `authorize`, `tenantContext`, `validate`, `rateLimiter`, `errorHandler`, `requestLogger`).
7. Build `controllers/`, `routes/`, `config/swagger.js`, `app.js`, and `server.js`.
8. Write unit and integration tests (`tests/`), create `README.md`, run server, test DB connectivity, auth, company creation, RBAC, and full test suite.
