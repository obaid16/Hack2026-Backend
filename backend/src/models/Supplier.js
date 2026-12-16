import mongoose from 'mongoose';
import { RECORD_STATUS } from '../constants/statuses.js';

const contactPersonSchema = new mongoose.Schema(
  {
    name: { type: String, trim: true, maxlength: 120, default: '' },
    email: { type: String, trim: true, lowercase: true, maxlength: 254, default: '' },
    phone: { type: String, trim: true, maxlength: 40, default: '' },
    designation: { type: String, trim: true, maxlength: 100, default: '' }
  },
  { _id: false }
);

const suppliedProductSchema = new mongoose.Schema(
  {
    productId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Product',
      default: null
    },
    productName: { type: String, trim: true, maxlength: 200, required: true },
    sku: { type: String, trim: true, uppercase: true, maxlength: 64, default: '' },
    leadTimeDays: { type: Number, min: 0, default: null },
    minimumOrderQuantity: { type: Number, min: 0, default: null },
    notes: { type: String, trim: true, maxlength: 400, default: '' }
  },
  { _id: false }
);

const supplierSchema = new mongoose.Schema(
  {
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: true,
      index: true
    },
    supplierName: {
      type: String,
      required: [true, 'Supplier name is required'],
      trim: true,
      minlength: [2, 'Supplier name must be at least 2 characters'],
      maxlength: [160, 'Supplier name cannot exceed 160 characters']
    },
    companyName: { type: String, trim: true, maxlength: 180, default: '' },
    email: { type: String, trim: true, lowercase: true, maxlength: 254, default: '' },
    phone: { type: String, trim: true, maxlength: 40, default: '' },
    country: {
      type: String,
      required: [true, 'Country is required'],
      trim: true,
      maxlength: [100, 'Country cannot exceed 100 characters'],
      index: true
    },
    state: { type: String, trim: true, maxlength: 100, default: '' },
    city: { type: String, trim: true, maxlength: 100, default: '' },
    address: { type: String, trim: true, maxlength: 400, default: '' },
    postalCode: { type: String, trim: true, maxlength: 30, default: '' },
    website: { type: String, trim: true, maxlength: 255, default: '' },
    contactPerson: {
      type: contactPersonSchema,
      default: () => ({})
    },
    supplierCategory: { type: String, trim: true, maxlength: 120, default: '', index: true },
    suppliedProducts: {
      type: [suppliedProductSchema],
      default: []
    },
    paymentTerms: { type: String, trim: true, maxlength: 200, default: '' },
    notes: { type: String, trim: true, maxlength: 2000, default: '' },
    status: {
      type: String,
      enum: Object.values(RECORD_STATUS),
      default: RECORD_STATUS.ACTIVE,
      index: true
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    deletedAt: {
      type: Date,
      default: null,
      index: true
    }
  },
  {
    timestamps: true,
    collection: 'suppliers',
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      }
    }
  }
);

supplierSchema.index({ companyId: 1, status: 1, createdAt: -1 });
supplierSchema.index({ companyId: 1, country: 1, supplierCategory: 1 });
supplierSchema.index({ companyId: 1, supplierName: 1 });
supplierSchema.index({ companyId: 1, 'suppliedProducts.productId': 1 });

export const Supplier = mongoose.model('Supplier', supplierSchema);
