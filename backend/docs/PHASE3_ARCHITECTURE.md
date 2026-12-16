# ExportMate AI – Phase 3 Architecture & Implementation Plan

## 1. Existing Architecture Analysis (Phases 1 & 2)

- **Runtime & Conventions**: Node.js (>=20, ES Modules), Express 4, Mongoose 8, Zod 3, Pino logging, Vitest + Supertest.
- **Layering**: `routes -> middleware (authenticate, resolveTenantContext, requirePermissions, validate) -> controllers -> services -> repositories -> models`.
- **Tenant Isolation**: `resolveTenantContext({ source: 'header', optionalForSuperAdmin: false })` enforces an authenticated user's active `Membership` in the `x-company-id` company and injects `req.companyContext = { companyId, company, role, permissions, membershipId, isPlatformSuperAdmin }`.
- **RBAC**: `requirePermissions(...)` evaluates `req.companyContext.permissions` derived from `src/constants/roles.js`.
- **Phase 1 & 2 Entity Connections**:
  - `Company` owns `Buyers`, `Suppliers`, `Products`, `Enquiries`, `Quotations`, `Orders`, `Shipments`, and `ShipmentMilestones`.
  - All Phase 2 entities implement soft deletion (`deletedAt`) and company-scoped lookup via `BaseRepository`.
  - `Counter` provides atomic per-company sequential business numbers (`generateBusinessNumber`).
  - `AuditLog` (`auditService.record`) captures immutable audit trails with non-sensitive metadata.

---

## 2. Document Data Model & Relationships

```text
Company
  ├── Document (documents)
  │     ├── Linked primary entity: (entityType, entityId) -> Buyer | Supplier | Product | Enquiry | Quotation | Order | Shipment | Company
  │     ├── Additional company-verified links: relatedEntities[{ entityType, entityId }]
  │     └── DocumentVersion (document_versions) [immutable per-version storage & checksum history]
  └── Counter (counters)
        ├── DOC_{year} -> sequential documentNumber (DOC-2026-00001)
        └── DOC_VER_{documentId} -> atomic concurrent-safe versionNumber
```

### Document (`documents`) Fields
- `companyId`, `documentNumber` (`DOC-YYYY-00001`), `originalFileName`, `storedFileName`, `fileExtension`, `mimeType`, `fileSize`, `checksumSHA256`
- `storageProvider` (`local` | `s3`), `storageBucket`, `storageKey`
- `category` (from centralized `DOCUMENT_CATEGORIES`), `categoryGroup`, `documentTitle`, `description`
- `entityType`, `entityId`, `relatedEntities[]`
- `versionNumber`, `parentDocumentId`, `isLatestVersion`
- `status`: `UPLOAD_PENDING | UPLOADED | PROCESSING | AVAILABLE | UNDER_REVIEW | APPROVED | REJECTED | QUARANTINED | ARCHIVED | DELETED | FAILED`
- `malwareScan`: `{ status: 'PENDING' | 'UNAVAILABLE' | 'CLEAN' | 'INFECTED' | 'FAILED', provider, scannedAt, details }`
- `uploadedBy`, `updatedBy`, `approvedBy`, `approvedAt`, `rejectionReason`, `expiryDate`, `tags[]`, `metadata`, `history[]`, `deletedAt`, timestamps.

### DocumentVersion (`document_versions`) Fields
- `companyId`, `documentId`, `versionNumber`, `originalFileName`, `storedFileName`, `fileExtension`, `mimeType`, `fileSize`, `checksumSHA256`, `storageProvider`, `storageBucket`, `storageKey`, `status`, `malwareScan`, `isLatestVersion`, `uploadedBy`, `uploadedAt`, `changeDescription`.
- Compound unique partial index: `{ companyId: 1, documentId: 1, versionNumber: 1 }`.

---

## 3. Storage & Malware Scanner Architecture

### Storage Provider Interface (`src/services/storage/storage.interface.js`)
Methods: `upload()`, `generateUploadUrl()`, `generateDownloadUrl()`, `delete()`, `headObject()`, `getObjectMetadata()`, `getObjectBuffer()`.

1. **Local Storage Provider (`localStorage.provider.js`)**:
   - Stores files under `LOCAL_STORAGE_PATH` using backend-generated storage keys:
     `companies/{companyId}/documents/{documentId}/versions/{versionNumber}/{storedFileName}`
   - Generates HMAC-SHA256 signed short-lived upload and download URLs pointing to controlled backend storage transfer endpoints (`/api/v1/documents/storage/upload` and `/api/v1/documents/storage/download`), enforcing path-traversal checks (`path.resolve` containment).
2. **S3-Compatible Provider (`s3Storage.provider.js`)**:
   - Uses `@aws-sdk/client-s3` and `@aws-sdk/s3-request-presigner`.
   - Supports AWS S3 and Cloudflare R2 via `AWS_S3_ENDPOINT` and `AWS_S3_FORCE_PATH_STYLE`.
   - Enforces private bucket access and short-lived presigned PUT/GET URLs.

### Malware Scanner Interface (`src/services/security/scanner.interface.js`)
- `MalwareScannerProvider` interface with `NoopPendingScannerProvider` default when no external scanner is configured.
- Explicitly sets `malwareScan.status = 'UNAVAILABLE'` (or `'PENDING'` when queued) and never claims a document is malware-free without an actual scan.

---

## 4. Upload, Verification & Download Workflows

