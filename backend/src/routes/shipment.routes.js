import { Router } from 'express';
import { PERMISSIONS } from '../constants/roles.js';
import {
  addShipmentMilestone,
  createShipment,
  deleteShipment,
  getShipment,
  getShipmentActivities,
  listShipmentMilestones,
  listShipments,
  updateShipment,
  updateShipmentMilestone
} from '../controllers/shipment.controller.js';
import { authenticate } from '../middleware/authenticate.js';
import { requirePermissions } from '../middleware/authorize.js';
import { resolveTenantContext } from '../middleware/tenantContext.js';
import { validate } from '../middleware/validate.js';
import {
  createMilestoneSchema,
  createShipmentSchema,
  listShipmentsSchema,
  shipmentActivitiesSchema,
  shipmentIdParamSchema,
  updateMilestoneSchema,
  updateShipmentSchema
} from '../validators/shipment.validator.js';

const router = Router();

router.use(authenticate);
router.use(resolveTenantContext({ source: 'header', optionalForSuperAdmin: false }));

router.post('/', requirePermissions(PERMISSIONS.SHIPMENTS_WRITE), validate(createShipmentSchema), createShipment);
router.get('/', requirePermissions(PERMISSIONS.SHIPMENTS_READ), validate(listShipmentsSchema), listShipments);
router.get('/:id', requirePermissions(PERMISSIONS.SHIPMENTS_READ), validate(shipmentIdParamSchema), getShipment);
router.patch('/:id', requirePermissions(PERMISSIONS.SHIPMENTS_WRITE), validate(updateShipmentSchema), updateShipment);
router.delete('/:id', requirePermissions(PERMISSIONS.SHIPMENTS_DELETE), validate(shipmentIdParamSchema), deleteShipment);

router.post(
  '/:id/milestones',
  requirePermissions(PERMISSIONS.SHIPMENTS_WRITE),
  validate(createMilestoneSchema),
  addShipmentMilestone
);
router.get(
  '/:id/milestones',
  requirePermissions(PERMISSIONS.SHIPMENTS_READ),
  validate(shipmentIdParamSchema),
  listShipmentMilestones
);
router.patch(
  '/:id/milestones/:milestoneId',
  requirePermissions(PERMISSIONS.SHIPMENTS_WRITE),
  validate(updateMilestoneSchema),
  updateShipmentMilestone
);
router.get(
  '/:id/activities',
  requirePermissions(PERMISSIONS.SHIPMENTS_READ),
  validate(shipmentActivitiesSchema),
  getShipmentActivities
);

export default router;
