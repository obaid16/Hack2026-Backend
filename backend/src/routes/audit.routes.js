import { Router } from 'express';
import { PERMISSIONS } from '../constants/roles.js';
import { listAuditLogs } from '../controllers/audit.controller.js';
import { authenticate } from '../middleware/authenticate.js';
import { requirePermissions } from '../middleware/authorize.js';
import { resolveTenantContext } from '../middleware/tenantContext.js';
import { validate } from '../middleware/validate.js';
import { listAuditLogsSchema } from '../validators/audit.validator.js';

const router = Router();

router.use(authenticate);

router.get(
  '/',
  validate(listAuditLogsSchema),
  resolveTenantContext({ source: 'header', optionalForSuperAdmin: true }),
  requirePermissions(PERMISSIONS.AUDIT_READ),
  listAuditLogs
);

export default router;
