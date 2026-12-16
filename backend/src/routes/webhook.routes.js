import { Router } from 'express';
import { PERMISSIONS } from '../constants/roles.js';
import {
  createWebhook,
  deleteWebhook,
  listWebhookDeliveries,
  listWebhooks,
  rotateWebhookSecret,
  testWebhook,
  updateWebhook
} from '../controllers/automation.controller.js';
import { authenticate } from '../middleware/authenticate.js';
import { requirePermissions } from '../middleware/authorize.js';
import { resolveTenantContext } from '../middleware/tenantContext.js';
import { validate } from '../middleware/validate.js';
import {
  createWebhookSchema,
  idParamSchema,
  updateWebhookSchema
} from '../validators/automation.validator.js';

const router = Router();
router.use(authenticate, resolveTenantContext({ source: 'header' }));

router.get('/', requirePermissions(PERMISSIONS.WEBHOOK_VIEW), listWebhooks);
router.post('/', requirePermissions(PERMISSIONS.WEBHOOK_MANAGE), validate(createWebhookSchema), createWebhook);
router.patch('/:id', requirePermissions(PERMISSIONS.WEBHOOK_MANAGE), validate(updateWebhookSchema), updateWebhook);
router.delete('/:id', requirePermissions(PERMISSIONS.WEBHOOK_MANAGE), validate(idParamSchema), deleteWebhook);
router.post('/:id/rotate-secret', requirePermissions(PERMISSIONS.WEBHOOK_MANAGE), validate(idParamSchema), rotateWebhookSecret);
router.post('/:id/test', requirePermissions(PERMISSIONS.WEBHOOK_MANAGE), validate(idParamSchema), testWebhook);
router.get('/:id/deliveries', requirePermissions(PERMISSIONS.WEBHOOK_VIEW), validate(idParamSchema), listWebhookDeliveries);

export default router;
