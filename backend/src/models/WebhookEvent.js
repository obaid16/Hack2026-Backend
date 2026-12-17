import mongoose from 'mongoose';

const webhookEventSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Company', required: true, index: true },
    eventId: { type: String, required: true, trim: true },
    eventType: { type: String, required: true, trim: true, index: true },
    resourceType: { type: String, required: true, trim: true },
    resourceId: { type: String, required: true, trim: true },
    eventVersion: { type: String, default: '1.0' },
    payload: { type: mongoose.Schema.Types.Mixed, default: () => ({}) }
  },
  {
    timestamps: true,
    collection: 'webhook_events',
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      }
    }
  }
);

webhookEventSchema.index({ companyId: 1, eventId: 1 }, { unique: true });

export const WebhookEvent = mongoose.model('WebhookEvent', webhookEventSchema);
