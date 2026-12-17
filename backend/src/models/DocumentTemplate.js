import mongoose from 'mongoose';
import { GENERATED_DOCUMENT_TYPES } from '../constants/documentGeneration.js';

const documentTemplateSchema = new mongoose.Schema(
  {
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      default: null,
      index: true
    },
    templateKey: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      maxlength: 80
    },
    documentType: {
      type: String,
      enum: Object.values(GENERATED_DOCUMENT_TYPES),
      required: true,
      index: true
    },
    name: { type: String, required: true, trim: true, maxlength: 160 },
    templateVersion: { type: String, required: true, trim: true, default: '1.0.0', maxlength: 24 },
    isSystemDefault: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true, index: true },
    brandingDefaults: {
      primaryColor: { type: String, trim: true, default: '#0F2A4A' },
      accentColor: { type: String, trim: true, default: '#1E6091' },
      footerText: { type: String, trim: true, maxlength: 300, default: '' },
      contactEmail: { type: String, trim: true, maxlength: 254, default: '' },
      contactPhone: { type: String, trim: true, maxlength: 40, default: '' },
      website: { type: String, trim: true, maxlength: 255, default: '' }
    },
    validationRules: {
      requireIncoterm: { type: Boolean, default: false },
      requireWeights: { type: Boolean, default: false },
      requirePaymentTerms: { type: Boolean, default: false }
    }
  },
  {
    timestamps: true,
    collection: 'document_templates',
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      }
    }
  }
);

documentTemplateSchema.index(
  { companyId: 1, documentType: 1, templateKey: 1, templateVersion: 1 },
  { unique: true }
);

export const DocumentTemplate = mongoose.model('DocumentTemplate', documentTemplateSchema);
