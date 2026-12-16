# ExportMate AI — Complete Project Architecture, System Guide & Reality Matrix

> **Audience**: Founders, product owners, frontend/backend engineers, and reviewers onboarding onto ExportMate AI.  
> **Honesty Commitment**: Every capability, status label, and limitation below reflects the actual codebase across `frontend/`, `backend/`, and `ai-service/`. Unconfigured external integrations and features still under development are explicitly marked.

---

## 1. What ExportMate AI Is

**ExportMate AI** is a multi-tenant SaaS export operations copilot built for small and mid-sized exporters, merchant exporters, trading houses, and documentation teams. It unifies international trade management—from buyer onboarding and enquiries to quotations, purchase orders, shipments, private document storage, AI-assisted field extraction, commercial PDF drafting, cross-document discrepancy checking, and export intelligence—inside one company-isolated platform.

---

## 2. What Problem It Solves

Exporters routinely juggle spreadsheets, scattered email threads, PDF attachments, and manual word templates across every shipment. Common operational failures include:
- **Re-typing data repeatedly** across enquiries, quotations, Purchase Orders (POs), Commercial Invoices, Packing Lists, and Certificates of Origin.
- **Silent discrepancies** (mismatched quantities, unit prices, currencies, HS codes, or weights between PO, Invoice, and Packing List) causing customs holds or bank letter-of-credit rejections.
- **Fragmented compliance & costing** where tariff classification guesses, missing destination rules, and rough shipping estimates erode margins.
- **Lack of human verification controls** if generic AI tools invent missing trade numbers or alter approved commercial terms.

ExportMate AI enforces **human-in-the-loop governance**: AI suggests and explains, while authorized team members review, edit, approve, and lock official records.

---

## 3. Who Uses the Application

Access is governed per company via Role-Based Access Control (`Membership` roles defined in `backend/src/constants/roles.js`):
1. **Company Owner (`COMPANY_OWNER`)**: Full operational, governance, billing/settings, team membership, and approval authority.
2. **Company Admin (`COMPANY_ADMIN`)**: Manages day-to-day export workflows, team members, templates, and automation integrations.
3. **Exporter / Operator (`EXPORTER`)**: Handles buyers, suppliers, products, enquiries, quotations, orders, and shipments.
4. **Documentation Executive (`DOCUMENTATION_EXECUTIVE`)**: Uploads trade documents, reviews AI-extracted fields, generates PDF drafts, and prepares shipping packs.
5. **Reviewer / Approver (`REVIEWER`)**: Approves quotations, generated documents, HS classifications, validation discrepancy resolutions, and compliance/risk sign-offs.
6. **Platform Super Admin (`SUPER_ADMIN`)**: Platform-level diagnostics/support governance.

---

## 4. What Each Module Does

| Module | Purpose |
|---|---|
| **Authentication & Sessions** | Registration, login, JWT access + rotating refresh tokens stored in browser HttpOnly cookies via Next.js BFF, password reset, email verification, and session revocation. |
| **Company & Team Governance** | Multi-company onboarding, company identifiers (IEC, Tax ID, Registration/EORI), default currency/Incoterm, member invitations, and RBAC permission enforcement. |
| **Buyers & Suppliers** | Importer and vendor directories with duplicate-identity guards, country/status filtering, and soft deletion. |
| **Products Catalog** | Export SKU specifications, weight/dimensions, packaging metadata, candidate HS suggestions kept separate from verified HS classifications (`VERIFIED`). |
| **Enquiries & Quotations** | Capture buyer requests, prepare multi-line quotations with server-side `Decimal.js` pricing, approval transitions, and 1-click conversion into Orders. |
| **Orders & Shipments** | Purchase order tracking, order confirmation, order-to-shipment conversion, carrier/port routing, and step-by-step shipment milestones. |
| **Document Vault & Versioning** | Private upload-intent workflow, SHA-256 verification, immutable version history (`DocumentVersion`), signed downloads, and buyer/order/shipment entity linking. |
| **AI Document Processing** | OCR text ingestion + schema-validated extraction (`Purchase Order`, `Commercial Invoice`, `Packing List`, `Proforma Invoice`, `Certificate of Origin`) with page/evidence citations and accept/edit/reject human review. |
| **Document Generation Engine** | HTML-to-PDF drafts (`Proforma Invoice`, `Commercial Invoice`, `Packing List`, and watermarked `Certificate of Origin — DRAFT`) built strictly from verified sources. |
| **Cross-Document Validation** | Deterministic JavaScript comparison engine checking PO vs. PI, PO vs. CI, PI vs. CI, CI vs. PL, CI vs. COO Draft, Order vs. Shipment, and PL vs. Shipment without using an LLM as numeric authority. |
| **Export Intelligence** | HS code reference matching & recommendations, destination country compliance rules, `Decimal.js` export costing & FX calculations, market research comparisons, risk scoring, and grounded AI Export Copilot. |
| **Automation & Integrations** | Event-driven workflows, reminders, in-app/email notifications, communication templates, OAuth/logistics provider adapters, signed webhooks, and audit trail logging. |

