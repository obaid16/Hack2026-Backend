import mongoose from 'mongoose';

const intelligenceUsageLogSchema = new mongoose.Schema(
  {
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: true,
      index: true
    },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    module: { type: String, required: true, trim: true, uppercase: true, index: true },
    providerKey: { type: String, required: true, trim: true, uppercase: true, index: true },
    status: { type: String, required: true, trim: true },
    cacheHit: { type: Boolean, default: false },
    latencyMs: { type: Number, min: 0, default: 0 },
    errorCode: { type: String, default: null },
    recordedAt: { type: Date, default: Date.now, index: true }
  },
  {
    timestamps: false,
    collection: 'intelligence_usage_logs',
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      }
    }
  }
);

intelligenceUsageLogSchema.index({ companyId: 1, module: 1, recordedAt: -1 });

export const IntelligenceUsageLog = mongoose.model('IntelligenceUsageLog', intelligenceUsageLogSchema);
