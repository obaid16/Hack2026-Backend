# ExportMate AI – Phase 5 Architecture & Implementation Plan

## 1. Objective & Scope

Phase 5 implements **Intelligent Export Document Generation & PDF Engine** inside `backend/` for:
1. **Proforma Invoice** (`PROFORMA_INVOICE`, prefix `PI`)
2. **Commercial Invoice** (`COMMERCIAL_INVOICE`, prefix `CI`)
3. **Packing List** (`PACKING_LIST`, prefix `PL`)
4. **Certificate of Origin — Draft** (`CERTIFICATE_OF_ORIGIN_DRAFT`, prefix `COO`)

The architecture is registry-driven to support future document types (`SHIPPING_INSTRUCTION`, `SALES_CONTRACT`, `PURCHASE_ORDER`, `INSPECTION_CERTIFICATE`, `INSURANCE_CERTIFICATE`).

---

## 2. Source-of-Truth & Validation Boundaries

1. **Authorized Sources Only (Priority Order)**:
   - Approved/active business records (`Company`, `Buyer`, `Product`, `Quotation`, `Order`, `Shipment`) scoped strictly to `companyId`.
   - Human-approved AI extractions (`DocumentProcessing` where `reviewDecision === 'APPROVED'`, reading only fields with `reviewStatus` in `['ACCEPTED', 'EDITED', 'MANUAL']`).
   - Explicit company branding settings and human-entered `manualOverrides` (recorded separately from the immutable `sourceSnapshot`).
2. **Prohibited Shortcuts**:
   - Unreviewed (`PENDING`), `REJECTED`, or unapproved AI extractions are never used.
   - `Product.hsCodeCandidates` are never used; HS codes are populated only when `Product.hsCodeReviewStatus === 'VERIFIED'` and `selectedHsCode` is present (or from an approved extraction/manual override).
   - Certificate of Origin drafts prominently render: `"DRAFT — NOT AN OFFICIALLY CERTIFIED CERTIFICATE OF ORIGIN"` with an issuing authority placeholder and no fake seals or government certification claims.

---

## 3. Generation Architecture

```text
src/
├── constants/
│   └── documentGeneration.js        # Document types, prefixes, statuses, transitions
├── models/
│   ├── DocumentTemplate.js          # Template metadata, version & validation rules
│   └── GeneratedDocument.js         # Versioned generation records & immutable snapshots
├── repositories/
│   ├── documentTemplate.repository.js
│   └── generatedDocument.repository.js
├── services/document-generation/
│   ├── mappers/
│   │   └── sourceResolver.js        # Resolves Company, Buyer, Order/Shipment/Quotation & approved AI fields
│   ├── validators/
│   │   └── preGenerationValidator.js # Deterministic required/missing/conflict checks
│   ├── templates/
│   │   ├── baseLayout.js            # Shared A4 print-ready HTML/CSS design system + XSS escaping
│   │   ├── proformaInvoice.template.js
│   │   ├── commercialInvoice.template.js
│   │   ├── packingList.template.js
│   │   ├── certificateOfOriginDraft.template.js
│   │   └── templateRegistry.js      # Extensible registry & template versioning
│   ├── renderers/
│   │   └── pdf.renderer.js          # Playwright headless Chromium A4 HTML-to-PDF engine
│   └── documentGeneration.service.js # Orchestration, decimal.js math, Phase 3 storage, lifecycle
├── validators/
│   └── documentGeneration.validator.js
├── controllers/
│   └── documentGeneration.controller.js
└── routes/
    └── documentGeneration.routes.js
```

---

## 4. Financial Calculations & Numbering

- Financial line items, discounts, itemized charges (freight, insurance, other), taxes, and grand totals are computed deterministically via `calculateDocumentFinancials` (`decimal.js`) from `src/utils/money.js`.
- Document numbers (`PI-YYYY-00001`, `CI-YYYY-00001`, `PL-YYYY-00001`, `COO-YYYY-00001`) use `generateBusinessNumber` backed by the atomic MongoDB `Counter` collection.

---

## 5. Lifecycle, Versioning & Phase 3 Storage Integration

- **Statuses**: `DRAFT`, `GENERATION_PENDING`, `GENERATED`, `NEEDS_INFORMATION`, `UNDER_REVIEW`, `APPROVED`, `REJECTED`, `SUPERSEDED`, `ARCHIVED`, `FAILED`.
- **Versioning**:
  - Atomic version counter `GEN_VER_{generationGroupId}` allocates sequential `generationVersion` numbers.
  - Approved documents are immutable; edits require `POST /:id/regenerate`, creating a new version and preserving previous PDFs and snapshots.
- **Storage**:
  - Every generated PDF is stored privately through the Phase 3 `StorageProvider` (`companies/{companyId}/documents/{documentId}/versions/{version}/{storedFileName}`), hashed (`SHA-256`), and backed by Phase 3 `Document` + `DocumentVersion` records (`renderedFileDocumentId`).
  - Downloads use short-lived signed URLs via `GET /api/v1/document-generation/:id/download-url` guarded by `DOCUMENT_GENERATION_DOWNLOAD`.

---

## 6. RBAC, APIs & Audit Logging

### Permissions (`src/constants/roles.js`)
- `DOCUMENT_GENERATION_VIEW`
- `DOCUMENT_GENERATION_CREATE`
- `DOCUMENT_GENERATION_UPDATE`
- `DOCUMENT_GENERATION_APPROVE`
- `DOCUMENT_GENERATION_DOWNLOAD`
- `DOCUMENT_GENERATION_ARCHIVE`

### API Routes (`/api/v1/document-generation`)
- `GET /supported-types`
- `POST /preview`
- `POST /generate`
- `GET /`
- `GET /:id`
- `GET /:id/preview`
- `GET /:id/download-url`
- `GET /:id/versions`
- `POST /:id/regenerate`
- `PATCH /:id`
- `POST /:id/approve`
- `POST /:id/reject`
- `POST /:id/archive`
