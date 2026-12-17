import { BaseRepository } from './base.repository.js';
import { AuditLog } from '../models/AuditLog.js';

class AuditLogRepository extends BaseRepository {
  constructor() {
    super(AuditLog, { supportsSoftDelete: false });
  }
}

export const auditLogRepository = new AuditLogRepository();
