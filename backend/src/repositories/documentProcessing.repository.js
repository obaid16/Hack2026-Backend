import { PROCESSING_STATUS } from '../constants/processingStatuses.js';
import { DocumentProcessing } from '../models/DocumentProcessing.js';
import { BaseRepository } from './base.repository.js';

class DocumentProcessingRepository extends BaseRepository {
  constructor() {
    super(DocumentProcessing, { supportsSoftDelete: false });
  }

  async findByIdempotencyKey(companyId, idempotencyKey) {
    if (!idempotencyKey) return null;
    return this.model.findOne({ companyId, idempotencyKey }).exec();
  }

  async findActiveForVersion(companyId, documentVersionId) {
    return this.model
      .findOne({
        companyId,
        documentVersionId,
        status: {
          $in: [
            PROCESSING_STATUS.QUEUED,
            PROCESSING_STATUS.DOWNLOADING,
            PROCESSING_STATUS.PREPROCESSING,
            PROCESSING_STATUS.OCR_PROCESSING,
            PROCESSING_STATUS.AI_EXTRACTION,
            PROCESSING_STATUS.VALIDATING
          ]
        }
      })
      .exec();
  }

  async countCompanyRequestsSince(companyId, sinceDate) {
    return this.model
      .countDocuments({
        companyId,
        createdAt: { $gte: sinceDate }
      })
      .exec();
  }
}

export const documentProcessingRepository = new DocumentProcessingRepository();
