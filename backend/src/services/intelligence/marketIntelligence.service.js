import { AUDIT_ACTIONS } from '../../constants/auditActions.js';
import { DATA_QUALITY_STATUS } from '../../constants/intelligence.js';
import { HS_REVIEW_STATUS } from '../../constants/statuses.js';
import { getAiServiceClient } from '../../integrations/ai/aiService.client.js';
import { countryComplianceProvider } from '../../integrations/intelligence/compliance.provider.js';
import { recordProviderUsage } from '../../integrations/intelligence/sourceRegistry.js';
import { tradeStatisticsProvider } from '../../integrations/intelligence/tradeStats.provider.js';
import { MarketIntelligenceReport } from '../../models/MarketIntelligenceReport.js';
import { productRepository } from '../../repositories/product.repository.js';
import { ApiError } from '../../utils/ApiError.js';
import { generateBusinessNumber } from '../../utils/numberGenerator.js';
import { parsePagination } from '../../utils/pagination.js';
import { auditService } from '../audit.service.js';

class MarketIntelligenceService {
  async runMarketResearch({ companyId, userId, payload, requestMeta = {} }) {
    let product = null;
    let hsCode = payload.hsCode || '';

    if (payload.productId) {
      product = await productRepository.findByIdForCompany(payload.productId, companyId);
      if (!product) throw ApiError.notFound('Product not found in this company', 'PRODUCT_NOT_FOUND');
      if (!hsCode) {
        hsCode =
          product.hsCodeReviewStatus === HS_REVIEW_STATUS.VERIFIED && product.selectedHsCode
            ? product.selectedHsCode
            : product.hsCodeCandidates?.[0]?.code || '';
      }
    }

    if (!hsCode) {
      throw ApiError.unprocessable(
        'An HS code (or a product with an HS classification) is required for market statistics lookup',
        'HS_CODE_REQUIRED'
      );
    }

    const comparisons = [];
    const distinctPeriods = new Set();

    for (const dest of payload.destinationCountries) {
      const start = Date.now();
      const countryLookup = await countryComplianceProvider.getByCountry(dest);
      const destCode = countryLookup.country?.countryCode || String(dest).trim().toUpperCase().slice(0, 3);
      const destName = countryLookup.country?.countryName || dest;

      const statsRes = await tradeStatisticsProvider.getStatisticsForMarket({
        hsCode,
        originCountryCode: payload.originCountry || 'WLD',
        destinationCountryCode: destCode,
        destinationCountryName: destName
      });

      await recordProviderUsage({
        companyId,
        userId,
        module: 'MARKET_RESEARCH',
        providerKey: statsRes.providerKey,
        status: statsRes.status,
        cacheHit: statsRes.cacheHit,
        latencyMs: Date.now() - start
      });

      if (statsRes.records.length === 0) {
        comparisons.push({
          destinationCountry: destName,
          destinationCountryCode: destCode,
          importValueUsd: null,
          importVolume: null,
          volumeUnit: '',
          historicalGrowthPct: null,
          relevantPeriod: '',
          source: statsRes.providerKey,
          sourceUrl: '',
          sourceTimestamp: null,
          availableTariffInformation: countryLookup.country?.tariffReferenceUrl
            ? `Refer to ${countryLookup.country.tariffReferenceUrl}`
            : 'Unavailable',
          tradeAgreements: countryLookup.country?.tradeAgreements || [],
          dataCoverage: statsRes.status,
          opportunityIndicator: 'INSUFFICIENT_DATA',
          dataLimitations: [
            statsRes.limitation || 'No external or cached trade statistics available for this country/HS combination.'
          ]
        });
        continue;
      }

      const latest = statsRes.records[0];
      distinctPeriods.add(latest.period);

      const limitations = [];
      if (statsRes.status === DATA_QUALITY_STATUS.EXPIRED) {
        limitations.push(`Cached statistics for ${destName} (${latest.period}) have exceeded cache freshness TTL.`);
      }
      if (statsRes.records.length < 2) {
        limitations.push('Single reporting period retrieved; multi-year trend requires additional historical series.');
      }

      let indicator = 'MODERATE_EVIDENCE';
      if (latest.yoyGrowthPct !== null && latest.yoyGrowthPct >= 5 && (latest.importValueUsd || 0) > 0) {
        indicator = 'POSITIVE_HISTORICAL_TREND';
      } else if (latest.yoyGrowthPct !== null && latest.yoyGrowthPct < 0) {
        indicator = 'CONTRACTING_RECENT_PERIOD';
      }

      comparisons.push({
        destinationCountry: destName,
        destinationCountryCode: destCode,
        importValueUsd: latest.importValueUsd,
        importVolume: latest.importVolume,
        volumeUnit: latest.volumeUnit || '',
        historicalGrowthPct: latest.yoyGrowthPct,
        relevantPeriod: latest.period,
        source: latest.sourceName,
        sourceUrl: latest.sourceUrl || '',
        sourceTimestamp: latest.retrievedAt,
        availableTariffInformation:
          latest.applicableTariffRate ||
          countryLookup.country?.tariffReferenceUrl ||
          'Confirm in destination tariff schedule',
        tradeAgreements:
          latest.tradeAgreements?.length > 0
            ? latest.tradeAgreements
            : countryLookup.country?.tradeAgreements || [],
        dataCoverage: statsRes.status,
        opportunityIndicator: indicator,
        dataLimitations: limitations
      });
    }

    const periodMismatchDetected = distinctPeriods.size > 1;

    const aiSummaryRes = await getAiServiceClient().summarizeMarket({
      productName: product?.productName || '',
      hsCode,
      originCountry: payload.originCountry || '',
      comparisons: comparisons.map((c) => ({
        destinationCountry: c.destinationCountry,
        destinationCountryCode: c.destinationCountryCode,
        importValueUsd: c.importValueUsd,
        importVolume: c.importVolume,
        volumeUnit: c.volumeUnit,
        historicalGrowthPct: c.historicalGrowthPct,
        relevantPeriod: c.relevantPeriod,
        source: c.source,
        dataCoverage: c.dataCoverage
      })),
      periodMismatchDetected
    });

    const fallbackText = comparisons.some((c) => c.importValueUsd !== null)
      ? `Retrieved trade statistics across ${comparisons.filter((c) => c.importValueUsd !== null).length} of ${comparisons.length} target market(s).${periodMismatchDetected ? ' Note: reporting periods differ across countries.' : ''}`
      : 'Trade statistics were unavailable from configured external/cached sources; review limitations per country.';

    const reportNumber = await generateBusinessNumber({ companyId, prefix: 'MKT' });

    const report = await MarketIntelligenceReport.create({
      companyId,
      reportNumber,
      productId: product?._id || null,
      hsCode,
      originCountry: payload.originCountry || product?.countryOfOrigin || '',
      destinationCountries: payload.destinationCountries,
      comparisons,
      periodMismatchDetected,
      aiInterpretation: {
        summary: aiSummaryRes.available && aiSummaryRes.data?.summary ? aiSummaryRes.data.summary : fallbackText,
        isAiInterpretation: true,
        providerStatus: aiSummaryRes.available ? aiSummaryRes.data?.aiProviderUsed || 'AVAILABLE' : aiSummaryRes.status
      },
      status: 'COMPLETED',
      requestedBy: userId
    });

    await auditService.record({
      companyId,
      userId,
      action: AUDIT_ACTIONS.MARKET_RESEARCH_CREATED,
      resourceType: 'MarketIntelligenceReport',
      resourceId: report._id,
      metadata: {
        ...requestMeta,
        reportNumber,
        hsCode,
        countryCount: payload.destinationCountries.length
      }
    });

    return report;
  }

  async listReports({ companyId, query }) {
    const { page, limit } = parsePagination(query);
    const filter = { companyId };
    if (query.hsCode) filter.hsCode = query.hsCode;

    const skip = (page - 1) * limit;
    const [items, total] = await Promise.all([
      MarketIntelligenceReport.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).exec(),
      MarketIntelligenceReport.countDocuments(filter).exec()
    ]);

    return {
      items,
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 }
    };
  }

  async getReportById({ companyId, reportId }) {
    const doc = await MarketIntelligenceReport.findOne({ _id: reportId, companyId }).exec();
    if (!doc) throw ApiError.notFound('Market intelligence report not found', 'MARKET_REPORT_NOT_FOUND');
    return doc;
  }
}

export const marketIntelligenceService = new MarketIntelligenceService();
