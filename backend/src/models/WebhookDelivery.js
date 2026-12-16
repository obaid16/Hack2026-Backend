import mongoose from 'mongoose';

const webhookDeliverySchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Company', required: true, index: true },
    webhookEndpointId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'WebhookEndpoint',
      required: true,
      index: true
    },
    webhookEventId: { type: String, required: true, trim: true },
    eventType: { type: String, required: true, trim: true },
    targetUrl: { type: String, required: true },
    status: {
      type: String,
      enum: ['QUEUED', 'DELIVERED', 'FAILED', 'SKIPPED_DISABLED'],
      default: 'QUEUED',
      index: true
    },
    attempts: { type: Number, default: 0 },
    httpStatus: { type: Number, default: null },
    responseSnippet: { type: String, default: '' },
    errorMessage: { type: String, default: '' },
    deliveredAt: { type: Date, default: null }
  },
  {
    timestamps: true,
    collection: 'webhook_deliveries',
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      }
    }
  }
);

webhookDeliverySchema.index(
  { companyId: 1, webhookEndpointId: 1, webhookEventId: 1 },
  { unique: true }
);
webhookDeliverySchema.index({ companyId: 1, webhookEndpointId: 1, createdAt: -1 });

export const WebhookDelivery = mongoose.model('WebhookDelivery', webhookDeliverySchema);
