import mongoose from 'mongoose';

const shipmentTrackingSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Company', required: true, index: true },
    shipmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Shipment', required: true, index: true },
    providerConnectionId: { type: mongoose.Schema.Types.ObjectId, ref: 'LogisticsProviderConnection', default: null },
    provider: { type: String, required: true, trim: true, uppercase: true },
    trackingNumber: { type: String, required: true, trim: true },
    carrierName: { type: String, trim: true, default: '' },
    transportMode: { type: String, trim: true, default: 'SEA' },
    containerNumber: { type: String, trim: true, default: '' },
    bookingReference: { type: String, trim: true, default: '' },
    billOfLadingRef: { type: String, trim: true, default: '' },
    airWaybillRef: { type: String, trim: true, default: '' },
    estimatedDeparture: { type: Date, default: null },
    actualDeparture: { type: Date, default: null },
    estimatedArrival: { type: Date, default: null },
    actualArrival: { type: Date, default: null },
    trackingStatus: { type: String, default: 'REGISTERED', index: true },
    isDelayed: { type: Boolean, default: false, index: true },
    delayHours: { type: Number, default: 0 },
    lastSyncStatus: { type: String, default: 'PENDING' },
    lastSyncedAt: { type: Date, default: null },
    lastSyncError: { type: String, default: '' },
    registeredBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    deletedAt: { type: Date, default: null }
  },
  {
    timestamps: true,
    collection: 'shipment_trackings',
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      }
    }
  }
);

shipmentTrackingSchema.index({ companyId: 1, trackingNumber: 1, provider: 1 });

export const ShipmentTracking = mongoose.model('ShipmentTracking', shipmentTrackingSchema);
