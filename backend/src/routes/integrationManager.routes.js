import { Router } from 'express';
import { PERMISSIONS } from '../constants/roles.js';
import {
  disconnectIntegrationConnection,
  getAvailableIntegrations,
  getIntegrationsOverview,
  listIntegrationSyncLogs,
  syncIntegrationConnection,
  testIntegrationConnection,
  upsertIntegrationConnection
} from '../controllers/automation.controller.js';
import { authenticate } from '../middleware/authenticate.js';
import { requirePermissions } from '../middleware/authorize.js';
import { resolveTenantContext } from '../middleware/tenantContext.js';
import { validate } from '../middleware/validate.js';
import {
  createIntegrationConnectionSchema,
  idParamSchema,
  listSyncLogsSchema
} from '../validators/automation.validator.js';

const router = Router();
router.use(authenticate, resolveTenantContext({ source: 'header' }));

router.get('/', requirePermissions(PERMISSIONS.INTEGRATIONS_VIEW), getIntegrationsOverview);
router.get('/available', requirePermissions(PERMISSIONS.INTEGRATIONS_VIEW), getAvailableIntegrations);
router.get('/sync-logs', requirePermissions(PERMISSIONS.INTEGRATIONS_VIEW), validate(listSyncLogsSchema), listIntegrationSyncLogs);
router.post('/connections', requirePermissions(PERMISSIONS.INTEGRATIONS_MANAGE), validate(createIntegrationConnectionSchema), upsertIntegrationConnection);
router.post('/connections/:id/test', requirePermissions(PERMISSIONS.INTEGRATIONS_MANAGE), validate(idParamSchema), testIntegrationConnection);
router.post('/connections/:id/sync', requirePermissions(PERMISSIONS.INTEGRATIONS_MANAGE), validate(idParamSchema), syncIntegrationConnection);
router.delete('/connections/:id', requirePermissions(PERMISSIONS.INTEGRATIONS_MANAGE), validate(idParamSchema), disconnectIntegrationConnection);

export default router;
