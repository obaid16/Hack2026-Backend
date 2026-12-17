import mongoose from 'mongoose';

const webhookEndpointSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Company', required: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 160 },
    url: { type: String, required: true, trim: true, maxlength: 500 },
    events: { type: [String], required: true },
    encryptedSecret: { type: String, required: true },
    status: {
      type: String,
      enum: ['ACTIVE', 'DISABLED', 'AUTO_DISABLED_FAILURES'],
      default: 'ACTIVE',
      index: true
    },
    consecutiveFailures: { type: Number, default: 0 },
    lastDeliveredAt: { type: Date, default: null },
    lastFailureReason: { type: String, default: '' },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }
  },
  {
    timestamps: true,
    collection: 'webhook_endpoints',
    toJSON: {
      transform(_doc, ret) {
        delete ret.encryptedSecret;
        delete ret.__v;
        return ret;
      }
    }
  }
);

webhookEndpointSchema.index({ companyId: 1, status: 1 });

export const WebhookEndpoint = mongoose.model('WebhookEndpoint', webhookEndpointSchema);
