# ExportMate AI — Phase 9 End-to-End Acceptance Report
**Date:** 2026-12-14  
**Test Suite:** [phase9-hardening-and-e2e.test.js](file:///c:/Users/USER/Desktop/ExportMate/backend/tests/integration/phase9-hardening-and-e2e.test.js)

---

## 1. Acceptance Scenarios Executed

| Scenario | Verified Flow | Provider Mode | Result |
| --- | --- | --- | --- |
| **Phase 9 Hardening** | `/health/live`, `/health/ready`, `/health/dependencies`; production `loadEnvironment()` guards (rejecting missing `INTEGRATION_ENCRYPTION_KEY` & wildcard `CORS_ORIGIN`); AES-256-GCM key rotation (`v2:` + `INTEGRATION_ENCRYPTION_KEY_PREVIOUS`); DNS-rebinding SSRF rejection; 5-strike per-account login lockout (`429 ACCOUNT_LOCKED`) | Live Node/Mongo | **PASSED** |
| **Scenario A — Buyer to Quotation** | Register/login owner + reviewer -> create company -> add Buyer -> add Product -> create Enquiry -> create deterministic `decimal.js` Quotation -> reviewer approval -> external communication send & audit log | Resend mocked (`setCommunicationProviderOverride`) | **PASSED** |
| **Scenario B — Order to Shipment** | Create & confirm Order -> PO comparison (`compare-po`) -> secure upload-intent -> PUT upload -> complete-upload SHA-256 verification -> async AI/OCR processing -> reviewer extraction approval -> generate Commercial Invoice PDF -> async cross-document validation run -> create Shipment -> register & sync Logistics Tracking (`CARRIER` milestone) | PDF/OCR/Logistics mocked overrides (`setPdfRendererOverride`, `setAiServiceClientOverride`, `setLogisticsProviderOverride`) | **PASSED** |
| **Scenario C — Export Intelligence** | HS code recommendation -> reviewer `APPROVED` + apply to Product -> destination compliance assessment (`Norway`) -> deterministic landed export cost estimate -> deterministic risk assessment -> AI Export Assistant grounded query | `recommendHsCodes` + `queryExportAssistant` mocked overrides | **PASSED** |
| **Scenario D — Workflow Automation** | Create declarative `ORDER_CONFIRMED` workflow -> activate -> domain event fired automatically when Order confirmed -> `WorkflowExecution` (`COMPLETED`) -> notification + reminder created -> audit log verified | Live domain event bus + MongoDB | **PASSED** |
| **Scenario E — Security & Isolation** | Cross-company Order & Document reads rejected (`404`); role permissions enforced (`REVIEWER_APPROVER` vs `COMPANY_OWNER`); encrypted credentials & secrets omitted from JSON responses; SSRF blocked | Live Express RBAC & Tenant Middleware | **PASSED** |

---

## 2. Explicit Mock vs. Real Disclosure
- All MongoDB models, transactions/counters, RBAC, tenant isolation, Zod validation, `decimal.js` arithmetic, AES-256-GCM vaulting, and Express domain event dispatch executed **live** against MongoDB.
- External third-party SaaS integrations (Resend email API, project44/carrier REST tracking, OpenAI LLM, Playwright binary override in Scenario B, though real Chromium PDF tests passed in `document-generation.test.js` and `validations.test.js`) used controlled provider overrides because live commercial API keys are not provisioned in this workspace.
