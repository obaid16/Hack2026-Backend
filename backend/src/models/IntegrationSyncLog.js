import mongoose from 'mongoose';

const integrationSyncLogSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Company', required: true, index: true },
    integrationConnectionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'IntegrationConnection',
      default: null,
      index: true
    },
    category: { type: String, required: true, trim: true, uppercase: true },
    providerKey: { type: String, required: true, trim: true, uppercase: true },
    syncType: { type: String, default: 'MANUAL_SYNC' },
    status: { type: String, enum: ['STARTED', 'COMPLETED', 'PENDING_CREDENTIALS', 'FAILED'], required: true },
    recordsProcessed: { type: Number, default: 0 },
    errorMessage: { type: String, default: '' },
    startedAt: { type: Date, default: Date.now },
    completedAt: { type: Date, default: null },
    triggeredBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null }
  },
  {
    timestamps: true,
    collection: 'integration_sync_logs',
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      }
    }
  }
);

integrationSyncLogSchema.index({ companyId: 1, category: 1, startedAt: -1 });

export const IntegrationSyncLog = mongoose.model('IntegrationSyncLog', integrationSyncLogSchema);
