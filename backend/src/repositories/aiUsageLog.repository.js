import { AiUsageLog } from '../models/AiUsageLog.js';
import { BaseRepository } from './base.repository.js';

class AiUsageLogRepository extends BaseRepository {
  constructor() {
    super(AiUsageLog, { supportsSoftDelete: false });
  }

  async findByProcessingId(companyId, processingId) {
    return this.model.findOne({ companyId, processingId }).exec();
  }
}

export const aiUsageLogRepository = new AiUsageLogRepository();
