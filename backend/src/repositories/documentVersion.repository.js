import { DocumentVersion } from '../models/DocumentVersion.js';
import { BaseRepository } from './base.repository.js';

class DocumentVersionRepository extends BaseRepository {
  constructor() {
    super(DocumentVersion, { supportsSoftDelete: false });
  }

  async findVersionsByDocument(companyId, documentId) {
    return this.model
      .find({ companyId, documentId })
      .populate('uploadedBy', 'name email')
      .sort({ versionNumber: -1 })
      .exec();
  }

  async findVersionForDocument(companyId, documentId, versionNumber, session = null) {
    let query = this.model.findOne({ companyId, documentId, versionNumber });
    if (session) query = query.session(session);
    return query.exec();
  }

  async markPreviousVersionsNotLatest(companyId, documentId, excludeVersionNumber, session = null) {
    const options = session ? { session } : undefined;
    return this.model
      .updateMany(
        {
          companyId,
          documentId,
          versionNumber: { $ne: excludeVersionNumber },
          isLatestVersion: true
        },
        { isLatestVersion: false },
        options
      )
      .exec();
  }
}

export const documentVersionRepository = new DocumentVersionRepository();
