import { auditService } from '../services/audit.service.js';
import { sendSuccess } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const listAuditLogs = asyncHandler(async (req, res) => {
  const { items, meta } = await auditService.listLogs({
    companyId: req.companyContext.companyId,
    action: req.query.action,
    resourceType: req.query.resourceType,
    userId: req.query.userId,
    query: req.query
  });

  return sendSuccess(res, {
    message: 'Audit logs retrieved successfully',
    data: { logs: items },
    meta
  });
});