---

## 5. Complete User Journey (Registration to Shipment Completion)

1. **Public Discovery (`/`) → Sign Up (`/register`) or Login (`/login`)**: Visitor learns the product flow, registers, or explores a seeded demo workspace.
2. **Company Workspace Creation (`/company`)**: User creates their company (`Company` + `COMPANY_OWNER` `Membership`) and configures currency, Incoterm, and tax/IEC identifiers.
3. **Master Data Setup (`/buyers`, `/suppliers`, `/products`)**: Team adds international buyers, domestic suppliers, and product catalogs (storing candidate vs. verified HS codes).
4. **Sales Cycle (`/enquiries` → `/quotations`)**: Operator logs buyer enquiry, generates versioned quotation (`Decimal.js`), Reviewer approves it, and user converts it to an Order.
5. **Order Confirmation & Logistics (`/orders` → `/shipments`)**: Operator confirms the Order, links buyer PO, creates a Shipment with ports/mode/carrier, and updates logistics milestones.
6. **Document Upload & AI Review (`/documents`)**: User uploads Buyer PO / Packing List PDFs through private upload-intent, triggers AI processing (`ai-service`), reviews extracted fields with page evidence, edits/approves fields, and locks approved data.
7. **Commercial PDF Drafting (`/document-generation`)**: System resolves approved business records + approved extraction fields into A4 Proforma Invoice, Commercial Invoice, Packing List, and watermarked Draft COO PDFs.
8. **Cross-Document Validation (`/validations`)**: Deterministic engine compares PO, Invoice, Packing List, Order, and Shipment; flags Critical/High discrepancies for human resolution (`CORRECTED`, `ACCEPTED_DIFFERENCE`, `WAIVED`).
9. **Intelligence & Copilot (`/intelligence`, `/ai-assistant`)**: User checks destination compliance requirements, calculates FOB/CIF margins, runs shipment risk checks, and asks grounded questions via the AI Copilot.
10. **Automation & Governance (`/automation`, `/audit-logs`)**: Team monitors alerts, schedules reminders, reviews audit history, and marks shipments `DELIVERED` / `COMPLETED`.

---

## 6. System Architecture Diagram

```mermaid
flowchart TB
    Browser["User Browser (Next.js Client Components, Framer Motion, Recharts, Leaflet)"]
    NextBFF["Next.js App Router BFF (:3000)<br/>/api/auth/* & /api/proxy/[...path]<br/>HttpOnly Cookies + CSRF Origin Guard"]
    NodeAPI["Node.js + Express Backend (:5000)<br/>Auth, RBAC, Tenant Isolation, Validation,<br/>Decimal Pricing, PDF Engine, Orchestration"]
    Mongo[(MongoDB / Atlas<br/>exportmate_dev<br/>57+ Collections)]
    Storage["Storage Provider<br/>(Local Private Disk or AWS S3 / R2)"]
    Redis[(Redis + BullMQ<br/>Optional Async Queue)]
    Worker["Node Background Worker<br/>(src/worker.js)"]
    FastAPI["Python FastAPI AI Service (:8001)<br/>Private Internal HTTP Token Auth<br/>OCR Abstraction + Structured AI"]
    ExtProviders["External Cloud Providers<br/>(OpenAI, Azure Doc AI / Google Doc AI,<br/>Resend, OAuth Email, Carriers, FX)"]

    Browser <-->|"Same-Origin JSON / Cookies"| NextBFF
    NextBFF <-->|"Bearer JWT + x-company-id"| NodeAPI
    NodeAPI <--> Mongo
    NodeAPI <--> Storage
    NodeAPI -.->|"When REDIS_URL configured"| Redis
    Redis -.-> Worker
    Worker <--> Mongo
    NodeAPI <-->|"x-internal-service-token"| FastAPI
    FastAPI -.->|"When credentials configured"| ExtProviders
    NodeAPI -.->|"When provider keys configured"| ExtProviders
```

