import mongoose from 'mongoose';
import { ENQUIRY_STATUS } from '../constants/statuses.js';

const enquiryProductSchema = new mongoose.Schema(
  {
    productId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Product',
      default: null
    },
    productName: { type: String, required: true, trim: true, maxlength: 200 },
    sku: { type: String, trim: true, uppercase: true, maxlength: 64, default: '' },
    requestedQuantity: { type: Number, required: true, min: 0.0001 },
    unitOfMeasurement: { type: String, trim: true, uppercase: true, maxlength: 30, default: 'UNIT' },
    targetPrice: { type: Number, min: 0, default: null },
    specifications: { type: String, trim: true, maxlength: 1000, default: '' }
  },
  { _id: false }
);

const attachmentSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 255 },
    url: { type: String, trim: true, maxlength: 500, default: '' },
    fileKey: { type: String, trim: true, maxlength: 500, default: '' },
    mimeType: { type: String, trim: true, maxlength: 120, default: '' }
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

const enquirySchema = new mongoose.Schema(
  {
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: true,
      index: true
    },
    enquiryNumber: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      maxlength: 40
    },
    buyerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Buyer',
      required: [true, 'buyerId is required'],
      index: true
    },
    enquirySource: { type: String, trim: true, maxlength: 80, default: 'DIRECT' },
    enquiryDate: { type: Date, default: Date.now },
    requiredDeliveryDate: { type: Date, default: null },
    destinationCountry: { type: String, required: true, trim: true, maxlength: 100 },
    destinationPort: { type: String, trim: true, maxlength: 120, default: '' },
    currency: { type: String, trim: true, uppercase: true, minlength: 3, maxlength: 3, default: 'USD' },
    products: {
      type: [enquiryProductSchema],
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length > 0,
        message: 'Enquiry must include at least one product'
      }
    },
    requestedQuantity: { type: Number, min: 0, default: 0 },
    unitOfMeasurement: { type: String, trim: true, uppercase: true, maxlength: 30, default: 'UNIT' },
    targetPrice: { type: Number, min: 0, default: null },
    requestedIncoterm: { type: String, trim: true, uppercase: true, maxlength: 10, default: '' },
    paymentTerms: { type: String, trim: true, maxlength: 200, default: '' },
    attachments: { type: [attachmentSchema], default: [] },
    description: { type: String, trim: true, maxlength: 3000, default: '' },
    assignedTo: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true
    },
    priority: {
      type: String,
      enum: ['LOW', 'MEDIUM', 'HIGH', 'URGENT'],
      default: 'MEDIUM'
    },
    status: {
      type: String,
      enum: Object.values(ENQUIRY_STATUS),
      default: ENQUIRY_STATUS.NEW,
      index: true
    },
    followUpDate: { type: Date, default: null },
    notes: { type: String, trim: true, maxlength: 2000, default: '' },
    history: { type: [historyEntrySchema], default: [] },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    deletedAt: { type: Date, default: null, index: true }
  },
  {
    timestamps: true,
    collection: 'enquiries',
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      }
    }
  }
);

enquirySchema.index(
  { companyId: 1, enquiryNumber: 1 },
  { unique: true, partialFilterExpression: { deletedAt: null } }
);
enquirySchema.index({ companyId: 1, buyerId: 1, createdAt: -1 });
enquirySchema.index({ companyId: 1, status: 1, createdAt: -1 });

export const Enquiry = mongoose.model('Enquiry', enquirySchema);
