import { Quotation } from '../models/Quotation.js';
import { BaseRepository } from './base.repository.js';

class QuotationRepository extends BaseRepository {
  constructor() {
    super(Quotation, { supportsSoftDelete: true });
  }

  async findVersionsByGroup(companyId, quotationGroupId) {
    return this.model
      .find(this._withActiveFilter({ companyId, quotationGroupId }))
      .sort({ version: -1 })
      .exec();
  }

  async markPreviousVersionsNotLatest(companyId, quotationGroupId, session = null) {
    const options = session ? { session } : undefined;
    return this.model
      .updateMany(
        this._withActiveFilter({ companyId, quotationGroupId, isLatestVersion: true }),
        { isLatestVersion: false },
        options
      )
      .exec();
  }
}

export const quotationRepository = new QuotationRepository();
