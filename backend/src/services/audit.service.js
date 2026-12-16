import { auditLogRepository } from '../repositories/auditLog.repository.js';
import { parsePagination } from '../utils/pagination.js';

class AuditService {
  /**
   * Records an immutable audit event.
   */
  async record(
    { companyId = null, userId = null, action, resourceType, resourceId = null, metadata = {} },
    session = null
  ) {
    return auditLogRepository.create(
      {
        companyId,
        userId,
        action,
        resourceType,
        resourceId: resourceId ? String(resourceId) : null,
        timestamp: new Date(),
        metadata
      },
      session
    );
  }

  /**
   * Lists audit logs scoped strictly to the specified company (unless super admin queries platform-wide).
   */
  async listLogs({ companyId = null, action, resourceType, userId, query = {} }) {
    const { page, limit } = parsePagination(query);
    const filter = {};

    if (companyId) filter.companyId = companyId;
    if (action) filter.action = action;
    if (resourceType) filter.resourceType = resourceType;
    if (userId) filter.userId = userId;

    return auditLogRepository.findPaginated({
      filter,
      page,
      limit,
      sort: { timestamp: -1 },
      populate: { path: 'userId', select: 'name email' }
    });
  }
}

export const auditService = new AuditService();