---

## 7. Complete Business Workflow Diagram

```mermaid
flowchart LR
    Register["Register / Sign In"] --> Company["Create Company Workspace"]
    Company --> Master["Buyers, Suppliers & Products"]
    Master --> Enquiry["Enquiry Created"]
    Enquiry --> Quotation["Quotation Drafted & Approved"]
    Quotation --> Order["Order Confirmed (PO Linked)"]
    Order --> Shipment["Shipment Scheduled & Tracked"]
    Shipment --> Upload["Document Upload (SHA-256)"]
    Upload --> AIExtract["OCR + AI Extraction"]
    AIExtract --> HumanReview["Human Field Review & Approval"]
    HumanReview --> Generate["PDF Generation (PI, CI, PL, Draft COO)"]
    Generate --> Validate["Cross-Document Validation Engine"]
    Validate -->|"Discrepancy Found"| Resolve["Human Resolution & Re-Validation"]
    Resolve --> Dispatch["Shipment Dispatched & Delivered"]
    Validate -->|"Passed"| Dispatch
```

---

## 8. Frontend Architecture (`frontend/`)

- **Framework**: Next.js 14 App Router (`src/app/`), **JavaScript & JSX only** (no TypeScript).
- **Security Proxy (BFF)**:
  - `src/app/api/auth/*` (`login`, `register`, `session`, `company`, `logout`, `logout-all`) exchanges credentials with Express and stores `em_access`, `em_refresh`, and `em_company_id` in **HttpOnly, SameSite=Lax** cookies (`src/lib/serverAuth.js`).
  - `src/app/api/proxy/[...path]/route.js` checks CSRF origin headers, automatically attaches `Authorization: Bearer ...` and `x-company-id`, silently rotates expired access tokens using the refresh cookie, and streams JSON or binary PDF downloads without ever exposing JWTs, database URIs, or internal AI service tokens to browser JavaScript.
- **State & Client Utilities**: `AuthContext.jsx` (session + RBAC `can(permission)` helper), `ToastContext.jsx`, `apiClient.js`, `demoWorkspace.js`, `format.js`.
- **UI & Visualization Libraries**: Tailwind CSS (`#082B4C` Navy, `#08B6A5` Teal, `#F5F8FA` Canvas), Lucide React icons, Recharts (Area/Pie analytics), Leaflet + OpenStreetMap (`TradeRouteMap.jsx`), and Framer Motion (`11.18.2`).

---

## 9. Backend Architecture (`backend/`)

- **Modular MVC + Repository + Service Layers**:
  - `src/routes/` -> `src/validators/` (Zod strict schemas) -> `src/middleware/` (`authenticate`, `resolveTenantContext`, `authorize`/`requirePermissions`, `rateLimiter`, `sanitize`) -> `src/controllers/` -> `src/services/` -> `src/repositories/` -> `src/models/`.
- **Background Jobs (`src/worker.js` + `src/queues/`)**: When `REDIS_URL` is set, BullMQ handles asynchronous AI extraction, validation runs, email notifications, and reminders; when Redis is unconfigured, supported flows fall back to synchronous execution cleanly.
- **Security**: Helmet headers, strict CORS origin checking, bcrypt password hashing, JWT rotation & reuse revocation, SSRF DNS/private-IP guards for external webhooks/integrations (`safeExternalFetch.js`), and mandatory company-level query scoping (`companyId`).

---

## 10. AI Microservice Architecture (`ai-service/`)

