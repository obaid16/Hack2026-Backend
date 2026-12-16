import mongoose from 'mongoose';

const trackingEventSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Company', required: true, index: true },
    shipmentTrackingId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ShipmentTracking',
      required: true,
      index: true
    },
    shipmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Shipment', required: true, index: true },
    eventHash: { type: String, required: true },
    eventCode: { type: String, trim: true, default: '' },
    description: { type: String, required: true, trim: true },
    location: { type: String, trim: true, default: '' },
    eventTimeUtc: { type: Date, required: true },
    originalTimezone: { type: String, default: 'UTC' },
    isActual: { type: Boolean, default: true },
    delayDetected: { type: Boolean, default: false },
    milestoneId: { type: mongoose.Schema.Types.ObjectId, ref: 'ShipmentMilestone', default: null },
    rawProviderPayload: { type: mongoose.Schema.Types.Mixed, default: () => ({}) }
  },
  {
    timestamps: true,
    collection: 'tracking_events',
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      }
    }
  }
);

trackingEventSchema.index({ companyId: 1, shipmentTrackingId: 1, eventHash: 1 }, { unique: true });

export const TrackingEvent = mongoose.model('TrackingEvent', trackingEventSchema);
