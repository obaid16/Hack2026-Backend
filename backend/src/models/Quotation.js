import mongoose from 'mongoose';
import { QUOTATION_STATUS } from '../constants/statuses.js';

const quotationLineItemSchema = new mongoose.Schema(
  {
    productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', default: null },
    productName: { type: String, required: true, trim: true, maxlength: 200 },
    sku: { type: String, trim: true, uppercase: true, maxlength: 64, default: '' },
    description: { type: String, trim: true, maxlength: 1000, default: '' },
    hsCode: { type: String, trim: true, maxlength: 20, default: '' },
    unitOfMeasurement: { type: String, trim: true, uppercase: true, maxlength: 30, default: 'UNIT' },
    quantity: { type: Number, required: true, min: 0.0001 },
    unitPrice: { type: Number, required: true, min: 0 },
    discountType: { type: String, enum: ['NONE', 'FIXED', 'PERCENTAGE'], default: 'NONE' },
    discountValue: { type: Number, min: 0, default: 0 },
    discountAmount: { type: Number, min: 0, default: 0 },
    lineTotal: { type: Number, min: 0, required: true }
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

const quotationSchema = new mongoose.Schema(
  {
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: true,
      index: true
    },
    quotationNumber: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      maxlength: 40
    },
    quotationGroupId: {
      type: String,
      required: true,
      index: true
    },
    enquiryId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Enquiry',
      default: null,
      index: true
    },
    buyerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Buyer',
      required: [true, 'buyerId is required'],
      index: true
    },
    quotationDate: { type: Date, default: Date.now },
    validUntil: { type: Date, required: [true, 'validUntil date is required'] },
    currency: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      minlength: 3,
      maxlength: 3,
      default: 'USD'
    },
    products: {
      type: [
        new mongoose.Schema(
          {
            productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', default: null },
            productName: { type: String, required: true, trim: true, maxlength: 200 },
            sku: { type: String, trim: true, uppercase: true, maxlength: 64, default: '' },
            quantity: { type: Number, required: true, min: 0.0001 },
            unitOfMeasurement: { type: String, trim: true, uppercase: true, maxlength: 30, default: 'UNIT' }
          },
          { _id: false }
        )
      ],
      default: []
    },
    lineItems: {
      type: [quotationLineItemSchema],
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length > 0,
        message: 'Quotation must include at least one line item'
      }
    },
    subtotal: { type: Number, required: true, min: 0 },
    discount: {
      type: { type: String, enum: ['NONE', 'FIXED', 'PERCENTAGE'], default: 'NONE' },
      value: { type: Number, min: 0, default: 0 },
      amount: { type: Number, min: 0, default: 0 }
    },
    additionalCharges: {
      type: [
        new mongoose.Schema(
          {
            label: { type: String, required: true, trim: true, maxlength: 120 },
            amount: { type: Number, required: true, min: 0 }
          },
          { _id: false }
        )
      ],
      default: []
    },
    additionalChargesTotal: { type: Number, min: 0, default: 0 },
    tax: {
      rate: { type: Number, min: 0, max: 100, default: 0 },
      amount: { type: Number, min: 0, default: 0 }
    },
    totalAmount: { type: Number, required: true, min: 0 },
    incoterm: { type: String, trim: true, uppercase: true, maxlength: 10, default: 'FOB' },
    paymentTerms: { type: String, trim: true, maxlength: 250, default: '' },
    deliveryTerms: { type: String, trim: true, maxlength: 500, default: '' },
    shippingTerms: { type: String, trim: true, maxlength: 500, default: '' },
    notes: { type: String, trim: true, maxlength: 2000, default: '' },
    status: {
      type: String,
      enum: Object.values(QUOTATION_STATUS),
      default: QUOTATION_STATUS.DRAFT,
      index: true
    },
    version: { type: Number, required: true, min: 1, default: 1 },
    isLatestVersion: { type: Boolean, default: true, index: true },
    parentQuotationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Quotation', default: null },
    rejectionReason: { type: String, trim: true, maxlength: 500, default: '' },
    history: { type: [historyEntrySchema], default: [] },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    approvedAt: { type: Date, default: null },
    sentAt: { type: Date, default: null },
    acceptedAt: { type: Date, default: null },
    deletedAt: { type: Date, default: null, index: true }
  },
  {
    timestamps: true,
    collection: 'quotations',
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      }
    }
  }
);

quotationSchema.index(
  { companyId: 1, quotationNumber: 1, version: 1 },
  { unique: true, partialFilterExpression: { deletedAt: null } }
);
quotationSchema.index(
  { companyId: 1, quotationGroupId: 1, version: 1 },
  { unique: true, partialFilterExpression: { deletedAt: null } }
);
quotationSchema.index({ companyId: 1, buyerId: 1, createdAt: -1 });
quotationSchema.index({ companyId: 1, status: 1, createdAt: -1 });

export const Quotation = mongoose.model('Quotation', quotationSchema);
