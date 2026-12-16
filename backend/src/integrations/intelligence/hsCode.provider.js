import { env } from '../../config/environment.js';
import { DATA_QUALITY_STATUS } from '../../constants/intelligence.js';
import { HSCodeReference } from '../../models/HSCodeReference.js';
import { safeExternalFetch } from './safeExternalFetch.js';
import { ensureBaselineIntelligenceSeeded } from './sourceRegistry.js';

export class HSCodeProvider {
  getMetadata() {
    return {
      providerKey: env.HS_TARIFF_API_URL ? 'EXTERNAL_TARIFF_API' : 'WCO_REFERENCE_CATALOG',
      externalApiConfigured: Boolean(env.HS_TARIFF_API_URL),
      nomenclatureVersion: 'HS 2022'
    };
  }

  async search({ query, jurisdiction = null, limit = 10 }) {
    await ensureBaselineIntelligenceSeeded(env.COUNTRY_CACHE_TTL_HOURS);
    const trimmed = String(query || '').trim();
    if (!trimmed) {
      return { results: [], providerStatus: DATA_QUALITY_STATUS.DATA_NOT_AVAILABLE };
    }

    const tokens = trimmed
      .toLowerCase()
      .split(/\s+/)
      .filter((t) => t.length >= 2);

    const filter = {};
    if (jurisdiction) {
      filter.jurisdiction = String(jurisdiction).toUpperCase();
    }

    const regexes = tokens.map((t) => new RegExp(t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'));
    if (regexes.length > 0) {
      filter.$or = [
        { hsCode: { $in: regexes } },
        { description: { $in: regexes } },
        { keywords: { $in: tokens } }
      ];
    }

    const dbMatches = await HSCodeReference.find(filter).limit(limit).lean().exec();

    // Optionally enrich from configured public tariff API (e.g. UK Trade Tariff / USITC)
    let externalStatus = env.HS_TARIFF_API_URL ? 'AVAILABLE' : 'PENDING_EXTERNAL_API_CONFIG';
    const externalResults = [];
    if (env.HS_TARIFF_API_URL) {
      try {
        const url = `${env.HS_TARIFF_API_URL.replace(/\/$/, '')}?q=${encodeURIComponent(trimmed)}`;
        const payload = await safeExternalFetch(url);
        const items = Array.isArray(payload?.results) ? payload.results : Array.isArray(payload) ? payload : [];
        for (const item of items.slice(0, limit)) {
          if (item?.hsCode || item?.code || item?.goods_nomenclature_item_id) {
            const code = String(item.hsCode || item.code || item.goods_nomenclature_item_id).trim();
            externalResults.push({
              hsCode: code,
              description: String(item.description || item.title || '').trim(),
              nomenclatureVersion: item.nomenclatureVersion || 'NATIONAL_TARIFF',
              jurisdiction: item.jurisdiction || (jurisdiction ? String(jurisdiction).toUpperCase() : 'EXTERNAL'),
              isNationalTariffExtension: code.length > 6,
              classificationNotes: item.notes || '',
              sourceName: item.sourceName || 'Configured National Tariff API',
              sourceUrl: env.HS_TARIFF_API_URL,
              publicationDate: item.publicationDate ? new Date(item.publicationDate) : null,
              verificationStatus: DATA_QUALITY_STATUS.VERIFIED_SOURCE
            });
          }
        }
      } catch {
        externalStatus = DATA_QUALITY_STATUS.PROVIDER_UNAVAILABLE;
      }
    }

    const combined = [...externalResults, ...dbMatches];
    return {
      results: combined.slice(0, limit),
      providerStatus:
        combined.length > 0
          ? DATA_QUALITY_STATUS.VERIFIED_SOURCE
          : externalStatus === DATA_QUALITY_STATUS.PROVIDER_UNAVAILABLE
            ? DATA_QUALITY_STATUS.PROVIDER_UNAVAILABLE
            : DATA_QUALITY_STATUS.DATA_NOT_AVAILABLE,
      externalStatus
    };
  }

  async getByCode(code) {
    await ensureBaselineIntelligenceSeeded(env.COUNTRY_CACHE_TTL_HOURS);
    const cleaned = String(code || '').replace(/[^0-9]/g, '');
    if (!cleaned) return null;
    return HSCodeReference.findOne({
      $or: [{ hsCode: cleaned }, { headingCode: cleaned.slice(0, 4) }]
    })
      .lean()
      .exec();
  }
}

export const hsCodeProvider = new HSCodeProvider();
