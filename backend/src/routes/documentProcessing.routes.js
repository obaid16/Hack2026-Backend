import { Router } from 'express';
import { PERMISSIONS } from '../constants/roles.js';
import {
  approveExtractedField,
  approveExtraction,
  cancelProcessing,
  getProcessing,
  getProcessingResult,
  getProcessingReview,
  listDocumentProcessings,
  rejectExtractedField,
  rejectExtraction,
  retryProcessing,
  triggerDocumentProcessing,
  updateExtractedField
} from '../controllers/documentProcessing.controller.js';
import { authenticate } from '../middleware/authenticate.js';
import { requirePermissions } from '../middleware/authorize.js';
import { resolveTenantContext } from '../middleware/tenantContext.js';
import { validate } from '../middleware/validate.js';
import {
  approveExtractionSchema,
  approveFieldSchema,
  listDocumentProcessingsSchema,
  processingIdParamSchema,
  rejectExtractionSchema,
  rejectFieldSchema,
  triggerProcessingSchema,
  updateFieldSchema
} from '../validators/documentProcessing.validator.js';

const router = Router();

router.use(authenticate);
router.use(resolveTenantContext({ source: 'header', optionalForSuperAdmin: false }));

// Processing triggers & job inspection
router.post(
  '/documents/:documentId/process',
  requirePermissions(PERMISSIONS.AI_PROCESS_DOCUMENT),
  validate(triggerProcessingSchema),
  triggerDocumentProcessing
);
router.get(
  '/documents/:documentId/processings',
  requirePermissions(PERMISSIONS.AI_READ_PROCESSING),
  validate(listDocumentProcessingsSchema),
  listDocumentProcessings
);
router.get(
  '/processings/:processingId',
  requirePermissions(PERMISSIONS.AI_READ_PROCESSING),
  validate(processingIdParamSchema),
  getProcessing
);
router.get(
  '/processings/:processingId/result',
  requirePermissions(PERMISSIONS.AI_READ_PROCESSING),
  validate(processingIdParamSchema),
  getProcessingResult
);
router.post(
  '/processings/:processingId/retry',
  requirePermissions(PERMISSIONS.AI_PROCESS_DOCUMENT),
  validate(processingIdParamSchema),
  retryProcessing
);
router.post(
  '/processings/:processingId/cancel',
  requirePermissions(PERMISSIONS.AI_PROCESS_DOCUMENT),
  validate(processingIdParamSchema),
  cancelProcessing
);

// Human Review workflow
router.get(
  '/processings/:processingId/review',
  requirePermissions(PERMISSIONS.AI_READ_PROCESSING),
  validate(processingIdParamSchema),
  getProcessingReview
);
router.patch(
  '/processings/:processingId/fields/:fieldId',
  requirePermissions(PERMISSIONS.AI_REVIEW_EXTRACTION),
  validate(updateFieldSchema),
  updateExtractedField
);
router.post(
  '/processings/:processingId/fields/:fieldId/approve',
  requirePermissions(PERMISSIONS.AI_REVIEW_EXTRACTION),
  validate(approveFieldSchema),
  approveExtractedField
);
router.post(
  '/processings/:processingId/fields/:fieldId/reject',
  requirePermissions(PERMISSIONS.AI_REVIEW_EXTRACTION),
  validate(rejectFieldSchema),
  rejectExtractedField
);
router.post(
  '/processings/:processingId/approve',
  requirePermissions(PERMISSIONS.AI_APPROVE_EXTRACTION),
  validate(approveExtractionSchema),
  approveExtraction
);
router.post(
  '/processings/:processingId/reject',
  requirePermissions(PERMISSIONS.AI_APPROVE_EXTRACTION),
  validate(rejectExtractionSchema),
  rejectExtraction
);

export default router;
