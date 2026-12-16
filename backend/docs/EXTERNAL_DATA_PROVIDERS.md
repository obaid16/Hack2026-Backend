# ExportMate AI – External Data Providers & Licensing Strategy

## 1. Design Strategy

ExportMate AI isolates every external trade, classification, regulatory, market, and FX dependency behind provider interfaces (`backend/src/integrations/intelligence/`) paired with an `IntelligenceSource` provenance record. No controller or business service calls third-party APIs directly.

---

## 2. Evaluated Sources & Integration Model

| Domain | Target Official / Public Sources | Access & Licensing Notes | Backend Provider Adapter | Behaviour When Unconfigured / Unavailable |
|---|---|---|---|---|
| **HS Classification** | WCO HS Nomenclature (2022), USITC HTS API (`hts.usitc.gov`), UK Trade Tariff API (`trade-tariff.service.gov.uk`) | Public headings exist via national tariff APIs; full WCO explanatory notes require WCO publication licensing. National 8–10 digit codes vary by importing country. | `hsCode.provider.js` | Evaluates configured reference API + local `HSCodeReference` table; if unavailable, AI candidates remain strictly `UNVERIFIED` with `PROVIDER_UNAVAILABLE` source note. |
| **Destination Country & Compliance** | National Customs Portals, WTO ePing / TBT-SPS notifications, EU Access2Markets | No single global free compliance API covers all countries uniformly; commercial databases require paid licenses. | `compliance.provider.js` | Evaluates configured regulatory URL + cached `CountryProfile`/`ComplianceRequirement` records; flags `STALE`/`EXPIRED`/`SOURCE_UNAVAILABLE` without inventing rules. |
| **International Market Statistics** | UN Comtrade Public / v1 API (`comtradeapi.un.org`), World Bank Open Data (`api.worldbank.org`), WTO Stats | UN Comtrade preview has strict rate limits; full bulk/v1 calls require a subscription key (`UN_COMTRADE_SUBSCRIPTION_KEY`). ITC Trade Map requires commercial/institutional licensing and must not be scraped. | `tradeStats.provider.js` | Queries configured Comtrade/World Bank endpoint with SSRF domain allowlist + caches in `TradeStatistic`; returns explicit `DATA_NOT_AVAILABLE` / `PROVIDER_UNAVAILABLE` if unconfigured. |
| **Exchange Rates (FX)** | ECB / Frankfurter public FX endpoint (`api.frankfurter.app`) or commercial FX API (`FX_PROVIDER_URL`) | Public central bank feeds provide **indicative** daily rates, not locked bank execution/forward rates. | `exchangeRate.provider.js` | Supports configured FX endpoint + manual `TRANSACTION_MANUAL` / cached `ExchangeRateRecord`; prompts manual FX input when unavailable. |

---

## 3. Data Quality, Freshness & Security Controls

1. **Source Provenance**: Every record preserves `providerKey`, `sourceName`, `sourceUrl`, `publicationDate`, `retrievedAt`, `effectiveDate`, `dataPeriod`, `jurisdiction`, `dataVersion`, and `verificationStatus` (`VERIFIED_SOURCE`, `UNVERIFIED_SOURCE`, `STALE`, `EXPIRED`, `PROVIDER_UNAVAILABLE`, `DATA_NOT_AVAILABLE`).
2. **SSRF Protection**: Outbound fetches pass through `safeExternalFetch.js`, validating against `INTELLIGENCE_ALLOWED_DOMAINS`, blocking private/loopback IP literals, requiring HTTPS in production, enforcing response byte caps, and rejecting arbitrary code/redirects.
3. **No Scraping / No Guessing**: Restricted/licensed sources (e.g., ITC Trade Map, WCO Explanatory Notes) are never scraped or fabricated.
