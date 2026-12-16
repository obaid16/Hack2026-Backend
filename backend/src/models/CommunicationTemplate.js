import mongoose from 'mongoose';
import { COMMUNICATION_TEMPLATE_TYPES } from '../constants/automation.js';

const communicationTemplateSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Company', required: true, index: true },
    templateKey: { type: String, required: true, trim: true, uppercase: true },
    templateType: { type: String, enum: COMMUNICATION_TEMPLATE_TYPES, required: true },
    name: { type: String, required: true, trim: true, maxlength: 160 },
    subjectTemplate: { type: String, required: true, trim: true, maxlength: 300 },
    bodyTemplate: { type: String, required: true, maxlength: 10000 },
    requiredPlaceholders: { type: [String], default: [] },
    language: { type: String, default: 'en', trim: true, lowercase: true },
    version: { type: Number, default: 1, min: 1 },
    isApproved: { type: Boolean, default: false, index: true },
    allowPreAuthorizedAutomation: { type: Boolean, default: false },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }
  },
  {
    timestamps: true,
    collection: 'communication_templates',
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      }
    }
  }
);

communicationTemplateSchema.index({ companyId: 1, templateKey: 1, version: 1 }, { unique: true });

export const CommunicationTemplate = mongoose.model('CommunicationTemplate', communicationTemplateSchema);
