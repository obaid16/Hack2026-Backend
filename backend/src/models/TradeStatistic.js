import mongoose from 'mongoose';
import { DATA_QUALITY_STATUS } from '../constants/intelligence.js';

const tradeStatisticSchema = new mongoose.Schema(
  {
    hsCode: { type: String, required: true, trim: true, index: true },
    originCountryCode: { type: String, trim: true, uppercase: true, default: 'WLD' },
    destinationCountryCode: { type: String, required: true, trim: true, uppercase: true, index: true },
    destinationCountryName: { type: String, required: true, trim: true },
    period: { type: String, required: true, trim: true, index: true },
    importValueUsd: { type: Number, default: null },
    exportValueUsd: { type: Number, default: null },
    importVolume: { type: Number, default: null },
    volumeUnit: { type: String, trim: true, default: '' },
    yoyGrowthPct: { type: Number, default: null },
    topTradingPartners: { type: [String], default: [] },
    applicableTariffRate: { type: String, default: '' },
    tradeAgreements: { type: [String], default: [] },
    providerKey: { type: String, required: true, trim: true, uppercase: true },
    sourceName: { type: String, required: true, trim: true },
    sourceUrl: { type: String, trim: true, default: '' },
    retrievedAt: { type: Date, default: Date.now },
    expiresAt: { type: Date, default: null },
    verificationStatus: {
      type: String,
      enum: Object.values(DATA_QUALITY_STATUS),
      default: DATA_QUALITY_STATUS.VERIFIED_SOURCE
    }
  },
  {
    timestamps: true,
    collection: 'trade_statistics',
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      }
    }
  }
);

tradeStatisticSchema.index(
  { hsCode: 1, originCountryCode: 1, destinationCountryCode: 1, period: 1, providerKey: 1 },
  { unique: true }
);

export const TradeStatistic = mongoose.model('TradeStatistic', tradeStatisticSchema);
