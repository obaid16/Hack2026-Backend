import mongoose from 'mongoose';
import { SHIPMENT_STATUS } from '../constants/statuses.js';

const partySnapshotSchema = new mongoose.Schema(
  {
    name: { type: String, trim: true, maxlength: 200, default: '' },
    companyName: { type: String, trim: true, maxlength: 200, default: '' },
    address: { type: String, trim: true, maxlength: 500, default: '' },
    country: { type: String, trim: true, maxlength: 100, default: '' },
    taxId: { type: String, trim: true, maxlength: 80, default: '' },
    iecCode: { type: String, trim: true, maxlength: 80, default: '' },
    email: { type: String, trim: true, maxlength: 254, default: '' },
    phone: { type: String, trim: true, maxlength: 40, default: '' }
  },
  { _id: false }
);

const shipmentProductSchema = new mongoose.Schema(
  {
    productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', default: null },
    productName: { type: String, required: true, trim: true, maxlength: 200 },
    sku: { type: String, trim: true, uppercase: true, maxlength: 64, default: '' },
    hsCode: { type: String, trim: true, maxlength: 20, default: '' },
    quantity: { type: Number, required: true, min: 0.0001 },
    unitOfMeasurement: { type: String, trim: true, uppercase: true, maxlength: 30, default: 'UNIT' },
    unitPrice: { type: Number, min: 0, default: 0 },
    netWeight: { type: Number, min: 0, default: null },
    grossWeight: { type: Number, min: 0, default: null }
  },
  { _id: false }
);

const historyEntrySchema = new mongoose.Schema(
  {
    action: { type: String, required: true, trim: true, maxlength: 80 },
    fromStatus: { type: String, default: null },
    toStatus: { type: String, default: null },
    changedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    changedAt: { type: Date, default: Date.now },
    note: { type: String, trim: true, maxlength: 500, default: '' }
  },
  { _id: false }
);

const shipmentSchema = new mongoose.Schema(
  {
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: true,
      index: true
    },
    shipmentNumber: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      maxlength: 40
    },
    orderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Order',
      default: null,
      index: true
    },
    buyerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Buyer',
      required: [true, 'buyerId is required'],
      index: true
    },
    exporterDetails: { type: partySnapshotSchema, default: () => ({}) },
    importerDetails: { type: partySnapshotSchema, default: () => ({}) },
    originCountry: { type: String, required: true, trim: true, maxlength: 100 },
    destinationCountry: { type: String, required: true, trim: true, maxlength: 100 },
    originPort: { type: String, trim: true, maxlength: 120, default: '' },
    destinationPort: { type: String, trim: true, maxlength: 120, default: '' },
    shipmentDate: { type: Date, default: null },
    expectedDepartureDate: { type: Date, default: null },
    expectedArrivalDate: { type: Date, default: null },
    actualDepartureDate: { type: Date, default: null },
    actualArrivalDate: { type: Date, default: null },
    incoterm: { type: String, trim: true, uppercase: true, maxlength: 10, default: 'FOB' },
    currency: { type: String, trim: true, uppercase: true, minlength: 3, maxlength: 3, default: 'USD' },
    products: {
      type: [shipmentProductSchema],
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length > 0,
        message: 'Shipment must include at least one product'
      }
    },
    packageDetails: {
      totalPackages: { type: Number, min: 0, default: 0 },
      packageType: { type: String, trim: true, maxlength: 100, default: '' },
      totalNetWeight: { type: Number, min: 0, default: 0 },
      totalGrossWeight: { type: Number, min: 0, default: 0 },
      weightUnit: { type: String, trim: true, uppercase: true, maxlength: 10, default: 'KG' },
      totalVolume: { type: Number, min: 0, default: 0 },
      volumeUnit: { type: String, trim: true, uppercase: true, maxlength: 10, default: 'CBM' },
      marksAndNumbers: { type: String, trim: true, maxlength: 400, default: '' }
    },
    transportMode: {
      type: String,
      enum: ['SEA', 'AIR', 'ROAD', 'RAIL', 'MULTIMODAL'],
      default: 'SEA'
    },
    freightForwarder: { type: String, trim: true, maxlength: 160, default: '' },
    carrierName: { type: String, trim: true, maxlength: 160, default: '' },
    containerNumber: { type: String, trim: true, uppercase: true, maxlength: 60, default: '' },
    bookingReference: { type: String, trim: true, maxlength: 100, default: '' },
    trackingReference: { type: String, trim: true, maxlength: 100, default: '' },
    customsStatus: {
      type: String,
      enum: ['NOT_STARTED', 'DOCUMENTS_SUBMITTED', 'UNDER_EXAMINATION', 'CLEARED', 'HELD'],
      default: 'NOT_STARTED'
    },
    shipmentStatus: {
      type: String,
      enum: Object.values(SHIPMENT_STATUS),
      default: SHIPMENT_STATUS.DRAFT,
      index: true
    },
    documentationStatus: {
      type: String,
      enum: ['NOT_STARTED', 'IN_PROGRESS', 'READY', 'COMPLETED'],
      default: 'NOT_STARTED'
    },
    validationStatus: {
      type: String,
      enum: ['NOT_VALIDATED', 'PASSED', 'WARNINGS', 'FAILED'],
      default: 'NOT_VALIDATED'
    },
    approvalStatus: {
      type: String,
      enum: ['PENDING', 'APPROVED', 'REJECTED'],
      default: 'PENDING'
    },
    history: { type: [historyEntrySchema], default: [] },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    deletedAt: { type: Date, default: null, index: true }
  },
  {
    timestamps: true,
    collection: 'shipments',
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      }
    }
  }
);

shipmentSchema.index(
  { companyId: 1, shipmentNumber: 1 },
  { unique: true, partialFilterExpression: { deletedAt: null } }
);
shipmentSchema.index({ companyId: 1, orderId: 1 });
shipmentSchema.index({ companyId: 1, buyerId: 1, createdAt: -1 });
shipmentSchema.index({ companyId: 1, shipmentStatus: 1, createdAt: -1 });

export const Shipment = mongoose.model('Shipment', shipmentSchema);
