import mongoose from 'mongoose';
import { LOGISTICS_PROVIDERS } from '../constants/automation.js';

const logisticsProviderConnectionSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Company', required: true, index: true },
    provider: { type: String, enum: Object.values(LOGISTICS_PROVIDERS), required: true },
    displayName: { type: String, trim: true, default: '' },
    apiEndpointUrl: { type: String, trim: true, default: '' },
    encryptedApiKey: { type: String, default: '' },
    status: {
      type: String,
      enum: ['CONNECTED', 'PENDING_CONFIGURATION', 'DISCONNECTED', 'ERROR'],
      default: 'CONNECTED'
    },
    lastTestedAt: { type: Date, default: null },
    lastError: { type: String, default: '' },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }
  },
  {
    timestamps: true,
    collection: 'logistics_provider_connections',
    toJSON: {
      transform(_doc, ret) {
        delete ret.encryptedApiKey;
        delete ret.__v;
        return ret;
      }
    }
  }
);

logisticsProviderConnectionSchema.index({ companyId: 1, provider: 1 });

export const LogisticsProviderConnection = mongoose.model(
  'LogisticsProviderConnection',
  logisticsProviderConnectionSchema
);
