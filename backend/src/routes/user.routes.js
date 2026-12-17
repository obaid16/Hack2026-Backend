import { Router } from 'express';
import { updateAccountStatus, updateProfile } from '../controllers/user.controller.js';
import { PLATFORM_ROLES } from '../constants/roles.js';
import { authenticate } from '../middleware/authenticate.js';
import { requirePlatformRole } from '../middleware/authorize.js';
import { validate } from '../middleware/validate.js';
import { updateProfileSchema, updateUserStatusSchema } from '../validators/user.validator.js';

const router = Router();

router.use(authenticate);

router.patch('/me', validate(updateProfileSchema), updateProfile);
router.patch(
  '/:id/status',
  requirePlatformRole(PLATFORM_ROLES.PLATFORM_SUPER_ADMIN),
  validate(updateUserStatusSchema),
  updateAccountStatus
);

export default router;
