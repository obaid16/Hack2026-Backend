import { DocumentTemplate } from '../models/DocumentTemplate.js';
import { BaseRepository } from './base.repository.js';

class DocumentTemplateRepository extends BaseRepository {
  constructor() {
    super(DocumentTemplate, { supportsSoftDelete: false });
  }

  async findActiveTemplate({ companyId, documentType, templateId = null }) {
    if (templateId) {
      return this.model
        .findOne({
          _id: templateId,
          documentType,
          isActive: true,
          $or: [{ companyId }, { companyId: null }]
        })
        .exec();
    }

    // Prefer company-specific active template, fall back to system default
    const companySpecific = await this.model
      .findOne({ companyId, documentType, isActive: true })
      .sort({ createdAt: -1 })
      .exec();
    if (companySpecific) return companySpecific;

    return this.model
      .findOne({ companyId: null, documentType, isActive: true, isSystemDefault: true })
      .sort({ createdAt: -1 })
      .exec();
  }
}

export const documentTemplateRepository = new DocumentTemplateRepository();
