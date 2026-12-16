import mongoose from 'mongoose';
import { HS_REVIEW_STATUS, RECORD_STATUS } from '../constants/statuses.js';

const hsCandidateSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, trim: true, maxlength: 20 },
    description: { type: String, trim: true, maxlength: 400, default: '' },
    confidence: { type: Number, min: 0, max: 1, default: null },
    source: { type: String, trim: true, maxlength: 80, default: 'manual' },
    suggestedAt: { type: Date, default: Date.now }
  },
  { _id: false }
);

const productSchema = new mongoose.Schema(
  {
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: true,
      index: true
    },
    productName: {
      type: String,
      required: [true, 'Product name is required'],
      trim: true,
      minlength: [2, 'Product name must be at least 2 characters'],
      maxlength: [200, 'Product name cannot exceed 200 characters']
    },
    SKU: {
      type: String,
      trim: true,
      uppercase: true,
      maxlength: [64, 'SKU cannot exceed 64 characters'],
      default: ''
    },
    description: { type: String, trim: true, maxlength: 3000, default: '' },
    category: { type: String, trim: true, maxlength: 120, default: '', index: true },
    subcategory: { type: String, trim: true, maxlength: 120, default: '' },
    material: { type: String, trim: true, maxlength: 200, default: '' },
    composition: { type: String, trim: true, maxlength: 500, default: '' },
    manufacturingDetails: { type: String, trim: true, maxlength: 1000, default: '' },
    intendedUse: { type: String, trim: true, maxlength: 500, default: '' },
    productSpecifications: {
      type: mongoose.Schema.Types.Mixed,
      default: () => ({})
    },
    unitOfMeasurement: {
      type: String,
      required: [true, 'Unit of measurement is required'],
      trim: true,
      uppercase: true,
      maxlength: [30, 'Unit of measurement cannot exceed 30 characters'],
      default: 'PCS'
    },
    countryOfOrigin: {
      type: String,
      trim: true,
      maxlength: [100, 'Country of origin cannot exceed 100 characters'],
      default: '',
      index: true
    },
    packagingDetails: {
      packagingType: { type: String, trim: true, maxlength: 120, default: '' },
      unitsPerPackage: { type: Number, min: 0, default: null },
      packageMaterial: { type: String, trim: true, maxlength: 120, default: '' },
      labelingRequirements: { type: String, trim: true, maxlength: 400, default: '' },
      notes: { type: String, trim: true, maxlength: 500, default: '' }
    },
    weight: {
      netWeight: { type: Number, min: 0, default: null },
      grossWeight: { type: Number, min: 0, default: null },
      unit: { type: String, trim: true, uppercase: true, maxlength: 10, default: 'KG' }
    },
    dimensions: {
      length: { type: Number, min: 0, default: null },
      width: { type: Number, min: 0, default: null },
      height: { type: Number, min: 0, default: null },
      unit: { type: String, trim: true, uppercase: true, maxlength: 10, default: 'CM' }
    },
    hsCodeCandidates: {
      type: [hsCandidateSchema],
      default: []
    },
    selectedHsCode: {
      type: String,
      trim: true,
      maxlength: 20,
      default: null
    },
    hsCodeReviewStatus: {
      type: String,
      enum: Object.values(HS_REVIEW_STATUS),
      default: HS_REVIEW_STATUS.UNREVIEWED
    },
    images: {
      type: [
        new mongoose.Schema(
          {
            url: { type: String, trim: true, maxlength: 500, default: '' },
            fileKey: { type: String, trim: true, maxlength: 500, default: '' },
            caption: { type: String, trim: true, maxlength: 200, default: '' }
          },
          { _id: false }
        )
      ],
      default: []
    },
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
    collection: 'products',
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      }
    }
  }
);

productSchema.index({ companyId: 1, status: 1, createdAt: -1 });
productSchema.index({ companyId: 1, category: 1, countryOfOrigin: 1 });
productSchema.index({ companyId: 1, productName: 1 });
productSchema.index(
  { companyId: 1, SKU: 1 },
  {
    unique: true,
    partialFilterExpression: { deletedAt: null, SKU: { $type: 'string', $gt: '' } }
  }
);

export const Product = mongoose.model('Product', productSchema);
