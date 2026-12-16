import { Router } from 'express';
import { PERMISSIONS } from '../constants/roles.js';
import {
  compareOrderPo,
  confirmOrder,
  createOrder,
  deleteOrder,
  getOrder,
  getOrderShipments,
  listOrders,
  updateOrder
} from '../controllers/order.controller.js';
import { authenticate } from '../middleware/authenticate.js';
import { requirePermissions } from '../middleware/authorize.js';
import { resolveTenantContext } from '../middleware/tenantContext.js';
import { validate } from '../middleware/validate.js';
import {
  comparePoSchema,
  confirmOrderSchema,
  createOrderSchema,
  listOrdersSchema,
  orderIdParamSchema,
  orderShipmentsSchema,
  updateOrderSchema
} from '../validators/order.validator.js';

const router = Router();

router.use(authenticate);
router.use(resolveTenantContext({ source: 'header', optionalForSuperAdmin: false }));

router.post('/', requirePermissions(PERMISSIONS.ORDERS_WRITE), validate(createOrderSchema), createOrder);
router.get('/', requirePermissions(PERMISSIONS.ORDERS_READ), validate(listOrdersSchema), listOrders);
router.get('/:id', requirePermissions(PERMISSIONS.ORDERS_READ), validate(orderIdParamSchema), getOrder);
router.patch('/:id', requirePermissions(PERMISSIONS.ORDERS_WRITE), validate(updateOrderSchema), updateOrder);
router.delete('/:id', requirePermissions(PERMISSIONS.ORDERS_DELETE), validate(orderIdParamSchema), deleteOrder);

router.post(
  '/:id/compare-po',
  requirePermissions(PERMISSIONS.ORDERS_WRITE),
  validate(comparePoSchema),
  compareOrderPo
);
router.post(
  '/:id/confirm',
  requirePermissions(PERMISSIONS.ORDERS_CONFIRM),
  validate(confirmOrderSchema),
  confirmOrder
);
router.get(
  '/:id/shipments',
  requirePermissions(PERMISSIONS.ORDERS_READ, PERMISSIONS.SHIPMENTS_READ),
  validate(orderShipmentsSchema),
  getOrderShipments
);

export default router;
