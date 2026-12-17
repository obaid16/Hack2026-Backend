import mongoose from 'mongoose';
import { COMPANY_STATUS } from '../constants/statuses.js';

const addressSchema = new mongoose.Schema(
  {
    line1: { type: String, trim: true, maxlength: 200, required: [true, 'Address line1 is required'] },
    line2: { type: String, trim: true, maxlength: 200, default: '' },
    city: { type: String, trim: true, maxlength: 100, required: [true, 'City is required'] },
    state: { type: String, trim: true, maxlength: 100, default: '' },
    postalCode: { type: String, trim: true, maxlength: 30, default: '' },
    country: { type: String, trim: true, maxlength: 100, required: [true, 'Address country is required'] }
  },
  { _id: false }
);

const businessIdentifiersSchema = new mongoose.Schema(
  {
    taxId: { type: String, trim: true, maxlength: 60, default: '' },
    iecCode: { type: String, trim: true, maxlength: 60, default: '' },
    registrationNumber: { type: String, trim: true, maxlength: 80, default: '' },
    eoriNumber: { type: String, trim: true, maxlength: 60, default: '' }
  },
  { _id: false }
);

const companySettingsSchema = new mongoose.Schema(
  {
    defaultCurrency: { type: String, trim: true, uppercase: true, minlength: 3, maxlength: 3, default: 'USD' },
    defaultIncoterm: { type: String, trim: true, uppercase: true, maxlength: 10, default: 'FOB' },
    timezone: { type: String, trim: true, maxlength: 64, default: 'UTC' },
    documentPrefix: { type: String, trim: true, uppercase: true, maxlength: 12, default: 'EXP' }
  },
  { _id: false }
);

const companySchema = new mongoose.Schema(
  {
    companyName: {
      type: String,
      required: [true, 'Company name is required'],
      trim: true,
      minlength: [2, 'Company name must be at least 2 characters'],
      maxlength: [160, 'Company name cannot exceed 160 characters']
    },
    companyAddress: {
      type: addressSchema,
      required: [true, 'Company address is required']
    },
    country: {
      type: String,
      required: [true, 'Country is required'],
      trim: true,
      maxlength: [100, 'Country cannot exceed 100 characters'],
      index: true
    },
    businessIdentifiers: {
      type: businessIdentifiersSchema,
      default: () => ({})
    },
    logo: {
      type: String,
      trim: true,
      maxlength: [500, 'Logo reference cannot exceed 500 characters'],
      default: null
    },
    settings: {
      type: companySettingsSchema,
      default: () => ({})
    },
    status: {
      type: String,
      enum: Object.values(COMPANY_STATUS),
      default: COMPANY_STATUS.ACTIVE,
      index: true
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true
    },
    deletedAt: {
      type: Date,
      default: null,
      index: true
    }
  },
  {
    timestamps: true,
    collection: 'companies',
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      }
    }
  }
);

companySchema.index({ companyName: 1, country: 1 });

export const Company = mongoose.model('Company', companySchema);
