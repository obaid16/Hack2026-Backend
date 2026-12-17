import { Router } from 'express';
import { PERMISSIONS } from '../constants/roles.js';
import {
  createBuyer,
  deleteBuyer,
  getBuyer,
  getBuyerActivities,
  listBuyers,
  updateBuyer
} from '../controllers/buyer.controller.js';
import { authenticate } from '../middleware/authenticate.js';
import { requirePermissions } from '../middleware/authorize.js';
import { resolveTenantContext } from '../middleware/tenantContext.js';
import { validate } from '../middleware/validate.js';
import {
  buyerActivitiesSchema,
  buyerIdParamSchema,
  createBuyerSchema,
  listBuyersSchema,
  updateBuyerSchema
} from '../validators/buyer.validator.js';

const router = Router();

router.use(authenticate);
router.use(resolveTenantContext({ source: 'header', optionalForSuperAdmin: false }));

router.post('/', requirePermissions(PERMISSIONS.BUYERS_WRITE), validate(createBuyerSchema), createBuyer);
router.get('/', requirePermissions(PERMISSIONS.BUYERS_READ), validate(listBuyersSchema), listBuyers);
router.get('/:id', requirePermissions(PERMISSIONS.BUYERS_READ), validate(buyerIdParamSchema), getBuyer);
router.patch('/:id', requirePermissions(PERMISSIONS.BUYERS_WRITE), validate(updateBuyerSchema), updateBuyer);
router.delete('/:id', requirePermissions(PERMISSIONS.BUYERS_DELETE), validate(buyerIdParamSchema), deleteBuyer);
router.get(
  '/:id/activities',
  requirePermissions(PERMISSIONS.BUYERS_READ),
  validate(buyerActivitiesSchema),
  getBuyerActivities
);

export default router;
