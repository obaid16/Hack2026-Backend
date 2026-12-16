import { BaseRepository } from './base.repository.js';
import { ValidationFinding } from '../models/ValidationFinding.js';

class ValidationFindingRepository extends BaseRepository {
  constructor() {
    super(ValidationFinding, { supportsSoftDelete: false });
  }

  async insertMany(docs, session = null) {
    if (!docs?.length) return [];
    const options = session ? { session } : {};
    return this.model.insertMany(docs, options);
  }

  async findAllForRun(companyId, validationRunId) {
    return this.model
      .find({ companyId, validationRunId })
      .sort({ blocking: -1, severity: 1, createdAt: 1 })
      .exec();
  }
}

export const validationFindingRepository = new ValidationFindingRepository();
