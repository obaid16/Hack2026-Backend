import { Router } from 'express';
import { PERMISSIONS } from '../constants/roles.js';
import {
  completeReminder,
  createReminder,
  listReminders
} from '../controllers/automation.controller.js';
import { authenticate } from '../middleware/authenticate.js';
import { requirePermissions } from '../middleware/authorize.js';
import { resolveTenantContext } from '../middleware/tenantContext.js';
import { validate } from '../middleware/validate.js';
import {
  createReminderSchema,
  idParamSchema,
  listRemindersSchema
} from '../validators/automation.validator.js';

const router = Router();
router.use(authenticate, resolveTenantContext({ source: 'header' }));

router.get('/', requirePermissions(PERMISSIONS.NOTIFICATIONS_VIEW), validate(listRemindersSchema), listReminders);
router.post('/', requirePermissions(PERMISSIONS.NOTIFICATIONS_MANAGE), validate(createReminderSchema), createReminder);
router.patch('/:id/complete', requirePermissions(PERMISSIONS.NOTIFICATIONS_MANAGE), validate(idParamSchema), completeReminder);

export default router;
