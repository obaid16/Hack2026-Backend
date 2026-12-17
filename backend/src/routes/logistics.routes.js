import { Router } from 'express';
import { PERMISSIONS } from '../constants/roles.js';
import {
  deleteShipmentTracking,
  getLogisticsProviders,
  getShipmentTracking,
  listShipmentTrackingEvents,
  listShipmentTrackings,
  registerShipmentTracking,
  syncShipmentTracking
} from '../controllers/automation.controller.js';
import { authenticate } from '../middleware/authenticate.js';
import { requirePermissions } from '../middleware/authorize.js';
import { resolveTenantContext } from '../middleware/tenantContext.js';
import { validate } from '../middleware/validate.js';
import {
  idParamSchema,
  listTrackingsSchema,
  registerTrackingSchema
} from '../validators/automation.validator.js';

const router = Router();
router.use(authenticate, resolveTenantContext({ source: 'header' }));

router.get('/providers', requirePermissions(PERMISSIONS.SHIPMENT_TRACKING_VIEW), getLogisticsProviders);
router.post('/trackings', requirePermissions(PERMISSIONS.SHIPMENT_TRACKING_MANAGE), validate(registerTrackingSchema), registerShipmentTracking);
router.get('/trackings', requirePermissions(PERMISSIONS.SHIPMENT_TRACKING_VIEW), validate(listTrackingsSchema), listShipmentTrackings);
router.get('/trackings/:id', requirePermissions(PERMISSIONS.SHIPMENT_TRACKING_VIEW), validate(idParamSchema), getShipmentTracking);
router.post('/trackings/:id/sync', requirePermissions(PERMISSIONS.SHIPMENT_TRACKING_MANAGE), validate(idParamSchema), syncShipmentTracking);
router.get('/trackings/:id/events', requirePermissions(PERMISSIONS.SHIPMENT_TRACKING_VIEW), validate(idParamSchema), listShipmentTrackingEvents);
router.delete('/trackings/:id', requirePermissions(PERMISSIONS.SHIPMENT_TRACKING_MANAGE), validate(idParamSchema), deleteShipmentTracking);

export default router;