### Secure Upload-Intent Workflow
1. Client calls `POST /api/v1/documents/upload-intent` (or `POST /api/v1/documents/:id/new-version`).
2. Backend authenticates user, resolves active company membership (`x-company-id`), checks `DOCUMENTS_UPLOAD` / `DOCUMENTS_MANAGE_VERSIONS`.
3. Backend validates `category`, `entityType`/`entityId` (must belong to `companyId`), filename, extension (`pdf`, `doc`, `docx`, `xls`, `xlsx`, `csv`, `jpg`, `jpeg`, `png`, `webp`), MIME type, and file size (`<= MAX_DOCUMENT_SIZE_MB`).
4. Backend checks optional `expectedChecksumSHA256` against active documents on the same entity for early duplicate detection.
5. Backend generates a safe `storedFileName` and `storageKey`, creates `Document` (`UPLOAD_PENDING`) and `DocumentVersion` (`UPLOAD_PENDING`), and returns a short-lived `uploadUrl` + `uploadMethod` + `uploadToken` (or `uploadFields`).
6. Client uploads the file bytes directly to the storage URL (or via authenticated `PUT /api/v1/documents/:id/upload-content` multipart/binary endpoint).
7. Client calls `POST /api/v1/documents/:id/complete-upload`.
8. Backend verifies the object exists via `storage.headObject()` & `storage.getObjectMetadata()`, reads/verifies file size, inspects magic bytes / file signature against declared extension, computes real `SHA-256` checksum, checks duplicate checksum within `(companyId, entityType, entityId)`, updates `Document` & `DocumentVersion` to `AVAILABLE`, sets `malwareScan.status = 'UNAVAILABLE'` (unless scanner configured), and records `DOCUMENT_UPLOADED` audit event.

### Secure Download Workflow
1. Client calls `GET /api/v1/documents/:id/download-url` (optional `?version=N`).
2. Backend enforces `authenticate`, `resolveTenantContext`, and `DOCUMENTS_DOWNLOAD` permission.
3. Rejects documents in `UPLOAD_PENDING`, `QUARANTINED`, `FAILED`, or `DELETED` states.
4. Generates short-lived presigned URL (S3/R2) or HMAC-signed download URL (Local) and records `DOCUMENT_DOWNLOADED` audit event.

---

## 5. Versioning, Lifecycle & RBAC

- **Versioning**: Sequential atomic counter per document (`DOC_VER_{documentId}`), separate storage keys per version, only one `isLatestVersion: true`, immutable prior `DocumentVersion` records.
- **Lifecycle Transitions**:
  - `UPLOAD_PENDING -> AVAILABLE | FAILED | QUARANTINED`
  - `AVAILABLE -> UNDER_REVIEW | APPROVED | REJECTED | ARCHIVED`
  - `UNDER_REVIEW -> APPROVED | REJECTED | ARCHIVED`
  - `APPROVED -> ARCHIVED`
  - `REJECTED -> UNDER_REVIEW | ARCHIVED`
  - `ARCHIVED -> AVAILABLE`
- **RBAC Permissions Mapping**:
  - `COMPANY_OWNER`, `COMPANY_ADMIN`: All document permissions (`VIEW`, `UPLOAD`, `UPDATE`, `DELETE`, `DOWNLOAD`, `APPROVE`, `ARCHIVE`, `MANAGE_VERSIONS`).
  - `EXPORTER_OPERATOR`: `VIEW`, `UPLOAD`, `UPDATE`, `DOWNLOAD`, `MANAGE_VERSIONS`.
  - `DOCUMENTATION_EXECUTIVE`: `VIEW`, `UPLOAD`, `UPDATE`, `DOWNLOAD`, `ARCHIVE`, `MANAGE_VERSIONS`.
  - `REVIEWER_APPROVER`: `VIEW`, `DOWNLOAD`, `APPROVE`, `ARCHIVE`.

---

## 6. Background Job Foundation (Optional Redis / BullMQ)

- Implemented in `src/jobs/queueManager.js` and `src/jobs/document.jobs.js`.
- When `REDIS_URL` is configured, uses BullMQ queues (`document-verification`, `document-cleanup`) with retry backoff and idempotent `jobId` keys.
- When `REDIS_URL` is omitted, starts cleanly without crashing, logs `redis: pending_configuration`, and runs verification inline while reporting async queue status transparently.

---

## 7. API Endpoints (`/api/v1/documents`)

- `POST /upload-intent`, `POST /:id/complete-upload`, `PUT /:id/upload-content`
- `GET /`, `GET /:id`, `GET /:id/download-url`, `GET /:id/versions`
- `PATCH /:id`, `POST /:id/new-version`
- `POST /:id/approve`, `POST /:id/reject`, `POST /:id/archive`, `DELETE /:id`
- `POST /:id/link`, `DELETE /:id/link`, `GET /entity/:entityType/:entityId`
- `GET /:id/activities`
- Signed local transfer endpoints: `PUT /storage/upload`, `GET /storage/download`

---

## 8. Environment Variables & Testing Plan

- **Env Vars**: `STORAGE_PROVIDER`, `LOCAL_STORAGE_PATH`, `AWS_REGION`, `AWS_S3_BUCKET`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_S3_ENDPOINT`, `AWS_S3_FORCE_PATH_STYLE`, `STORAGE_PRESIGNED_URL_TTL`, `MAX_DOCUMENT_SIZE_MB`, `REDIS_URL`, `MALWARE_SCANNER_PROVIDER`, `MALWARE_SCANNER_API_KEY`.
- **Test Suites**:
  - `tests/integration/documents.test.js` (upload intent, completion, download, filtering, pagination, lifecycle, entity linking, audit events)
  - `tests/integration/document-security.test.js` (unauthenticated, RBAC, cross-company isolation, ID guessing, invalid extensions/MIME/magic bytes, oversized files, path traversal, storage-key manipulation, duplicate checksum)
  - `tests/integration/document-versioning.test.js` (v1 creation, sequential versioning, immutability, previous version download, concurrent version creation)
