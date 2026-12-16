import { Router } from 'express';
import { PERMISSIONS } from '../constants/roles.js';
import {
  approveQuotation,
  convertQuotationToOrder,
  createQuotation,
  deleteQuotation,
  getQuotation,
  getQuotationVersions,
  listQuotations,
  rejectQuotation,
  updateQuotation
} from '../controllers/quotation.controller.js';
import { authenticate } from '../middleware/authenticate.js';
import { requirePermissions } from '../middleware/authorize.js';
import { resolveTenantContext } from '../middleware/tenantContext.js';
import { validate } from '../middleware/validate.js';
import {
  approveQuotationSchema,
  convertQuotationToOrderSchema,
  createQuotationSchema,
  listQuotationsSchema,
  quotationIdParamSchema,
  rejectQuotationSchema,
  updateQuotationSchema
} from '../validators/quotation.validator.js';

const router = Router();

router.use(authenticate);
router.use(resolveTenantContext({ source: 'header', optionalForSuperAdmin: false }));

router.post('/', requirePermissions(PERMISSIONS.QUOTATIONS_WRITE), validate(createQuotationSchema), createQuotation);
router.get('/', requirePermissions(PERMISSIONS.QUOTATIONS_READ), validate(listQuotationsSchema), listQuotations);
router.get('/:id', requirePermissions(PERMISSIONS.QUOTATIONS_READ), validate(quotationIdParamSchema), getQuotation);
router.patch('/:id', requirePermissions(PERMISSIONS.QUOTATIONS_WRITE), validate(updateQuotationSchema), updateQuotation);
router.delete('/:id', requirePermissions(PERMISSIONS.QUOTATIONS_DELETE), validate(quotationIdParamSchema), deleteQuotation);

router.post(
  '/:id/approve',
  requirePermissions(PERMISSIONS.QUOTATIONS_APPROVE),
  validate(approveQuotationSchema),
  approveQuotation
);
router.post(
  '/:id/reject',
  requirePermissions(PERMISSIONS.QUOTATIONS_APPROVE),
  validate(rejectQuotationSchema),
  rejectQuotation
);
router.post(
  '/:id/convert-to-order',
  requirePermissions(PERMISSIONS.QUOTATIONS_CONVERT, PERMISSIONS.ORDERS_WRITE),
  validate(convertQuotationToOrderSchema),
  convertQuotationToOrder
);
router.get(
  '/:id/versions',
  requirePermissions(PERMISSIONS.QUOTATIONS_READ),
  validate(quotationIdParamSchema),
  getQuotationVersions
);

export default router;
