import mongoose from 'mongoose';

const aiUsageLogSchema = new mongoose.Schema(
  {
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: true,
      index: true
    },
    processingId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'DocumentProcessing',
      required: true,
      index: true
    },
    documentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Document',
      required: true
    },
    provider: { type: String, required: true, trim: true, maxlength: 80 },
    model: { type: String, trim: true, maxlength: 120, default: null },
    ocrProvider: { type: String, trim: true, maxlength: 80, default: null },
    inputTokens: { type: Number, min: 0, default: 0 },
    outputTokens: { type: Number, min: 0, default: 0 },
    pagesProcessed: { type: Number, min: 0, default: 0 },
    processingDurationMs: { type: Number, min: 0, default: 0 },
    estimatedCost: { type: Number, min: 0, default: null },
    currency: { type: String, trim: true, uppercase: true, maxlength: 10, default: null },
    costKnown: { type: Boolean, default: false },
    recordedAt: { type: Date, default: Date.now, index: true }
  },
  {
    timestamps: false,
    collection: 'ai_usage_logs',
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      }
    }
  }
);

aiUsageLogSchema.index({ companyId: 1, recordedAt: -1 });

export const AiUsageLog = mongoose.model('AiUsageLog', aiUsageLogSchema);
