import { DOCUMENT_STATUS } from '../constants/documentStatuses.js';
import { Document } from '../models/Document.js';
import { BaseRepository } from './base.repository.js';

class DocumentRepository extends BaseRepository {
  constructor() {
    super(Document, { supportsSoftDelete: true });
  }

  async findDuplicateByChecksum({
    companyId,
    checksumSHA256,
    entityType,
    entityId,
    excludeDocumentId = null,
    session = null
  }) {
    if (!checksumSHA256) return null;

    const filter = this._withActiveFilter({
      companyId,
      checksumSHA256,
      entityType,
      entityId,
      status: {
        $in: [
          DOCUMENT_STATUS.UPLOADED,
          DOCUMENT_STATUS.PROCESSING,
          DOCUMENT_STATUS.AVAILABLE,
          DOCUMENT_STATUS.UNDER_REVIEW,
          DOCUMENT_STATUS.APPROVED
        ]
      }
    });

    if (excludeDocumentId) {
      filter._id = { $ne: excludeDocumentId };
    }

    let query = this.model.findOne(filter);
    if (session) query = query.session(session);
    return query.exec();
  }
}

export const documentRepository = new DocumentRepository();
