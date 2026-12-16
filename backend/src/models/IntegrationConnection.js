import mongoose from 'mongoose';

const integrationConnectionSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Company', required: true, index: true },
    category: {
      type: String,
      enum: ['EMAIL', 'LOGISTICS', 'EXCHANGE_RATE', 'ERP', 'ACCOUNTING', 'CRM'],
      required: true,
      index: true
    },
    providerKey: { type: String, required: true, trim: true, uppercase: true, index: true },
    displayName: { type: String, required: true, trim: true },
    settings: { type: mongoose.Schema.Types.Mixed, default: () => ({}) },
    encryptedCredentials: { type: String, default: '' },
    status: {
      type: String,
      enum: ['CONNECTED', 'PENDING_CONFIGURATION', 'DISCONNECTED', 'ERROR'],
      default: 'PENDING_CONFIGURATION',
      index: true
    },
    lastTestedAt: { type: Date, default: null },
    lastSyncedAt: { type: Date, default: null },
    lastError: { type: String, default: '' },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }
  },
  {
    timestamps: true,
    collection: 'integration_connections',
    toJSON: {
      transform(_doc, ret) {
        delete ret.encryptedCredentials;
        delete ret.__v;
        return ret;
      }
    }
  }
);

integrationConnectionSchema.index({ companyId: 1, category: 1, providerKey: 1 }, { unique: true });

export const IntegrationConnection = mongoose.model(
  'IntegrationConnection',
  integrationConnectionSchema
);