- **FastAPI Internal Service (`app/main.py` & `app/api/routes/internal.py`)**:
  - Secured via `x-internal-service-token` (`app/core/security.py`); never exposed directly to browsers.
  - **Document Extraction Pipeline**: Fetches authorized file -> preprocesses -> routes through OCR provider factory (`local_ocr.py`, `azure_document_intelligence.py`, or `google_documentai.py`) -> runs structured extraction (`openai_extractor.py` or deterministic fallback) -> computes confidence + page evidence -> detects missing fields.
  - **Intelligence Services (`export_intelligence_service.py`)**: HS candidate ranking (bounded strictly to supplied `referenceCandidates`—never invents tariff codes), market summary synthesis, email intent classification, and grounded assistant responses using `<UNTRUSTED_DATA>` / `<UNTRUSTED_QUESTION>` prompt-injection delimiters.

---

## 11. Database Structure & Key Relationships (MongoDB + Mongoose)

- Core governance: `users` ← `memberships` → `companies`, `sessions`, `audit_logs`, `counters`.
- Trade operations (every record scoped by `companyId`): `buyers`, `suppliers`, `products` → `enquiries` → `quotations` → `orders` → `shipments` → `shipment_milestones`.
- Document lifecycle: `documents` → `document_versions` → `document_processings` (stores raw extraction separately from human-reviewed/approved values) → `generated_documents`.
- Validation & Intelligence: `validation_runs` → `validation_findings`, `hs_code_recommendations` / `hs_code_references` / `hs_code_reviews`, `compliance_assessments` / `compliance_requirements` / `country_profiles`, `export_cost_estimates`, `exchange_rate_records`, `market_intelligence_reports`, `risk_assessments` / `risk_findings`, `assistant_conversations`.
- Automation: `workflows` / `workflow_executions`, `notifications`, `notification_preferences`, `reminders`, `email_connections` / `email_messages`, `shipment_trackings`, `webhook_endpoints` / `webhook_deliveries`.

---

## 12. Authentication, Company Management & API Communication

- **Login / Refresh Flow**: Browser posts `{ email, password }` to Next.js `/api/auth/login` -> Next.js forwards to Express `/api/v1/auth/login` -> Express returns JWT pair -> Next.js queries `/auth/me` and `/companies/:id`, attaches permissions, sets HttpOnly cookies, and never returns tokens to browser JS.
- **Multi-Company Switching**: Users can belong to multiple companies (`Membership`). Switching workspaces calls `/api/auth/company`, updating `em_company_id` cookie and reloading company-scoped permissions (`ROLE_PERMISSIONS`).

---

## 13. Document Upload & Storage Flow

1. Client calls `POST /api/proxy/documents/upload-intent` with filename, MIME type, byte size, category, and linked entity (`ORDER`, `SHIPMENT`, `BUYER`, etc.).
2. Node validates permissions, entity company ownership, and file constraints; creates `Document` (`UPLOAD_PENDING`) with a backend-generated storage key (`companies/{companyId}/documents/{docId}/versions/{v}/...`).
3. Client uploads binary file via signed URL (direct to S3/R2 in cloud mode, or through BFF proxy to Express local upload handler in dev mode).
4. Client calls `complete-upload`; backend verifies file existence, size, and SHA-256 checksum, then creates an immutable `DocumentVersion`. Note: if malware scanner credentials are absent and `QUARANTINE_UNSCANNED_FILES` is enabled in production, files stay quarantined rather than falsely marked clean.

---

## 14. AI Document Processing Flow

1. User clicks **AI Review** -> **Run AI Processing** (`POST /document-processing/documents/:id/process`).
2. Node checks `companyId` access and dispatches job to `ai-service` with a short-lived signed download URL + internal token.
3. FastAPI runs OCR + structured extraction returning normalized fields (`value`, `confidence`, `page`, `evidenceText`) and missing-field warnings.
4. Node stores extraction results (`PENDING_REVIEW`) **without overwriting** existing Buyers, Products, Orders, or Shipments.
5. Human reviewer inspects source page & evidence, accepts/edits/rejects individual fields, and explicitly approves the extraction batch.

---

## 15. Document Generation Flow

