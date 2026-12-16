import { env } from '../../config/environment.js';
import { DATA_QUALITY_STATUS } from '../../constants/intelligence.js';
import { TradeStatistic } from '../../models/TradeStatistic.js';
import { safeExternalFetch } from './safeExternalFetch.js';

export class TradeStatisticsProvider {
  async getStatisticsForMarket({ hsCode, originCountryCode = 'WLD', destinationCountryCode, destinationCountryName }) {
    const cleanHs = String(hsCode || '').replace(/[^0-9]/g, '').slice(0, 6);
    const destCode = String(destinationCountryCode || '').trim().toUpperCase();
    const originCode = String(originCountryCode || 'WLD').trim().toUpperCase();

    // Check fresh cached statistics first
    const cached = await TradeStatistic.find({
      hsCode: cleanHs,
      destinationCountryCode: destCode
    })
      .sort({ period: -1 })
      .limit(5)
      .lean()
      .exec();

    if (cached.length > 0) {
      const latest = cached[0];
      const isExpired = latest.expiresAt && new Date(latest.expiresAt).getTime() < Date.now();
      return {
        records: cached,
        cacheHit: true,
        status: isExpired ? DATA_QUALITY_STATUS.EXPIRED : latest.verificationStatus,
        providerKey: latest.providerKey
      };
    }

    // Attempt live UN Comtrade / World Bank configured endpoint (no fabricated fallback!)
    const targetUrl =
      process.env.UN_COMTRADE_API_URL ||
      env.UN_COMTRADE_API_URL ||
      process.env.WORLD_BANK_API_URL ||
      env.WORLD_BANK_API_URL;
    if (!targetUrl) {
      return {
        records: [],
        cacheHit: false,
        status: DATA_QUALITY_STATUS.PROVIDER_UNAVAILABLE,
        providerKey: 'UN_COMTRADE_NOT_CONFIGURED',
        limitation:
          'No live trade statistics API configured (UN_COMTRADE_API_URL / WORLD_BANK_API_URL). Statistics are never fabricated.'
      };
    }

    try {
      const url = `${targetUrl.replace(/\/$/, '')}?cmdCode=${encodeURIComponent(cleanHs)}&reporterCode=${encodeURIComponent(destCode)}&partnerCode=${encodeURIComponent(originCode)}`;
      const headers = env.UN_COMTRADE_SUBSCRIPTION_KEY
        ? { 'Ocp-Apim-Subscription-Key': env.UN_COMTRADE_SUBSCRIPTION_KEY }
        : {};
      const payload = await safeExternalFetch(url, { headers });
      const rows = Array.isArray(payload?.data) ? payload.data : Array.isArray(payload?.records) ? payload.records : [];
      if (rows.length === 0) {
        return {
          records: [],
          cacheHit: false,
          status: DATA_QUALITY_STATUS.DATA_NOT_AVAILABLE,
          providerKey: 'EXTERNAL_TRADE_STATS_API',
          limitation: `No trade statistics returned for HS ${cleanHs} in ${destinationCountryName || destCode}.`
        };
      }

      const now = new Date();
      const savedRows = [];
      for (const row of rows.slice(0, 5)) {
        const period = String(row.period || now.getUTCFullYear() - 1);
        const saved = await TradeStatistic.findOneAndUpdate(
          {
            hsCode: cleanHs,
            originCountryCode: originCode,
            destinationCountryCode: destCode,
            period,
            providerKey: row.providerKey || 'EXTERNAL_TRADE_STATS_API'
          },
          {
            $set: {
              destinationCountryName: destinationCountryName || row.destinationCountryName || destCode,
              importValueUsd: row.importValueUsd ?? row.primaryValue ?? null,
              exportValueUsd: row.exportValueUsd ?? null,
              importVolume: row.importVolume ?? row.netWgt ?? null,
              volumeUnit: row.volumeUnit || (row.netWgt ? 'KG' : ''),
              yoyGrowthPct: row.yoyGrowthPct ?? null,
              applicableTariffRate: row.applicableTariffRate || '',
              tradeAgreements: row.tradeAgreements || [],
              sourceName: row.sourceName || 'Configured Trade Statistics API',
              sourceUrl: targetUrl,
              retrievedAt: now,
              expiresAt: new Date(now.getTime() + 720 * 3600 * 1000),
              verificationStatus: DATA_QUALITY_STATUS.VERIFIED_SOURCE
            }
          },
          { upsert: true, new: true }
        ).lean();
        savedRows.push(saved);
      }

      return {
        records: savedRows,
        cacheHit: false,
        status: DATA_QUALITY_STATUS.VERIFIED_SOURCE,
        providerKey: savedRows[0].providerKey
      };
    } catch (err) {
      return {
        records: [],
        cacheHit: false,
        status: DATA_QUALITY_STATUS.PROVIDER_UNAVAILABLE,
        providerKey: 'EXTERNAL_TRADE_STATS_API',
        limitation: err.message
      };
    }
  }
}

export const tradeStatisticsProvider = new TradeStatisticsProvider();
