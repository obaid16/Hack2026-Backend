import mongoose from 'mongoose';
import { DATA_QUALITY_STATUS, EXCHANGE_RATE_TYPES } from '../constants/intelligence.js';

const exchangeRateRecordSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Company', default: null, index: true },
    baseCurrency: { type: String, required: true, trim: true, uppercase: true, minlength: 3, maxlength: 3 },
    targetCurrency: { type: String, required: true, trim: true, uppercase: true, minlength: 3, maxlength: 3 },
    rate: { type: Number, required: true, min: 0.000001 },
    provider: { type: String, required: true, trim: true },
    rateType: {
      type: String,
      enum: Object.values(EXCHANGE_RATE_TYPES),
      default: EXCHANGE_RATE_TYPES.INDICATIVE
    },
    sourceReference: { type: String, trim: true, default: '' },
    rateTimestamp: { type: Date, required: true },
    expiresAt: { type: Date, default: null },
    verificationStatus: {
      type: String,
      enum: Object.values(DATA_QUALITY_STATUS),
      default: DATA_QUALITY_STATUS.UNVERIFIED_SOURCE
    },
    recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null }
  },
  {
    timestamps: true,
    collection: 'exchange_rate_records',
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      }
    }
  }
);

exchangeRateRecordSchema.index({ companyId: 1, baseCurrency: 1, targetCurrency: 1, rateTimestamp: -1 });

export const ExchangeRateRecord = mongoose.model('ExchangeRateRecord', exchangeRateRecordSchema);
