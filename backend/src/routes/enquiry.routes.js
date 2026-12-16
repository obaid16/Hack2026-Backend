import { Router } from 'express';
import { PERMISSIONS } from '../constants/roles.js';
import {
  convertEnquiryToQuotation,
  createEnquiry,
  deleteEnquiry,
  getEnquiry,
  listEnquiries,
  updateEnquiry
} from '../controllers/enquiry.controller.js';
import { authenticate } from '../middleware/authenticate.js';
import { requirePermissions } from '../middleware/authorize.js';
import { resolveTenantContext } from '../middleware/tenantContext.js';
import { validate } from '../middleware/validate.js';
import {
  convertEnquiryToQuotationSchema,
  createEnquirySchema,
  enquiryIdParamSchema,
  listEnquiriesSchema,
  updateEnquirySchema
} from '../validators/enquiry.validator.js';

const router = Router();

router.use(authenticate);
router.use(resolveTenantContext({ source: 'header', optionalForSuperAdmin: false }));

router.post('/', requirePermissions(PERMISSIONS.ENQUIRIES_WRITE), validate(createEnquirySchema), createEnquiry);
router.get('/', requirePermissions(PERMISSIONS.ENQUIRIES_READ), validate(listEnquiriesSchema), listEnquiries);
router.get('/:id', requirePermissions(PERMISSIONS.ENQUIRIES_READ), validate(enquiryIdParamSchema), getEnquiry);
router.patch('/:id', requirePermissions(PERMISSIONS.ENQUIRIES_WRITE), validate(updateEnquirySchema), updateEnquiry);
router.delete('/:id', requirePermissions(PERMISSIONS.ENQUIRIES_DELETE), validate(enquiryIdParamSchema), deleteEnquiry);
router.post(
  '/:id/convert-to-quotation',
  requirePermissions(PERMISSIONS.ENQUIRIES_CONVERT, PERMISSIONS.QUOTATIONS_WRITE),
  validate(convertEnquiryToQuotationSchema),
  convertEnquiryToQuotation
);

export default router;
