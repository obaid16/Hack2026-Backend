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

const buyerSchema = new mongoose.Schema(
  {
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: true,
      index: true
    },
    buyerName: {
      type: String,
      required: [true, 'Buyer name is required'],
      trim: true,
      minlength: [2, 'Buyer name must be at least 2 characters'],
      maxlength: [160, 'Buyer name cannot exceed 160 characters']
    },
    companyName: {
      type: String,
      trim: true,
      maxlength: [180, 'Company name cannot exceed 180 characters'],
      default: ''
    },
    email: {
      type: String,
      trim: true,
      lowercase: true,
      maxlength: [254, 'Email cannot exceed 254 characters'],
      default: ''
    },
    phone: {
      type: String,
      trim: true,
      maxlength: [40, 'Phone cannot exceed 40 characters'],
      default: ''
    },
    alternatePhone: {
      type: String,
      trim: true,
      maxlength: [40, 'Alternate phone cannot exceed 40 characters'],
      default: ''
    },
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
    taxIdentificationNumber: { type: String, trim: true, maxlength: 80, default: '' },
    businessRegistrationNumber: { type: String, trim: true, maxlength: 80, default: '' },
    contactPerson: {
      type: contactPersonSchema,
      default: () => ({})
    },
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
    collection: 'buyers',
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      }
    }
  }
);

buyerSchema.index({ companyId: 1, status: 1, createdAt: -1 });
buyerSchema.index({ companyId: 1, country: 1 });
buyerSchema.index({ companyId: 1, buyerName: 1 });
buyerSchema.index(
  { companyId: 1, email: 1 },
  {
    unique: true,
    partialFilterExpression: { deletedAt: null, email: { $type: 'string', $gt: '' } }
  }
);
buyerSchema.index(
  { companyId: 1, businessRegistrationNumber: 1 },
  {
    unique: true,
    partialFilterExpression: {
      deletedAt: null,
      businessRegistrationNumber: { $type: 'string', $gt: '' }
    }
  }
);

export const Buyer = mongoose.model('Buyer', buyerSchema);
