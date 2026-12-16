import { Router } from 'express';
import { PERMISSIONS } from '../constants/roles.js';
import {
  createSupplier,
  deleteSupplier,
  getSupplier,
  getSupplierActivities,
  listSuppliers,
  updateSupplier
} from '../controllers/supplier.controller.js';
import { authenticate } from '../middleware/authenticate.js';
import { requirePermissions } from '../middleware/authorize.js';
import { resolveTenantContext } from '../middleware/tenantContext.js';
import { validate } from '../middleware/validate.js';
import {
  createSupplierSchema,
  listSuppliersSchema,
  supplierActivitiesSchema,
  supplierIdParamSchema,
  updateSupplierSchema
} from '../validators/supplier.validator.js';

const router = Router();

router.use(authenticate);
router.use(resolveTenantContext({ source: 'header', optionalForSuperAdmin: false }));

router.post('/', requirePermissions(PERMISSIONS.SUPPLIERS_WRITE), validate(createSupplierSchema), createSupplier);
router.get('/', requirePermissions(PERMISSIONS.SUPPLIERS_READ), validate(listSuppliersSchema), listSuppliers);
router.get('/:id', requirePermissions(PERMISSIONS.SUPPLIERS_READ), validate(supplierIdParamSchema), getSupplier);
router.patch('/:id', requirePermissions(PERMISSIONS.SUPPLIERS_WRITE), validate(updateSupplierSchema), updateSupplier);
router.delete('/:id', requirePermissions(PERMISSIONS.SUPPLIERS_DELETE), validate(supplierIdParamSchema), deleteSupplier);
router.get(
  '/:id/activities',
  requirePermissions(PERMISSIONS.SUPPLIERS_READ),
  validate(supplierActivitiesSchema),
  getSupplierActivities
);

export default router;
