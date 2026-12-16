import { env } from '../../config/environment.js';
import { DATA_QUALITY_STATUS, EXCHANGE_RATE_TYPES } from '../../constants/intelligence.js';
import { ExchangeRateRecord } from '../../models/ExchangeRateRecord.js';
import { safeExternalFetch } from './safeExternalFetch.js';

export class ExchangeRateProvider {
  async getLatestRate({ companyId = null, baseCurrency, targetCurrency }) {
    const base = String(baseCurrency || '').trim().toUpperCase();
    const target = String(targetCurrency || '').trim().toUpperCase();

    if (base === target) {
      return {
        found: true,
        rate: 1,
        rateType: 'SAME_CURRENCY',
        provider: 'IDENTITY',
        rateTimestamp: new Date(),
        sourceReference: `${base}/${target} (Same currency)`,
        verificationStatus: DATA_QUALITY_STATUS.VERIFIED_SOURCE
      };
    }

    // Check recent cached company/global record first
    const cutoff = new Date(Date.now() - env.FX_CACHE_TTL_HOURS * 3600 * 1000);
    const cached = await ExchangeRateRecord.findOne({
      $or: [{ companyId }, { companyId: null }],
      baseCurrency: base,
      targetCurrency: target,
      rateTimestamp: { $gte: cutoff }
    })
      .sort({ companyId: -1, rateTimestamp: -1 })
      .lean()
      .exec();

    if (cached) {
      return {
        found: true,
        rate: cached.rate,
        rateType: cached.rateType,
        provider: cached.provider,
        rateTimestamp: cached.rateTimestamp,
        sourceReference: cached.sourceReference,
        verificationStatus: cached.verificationStatus,
        cacheHit: true
      };
    }

    const fxUrl = process.env.FX_PROVIDER_URL || env.FX_PROVIDER_URL;
    if (fxUrl) {
      try {
        const url = `${fxUrl.replace(/\/$/, '')}?from=${encodeURIComponent(base)}&to=${encodeURIComponent(target)}`;
        const headers = env.FX_PROVIDER_API_KEY
          ? { Authorization: `Bearer ${env.FX_PROVIDER_API_KEY}` }
          : {};
        const payload = await safeExternalFetch(url, { headers });
        const rateVal = payload?.rates?.[target] ?? payload?.rate;
        if (typeof rateVal === 'number' && rateVal > 0) {
          const now = new Date();
          const saved = await ExchangeRateRecord.create({
            companyId: null,
            baseCurrency: base,
            targetCurrency: target,
            rate: rateVal,
            provider: payload.provider || 'Configured FX Provider',
            rateType: EXCHANGE_RATE_TYPES.INDICATIVE,
            sourceReference: fxUrl,
            rateTimestamp: payload.date ? new Date(payload.date) : now,
            expiresAt: new Date(now.getTime() + env.FX_CACHE_TTL_HOURS * 3600 * 1000),
            verificationStatus: DATA_QUALITY_STATUS.VERIFIED_SOURCE
          });

          return {
            found: true,
            rate: saved.rate,
            rateType: saved.rateType,
            provider: saved.provider,
            rateTimestamp: saved.rateTimestamp,
            sourceReference: saved.sourceReference,
            verificationStatus: saved.verificationStatus,
            cacheHit: false
          };
        }
      } catch {
        return {
          found: false,
          status: DATA_QUALITY_STATUS.PROVIDER_UNAVAILABLE,
          message: `External FX provider unavailable for ${base}/${target}; supply a manual transaction rate.`
        };
      }
    }

    return {
      found: false,
      status: DATA_QUALITY_STATUS.DATA_NOT_AVAILABLE,
      message: `No live exchange rate configured for ${base}/${target}; supply manualExchangeRate explicitly.`
    };
  }
}

export const exchangeRateProvider = new ExchangeRateProvider();
