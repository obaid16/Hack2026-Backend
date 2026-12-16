# ExportMate AI – Phase 7 Architecture: Export Intelligence, HS Code Assistance, Trade Compliance & Market Insights

## 1. Objective & Architectural Principles

Phase 7 transforms ExportMate AI into a decision-support copilot across seven modular capabilities mounted under `/api/v1/intelligence`:
1. HS Code Recommendation Assistant
2. Export Compliance Intelligence
3. Destination Country Requirements
4. Export Costing & Landed Cost Calculator
5. International Market Intelligence
6. Export Risk Assessment
7. AI Export Intelligence Assistant

### Core Guardrails
- **No Fabricated Facts**: Never invent HS codes, tariffs, FX rates, compliance restrictions, or market trade volumes. When external sources/credentials are absent, surface explicit statuses (`PROVIDER_UNAVAILABLE`, `DATA_NOT_AVAILABLE`, `STALE`, `EXPIRED`).
- **No Official Legal Claims**: Never present ExportMate outputs as official customs classifications, guaranteed compliance, or guaranteed market profitability.
- **Deterministic Financial Math**: All costing, Incoterm exporter/importer allocation, currency conversions, margins, and landed-cost estimates use `decimal.js` inside Node.js.
- **Tenant Isolation & Verification Boundaries**: Only authorized company-scoped records and human-approved AI extractions feed assessments and assistant retrieval; `Product.selectedHsCode` is never overwritten without explicit `INTELLIGENCE_HS_REVIEW` authorization.

---

## 2. Database Models (`backend/src/models/`)

1. **`IntelligenceSource` (`intelligence_sources`)**: Centralized external data source registry tracking `providerKey`, `sourceName`, `sourceUrl`, `jurisdiction`, `dataPeriod`, `publicationDate`, `effectiveDate`, `retrievedAt`, `expiresAt`, `dataVersion`, `verificationStatus`.
2. **`IntelligenceUsageLog` (`intelligence_usage_logs`)**: Tracks external provider & AI calls (`companyId`, `module`, `providerKey`, `status`, `latencyMs`, `cacheHit`, `errorCode`).
3. **`HSCodeReference` (`hs_code_references`)**: Stores curated/cached WCO HS / national tariff reference headings (`hsCode`, `nomenclatureVersion`, `jurisdiction`, `chapter`, `description`, `notes`, `sourceId`, `sourceUrl`, `publicationDate`, `verificationStatus`).
4. **`HSCodeRecommendation` (`hs_code_recommendations`)** & **`HSCodeReview` (`hs_code_reviews`)**: Preserves AI + reference candidate recommendations, supporting product characteristics, uncertainty warnings, and immutable human review decisions (plus optional authorized update to `Product`).
5. **`CountryProfile` (`country_profiles`)** & **`ComplianceRequirement` (`compliance_requirements`)**: Stores country customs portals, trade agreements, requirements, freshness timestamps (`retrievedAt`, `expiresAt`), and official source attribution.
6. **`ComplianceAssessment` (`compliance_assessments`)**: Company-scoped requirement evaluations (`APPLICABLE | POTENTIALLY_APPLICABLE | NOT_APPLICABLE | REQUIRES_REVIEW | SOURCE_UNAVAILABLE | OUTDATED_INFORMATION`) with missing-info notices.
7. **`ExchangeRateRecord` (`exchange_rate_records`)**: FX records distinguishing `INDICATIVE` vs `TRANSACTION_MANUAL`, rate timestamps, staleness cutoffs, and provider attribution.
8. **`ExportCostEstimate` (`export_cost_estimates`)**: Versioned, reproducible cost sheets (`EST-YYYY-00001`, `parentEstimateId`) with itemized exporter/importer cost allocation under Incoterms 2020, FX snapshots, unit costs, landed costs, margins, assumptions, and excluded costs.
9. **`TradeStatistic` (`trade_statistics`)** & **`MarketIntelligenceReport` (`market_intelligence_reports`)**: Normalized trade statistics (`period`, `originCountry`, `destinationCountry`, `hsCode`, `importValue`, `importVolume`, `growthPct`) and multi-country comparison reports separating verified statistics from AI interpretation.
10. **`RiskAssessment` (`risk_assessments`)** & **`RiskFinding` (`risk_findings`)**: Deterministic risk assessments across 10 categories with severity (`CRITICAL | HIGH | MEDIUM | LOW | INFORMATIONAL`), evidence links, owner assignment, and non-destructive resolution (`OPEN | UNDER_REVIEW | RESOLVED | ACCEPTED_RISK | REOPENED`).
11. **`AssistantConversation` (`assistant_conversations`)**: Company- and user-scoped Q&A threads storing source-attributed responses distinguishing verified facts, official sources, estimates, AI suggestions, and missing info.

---

## 3. External Provider Architecture & Security

All external calls run through `backend/src/integrations/intelligence/` (`safeExternalFetch.js` + module-specific adapters):
- **SSRF & Domain Allowlisting**: Validates URLs against `INTELLIGENCE_ALLOWED_DOMAINS`, permits HTTPS only in production, and blocks private/loopback IP ranges unless explicitly running local dev/test mocks.
- **Resilience**: Enforces configurable HTTP timeouts (`INTELLIGENCE_HTTP_TIMEOUT_MS`), bounded payload sizes, retries with backoff on transient 5xx/timeouts, and structured error normalization.
- **Caching & Freshness**: Cached `CountryProfile`, `ExchangeRateRecord`, and `TradeStatistic` entries carry `retrievedAt` and `expiresAt`; stale/expired records are visibly marked `STALE`/`EXPIRED` and never silently represented as fresh.

---

## 4. Background Jobs, RBAC & Audit Logging

- **Jobs (`src/jobs/intelligence.jobs.js`)**: Reuses `queueManager.js` (BullMQ when `REDIS_URL` is configured, async in-process fallback locally) for async HS recommendation, compliance assessment, market research, and risk assessment jobs with idempotency keys.
- **RBAC (`src/constants/roles.js`)**: Adds `INTELLIGENCE_HS_VIEW`, `INTELLIGENCE_HS_RECOMMEND`, `INTELLIGENCE_HS_REVIEW`, `INTELLIGENCE_COMPLIANCE_VIEW`, `INTELLIGENCE_COMPLIANCE_ASSESS`, `INTELLIGENCE_COST_VIEW`, `INTELLIGENCE_COST_CREATE`, `INTELLIGENCE_COST_UPDATE`, `INTELLIGENCE_MARKET_VIEW`, `INTELLIGENCE_MARKET_RESEARCH`, `INTELLIGENCE_RISK_VIEW`, `INTELLIGENCE_RISK_CREATE`, `INTELLIGENCE_RISK_RESOLVE`, `INTELLIGENCE_ASSISTANT_USE`.
- **Audit (`src/constants/auditActions.js`)**: Records `HS_CODE_*`, `COMPLIANCE_*`, `COST_ESTIMATE_*`, `MARKET_RESEARCH_CREATED`, `RISK_*`, and `INTELLIGENCE_ASSISTANT_QUERY`.