1. User chooses target type (`PROFORMA_INVOICE`, `COMMERCIAL_INVOICE`, `PACKING_LIST`, or `CERTIFICATE_OF_ORIGIN_DRAFT`) and source entity (`ORDER`, `SHIPMENT`, `QUOTATION`).
2. Node `sourceResolver` builds a deterministic snapshot strictly prioritizing approved business records and approved AI extraction records (never unreviewed AI outputs).
3. Financial totals recalculate via `Decimal.js`, missing required data raises explicit warnings, and HTML A4 templates render via Playwright PDF (`CERTIFICATE_OF_ORIGIN_DRAFT` permanently stamped as non-certified draft).

---

## 16. Cross-Document Validation Flow

1. User runs validation (`PRE_SHIPMENT_REVIEW`, `COMMERCIAL_CONSISTENCY`, etc.) on an Order, Shipment, or Quotation.
2. Node `sourceDatasetBuilder` gathers authoritative records + approved extraction snapshots and runs deterministic rules (`EXACT_MATCH`, `NUMERIC_EQUALITY`, `NUMERIC_TOLERANCE`, `CURRENCY_MATCH`, `CROSS_FIELD_CONSISTENCY`).
3. Conflicts create `ValidationFinding` records (`CRITICAL`, `HIGH`, `MEDIUM`, `LOW`) instead of silently picking a winner.
4. Users resolve findings via human workflow (`CORRECTED`, `ACCEPTED_DIFFERENCE`, `WAIVED`, `REJECTED`) and re-validate; downstream edits mark prior runs `isStale: true`.

---

## 17. Export Intelligence Flow

- **HS Code Assistance**: Matches product attributes against `HSCodeReference` records (`hsCode.provider.js` + FastAPI ranking); human review is mandatory before updating `Product.selectedHsCode` (`VERIFIED`).
- **Country & Compliance**: Uses `CountryProfile` & `ComplianceRequirement` seeded official-source tables (`complianceAndCountry.service.js`).
- **Export Costing**: Calculates landed costs, exporter-borne totals, FX conversion, and margin % deterministically via `Decimal.js` (`costing.service.js`).
- **Risk & Market Research**: Evaluates shipment/country risk factors and compares `TradeStatistic` records when available, flagging `"DATA_NOT_AVAILABLE"` instead of inventing numbers.
- **AI Export Assistant**: Node `_retrieveTenantContext` fetches verified tenant records + official sources + estimates and calls FastAPI `/internal/intelligence/assistant/query`.

---

## 18. Notifications & Automation Flow

- Domain events (e.g., quotation created, validation completed) are evaluated against company `Workflow` rules (`automation/workflow.service.js`).
- Supported automated actions include creating notifications (`NOTIFICATION_CATEGORIES`), scheduling operational `Reminder` items, drafting communications from approved templates, or triggering signed HMAC webhooks (`webhook.service.js`, protected against SSRF).
- Notifications store `isRead`, `priority`, and `deliveryStatus` (`DELIVERED` in-app or `PENDING_PROVIDER` when external email credentials are absent).

---

## 19. External Integrations & Deployment Architecture

| Target Service | Platform | Responsibility |
|---|---|---|
| **Frontend** | Vercel (`frontend/vercel.json`) | Next.js UI + Same-Origin Cookie BFF (`/api/auth`, `/api/proxy`) |
| **Backend API** | Render Web Service (`render.yaml`) | Node.js + Express REST API + Playwright PDF |
| **Background Worker** | Render Worker (`npm run worker`) | BullMQ queue consumer (`src/worker.js`) |
| **AI Microservice** | Render Private Service | Python FastAPI OCR & AI endpoints (internal network only) |
| **Database / Cache / Storage** | MongoDB Atlas / Managed Redis / AWS S3 or R2 | Primary persistence, queues, and private encrypted file objects |

---

## Honest Feature & Integration Reality Matrix

