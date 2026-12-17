# ExportMate AI — External Integrations Guide (Phase 8)

## Overview

Phase 8 adds modular integration adapters across email, outbound transactional communications, logistics shipment tracking, webhooks, and external connectors. All stored credentials, OAuth refresh tokens, and webhook signing secrets are encrypted at rest using AES-256-GCM via `src/utils/cryptoVault.js` (`INTEGRATION_ENCRYPTION_KEY`) and automatically redacted from `.toJSON()` API responses.

---

## 1. Email Providers (`/api/v1/integrations/email`)

| Provider | Auth Mode | Configuration Env Vars | Behaviour When Unconfigured |
| --- | --- | --- | --- |
| `GMAIL` | OAuth 2.0 | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_OAUTH_REDIRECT_URI` | Returns `configured: false` on `/providers`; OAuth callback & sync return `503 EMAIL_OAUTH_NOT_CONFIGURED` unless an override/credential is configured. |
| `MICROSOFT_OUTLOOK` | OAuth 2.0 | `MICROSOFT_CLIENT_ID`, `MICROSOFT_CLIENT_SECRET`, `MICROSOFT_TENANT_ID`, `MICROSOFT_OAUTH_REDIRECT_URI` | Returns `configured: false`; sync/callback return `503 EMAIL_OAUTH_NOT_CONFIGURED`. |
| `RESEND` | API Key (Outbound) | `RESEND_API_KEY`, `EMAIL_FROM` | `ResendEmailProvider.sendMail()` returns `{ sent: false, status: 'pending_integration' }` without fabricating delivery. |

### Security Rules
- **CSRF State Verification**: `connectAccount` stores a SHA-256 hash of OAuth `state`; `handleOAuthCallback` rejects invalid/replayed states with `403 OAUTH_STATE_MISMATCH`.
- **Attachment Validation**: Imported attachments are checked against `EMAIL_MAX_ATTACHMENT_SIZE_MB` and filename/extension allowlists.
- **Enquiry Draft Gate**: `POST /messages/:id/create-enquiry-draft` creates a `NEW` `Enquiry` record for human review. ExportMate never auto-confirms an `Order` from email input.
- **Prompt Injection Defense**: `/internal/classify-email` in `ai-service` wraps untrusted email text cleanly and sanitizes prompt injection patterns before classification.

---

## 2. Logistics Providers (`/api/v1/integrations/logistics`)

Adapters in `src/integrations/automation/logistics.provider.js`:
- `PROJECT44`
- `FOURKITES`
- `MARINETRAFFIC`
- `GENERIC_CARRIER_API` (or env defaults `LOGISTICS_PROVIDER`, `LOGISTICS_PROVIDER_API_KEY`, `LOGISTICS_PROVIDER_URL`)

### Behaviour
- Requires either a configured `LogisticsProviderConnection` or environment API credentials (`LOGISTICS_PROVIDER_API_KEY` + `LOGISTICS_PROVIDER_URL`); otherwise sync returns `503 LOGISTICS_PROVIDER_NOT_CONFIGURED` cleanly.
- Carrier timestamps are normalized to UTC ISO dates.
- Events are deduplicated per `{ companyId, shipmentTrackingId, eventHash }`.
- Confirmed events append `ShipmentMilestone` entries with `source: 'CARRIER'` (preserving existing manual milestones).
- Delayed tracking status emits `shipment.delayed` domain event.

---

## 3. Outbound Webhooks (`/api/v1/integrations/webhooks`)

- **SSRF & Transport**: `validateWebhookUrl()` enforces `https://` and blocks loopback, `10.x.x.x`, `172.16-31.x.x`, `192.168.x.x`, link-local (`169.254.x.x` metadata IPs), and IPv6 private ranges.
- **Signatures**: Every delivery sends `X-ExportMate-Signature: t=<unix_sec>,v1=<hmac_sha256>` computed over `${timestamp}.${payloadJson}` using the rotated secret (replay tolerance 300s).
- **Resilience**: Failed deliveries increment `consecutiveFailures`; at 5 consecutive failures, the endpoint automatically transitions to `AUTO_DISABLED_FAILURES`.

---

## 4. Integration Management (`/api/v1/integrations`)

Provides `/available`, `/`, `/connections`, `/connections/:id/test`, `/connections/:id/sync`, `/connections/:id` disconnect, and `/sync-logs` across `EMAIL`, `LOGISTICS`, `EXCHANGE_RATE`, `ERP`, `ACCOUNTING`, and `CRM`.
