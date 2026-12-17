import mongoose from 'mongoose';
import {
  FINDING_CATEGORIES,
  TOLERANCE_TYPES,
  VALIDATION_COMPARISON_PAIRS,
  VALIDATION_RULE_TYPES,
  VALIDATION_SEVERITIES
} from '../constants/validations.js';

const validationRuleSchema = new mongoose.Schema(
  {
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      default: null,
      index: true
    },
    ruleId: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      maxlength: 80
    },
    name: { type: String, required: true, trim: true, maxlength: 160 },
    description: { type: String, trim: true, maxlength: 500, default: '' },
    comparisonPair: {
      type: String,
      enum: Object.values(VALIDATION_COMPARISON_PAIRS),
      required: true,
      index: true
    },
    comparisonType: {
      type: String,
      enum: Object.values(VALIDATION_RULE_TYPES),
      required: true
    },
    category: {
      type: String,
      enum: Object.values(FINDING_CATEGORIES),
      default: FINDING_CATEGORIES.COMPLIANCE_COMPLETENESS
    },
    sourceDocumentTypes: {
      type: [String],
      default: []
    },
    fieldMappings: {
      fieldA: { type: String, required: true, trim: true },
      fieldB: { type: String, default: '', trim: true },
      fieldLabel: { type: String, required: true, trim: true },
      unitFieldA: { type: String, default: '' },
      unitFieldB: { type: String, default: '' },
      currencyFieldA: { type: String, default: '' },
      currencyFieldB: { type: String, default: '' }
    },
    defaultSeverity: {
      type: String,
      enum: Object.values(VALIDATION_SEVERITIES),
      required: true
    },
    toleranceConfig: {
      type: {
        type: String,
        enum: Object.values(TOLERANCE_TYPES),
        default: TOLERANCE_TYPES.NONE
      },
      value: { type: Number, min: 0, default: 0 },
      currency: { type: String, trim: true, uppercase: true, default: '' },
      unit: { type: String, trim: true, uppercase: true, default: '' },
      roundingDecimals: { type: Number, min: 0, max: 6, default: 2 }
    },
    blocking: { type: Boolean, default: false },
    isEnabled: { type: Boolean, default: true, index: true },
    ruleVersion: { type: String, required: true, trim: true, default: '1.0.0', maxlength: 24 },
    isSystemDefault: { type: Boolean, default: false },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null }
  },
  {
    timestamps: true,
    collection: 'validation_rules',
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      }
    }
  }
);

validationRuleSchema.index({ companyId: 1, ruleId: 1, ruleVersion: 1 }, { unique: true });

export const ValidationRule = mongoose.model('ValidationRule', validationRuleSchema);