### A. Fully Implemented & Tested Features
- Authentication, JWT rotation, HttpOnly cookie BFF, CSRF origin checks, session management, and company RBAC isolation.
- Company workspace management, Buyers, Suppliers, Products, Enquiries, Quotations (including `Decimal.js` pricing & approval), Orders, Shipments, and Milestones.
- Private document upload-intent, SHA-256 verification, immutable versioning, and signed local/S3 storage interface.
- Cross-document deterministic validation engine, findings resolution, stale-run flagging, and JSON/HTML/PDF validation reports.
- Playwright HTML-to-PDF export document drafting (`Proforma Invoice`, `Commercial Invoice`, `Packing List`, `COO Draft`).
- Deterministic export costing (`Decimal.js`), seeded HS reference search, compliance requirement matching, risk assessment rules, reminders, in-app notifications, workflows, and immutable audit logs.

### B. Implemented with Local / Fallback Behavior (Requires Cloud Keys for Live External AI/OCR)
- **LLM Generative Responses (`OPENAI_API_KEY` not currently set in `ai-service/.env`)**: FastAPI `assistant/query`, `market-research` summaries, email classification, and `hs-codes/recommend` work end-to-end using grounded context synthesis & reference matching (`aiProviderUsed: "grounded_context_synthesis"` / `"reference_matching"`), **not OpenAI GPT**, until `OPENAI_API_KEY` is provided.
- **OCR Scanned Documents (`OCR_PROVIDER=local` currently)**: `local_ocr.py` extracts text from selectable text-based PDFs; scanned image/PDF OCR requires Azure AI Document Intelligence (`AZURE_DOCUMENT_INTELLIGENCE_*`) or Google Document AI (`GOOGLE_DOCUMENT_AI_*`) credentials.
- **Object Storage (`STORAGE_PROVIDER=local` locally)**: S3/Cloudflare R2 presigned client (`@aws-sdk/client-s3`) is implemented cleanly, running on local disk storage until S3/R2 env vars are supplied.
- **Background Queues (`REDIS_URL` unconfigured locally)**: BullMQ worker is implemented in `src/worker.js`; operations currently execute inline/synchronously when Redis is absent.

### C. Unconfigured External Integrations (Gracefully Degraded / Pending Credentials)
- **Outbound Transactional Email (`RESEND_API_KEY` / `EMAIL_FROM` unconfigured)**: Email logs and deferred statuses record cleanly without dispatching live emails.
- **Gmail / Microsoft Outlook OAuth Email Sync**: OAuth URL builder and encrypted token storage are implemented, awaiting `GOOGLE_CLIENT_*` / `MICROSOFT_CLIENT_*` app credentials.
- **Live Carrier Logistics APIs (`project44`, `FourKites`, `MarineTraffic`, `GENERIC_CARRIER_API`)**: Provider adapter and SSRF-safe HTTP client exist, awaiting carrier API subscriptions.
- **Malware Scanning (`MALWARE_SCANNER_PROVIDER` unconfigured)** and **Sentry (`SENTRY_DSN` unconfigured)**.
- **External Live Tariff & Trade Statistics Feeds (`UN Comtrade` / `WCO` / live FX)**: Reference and trade-stat ingestion interfaces use seeded reference datasets (`HSCodeReference`, `CountryProfile`, `ExchangeRateRecord`) rather than live paid customs/FX APIs.

### D. Delivered & Verified Frontend Redesign & AI Copilot Upgrades
- Dedicated public SaaS landing page at `/` (separate from `/dashboard`), sticky navigation, responsive mobile drawer, and governance disclosures.
- Simplified, task-first Dashboard redesign (`Active Orders`, `Active Shipments`, `Pending Documents`, `Pending Actions`, `Needs Attention`, `Quick Actions`, breadcrumbs, progressive `Route Map` toggle).
- Dedicated `/ai-assistant` Export Copilot workspace + expanded tenant context retrieval (`Quotations`, `Documents`, `Validation Findings`, `Pending Tasks`) + contextual AI explanation modals inside `Documents`, `Quotations`, `Orders`, `Shipments`, `Validation Center`, and `Export Intelligence`.
- Subtle Framer Motion transitions across Landing Page, AppShell drawers, Dashboard, Modals, and Toasts honoring `prefers-reduced-motion`, verified across desktop (`1920×1080`, `1440×900`, `1366×768`), tablet (`768×1024`), and mobile (`390×844`, `360×800`, `320×640`).
