import { GeneratedDocument } from '../models/GeneratedDocument.js';
import { BaseRepository } from './base.repository.js';

class GeneratedDocumentRepository extends BaseRepository {
  constructor() {
    super(GeneratedDocument, { supportsSoftDelete: true });
  }

  async findVersionsByGroup(companyId, generationGroupId) {
    return this.model
      .find(this._withActiveFilter({ companyId, generationGroupId }))
      .populate('renderedFileDocumentId', 'documentNumber originalFileName fileSize checksumSHA256 status versionNumber')
      .sort({ generationVersion: -1 })
      .exec();
  }

  async markPreviousVersionsNotLatest(companyId, generationGroupId, excludeId, session = null) {
    const options = session ? { session } : undefined;
    return this.model
      .updateMany(
        this._withActiveFilter({
          companyId,
          generationGroupId,
          _id: { $ne: excludeId },
          isLatestVersion: true
        }),
        { isLatestVersion: false },
        options
      )
      .exec();
  }
}

export const generatedDocumentRepository = new GeneratedDocumentRepository();
