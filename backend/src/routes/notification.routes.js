import { Router } from 'express';
import { PERMISSIONS } from '../constants/roles.js';
import {
  getNotificationPreferences,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  updateNotificationPreferences
} from '../controllers/automation.controller.js';
import { authenticate } from '../middleware/authenticate.js';
import { requirePermissions } from '../middleware/authorize.js';
import { resolveTenantContext } from '../middleware/tenantContext.js';
import { validate } from '../middleware/validate.js';
import {
  idParamSchema,
  listNotificationsSchema,
  updateNotificationPreferencesSchema
} from '../validators/automation.validator.js';

const router = Router();
router.use(authenticate, resolveTenantContext({ source: 'header' }));

router.get('/', requirePermissions(PERMISSIONS.NOTIFICATIONS_VIEW), validate(listNotificationsSchema), listNotifications);
router.get('/preferences', requirePermissions(PERMISSIONS.NOTIFICATIONS_VIEW), getNotificationPreferences);
router.patch('/preferences', requirePermissions(PERMISSIONS.NOTIFICATIONS_MANAGE), validate(updateNotificationPreferencesSchema), updateNotificationPreferences);
router.post('/read-all', requirePermissions(PERMISSIONS.NOTIFICATIONS_VIEW), markAllNotificationsRead);
router.patch('/:id/read', requirePermissions(PERMISSIONS.NOTIFICATIONS_VIEW), validate(idParamSchema), markNotificationRead);

export default router;
