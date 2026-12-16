import { Router } from 'express';
import { PERMISSIONS } from '../constants/roles.js';
import {
  approveGeneratedDocument,
  archiveGeneratedDocument,
  generateDocument,
  getGeneratedDocument,
  getGeneratedDocumentDownloadUrl,
  getGeneratedDocumentPreview,
  getGeneratedDocumentVersions,
  getSupportedTypes,
  listGeneratedDocuments,
  previewGeneration,
  regenerateDocument,
  rejectGeneratedDocument,
  updateGeneratedDocument
} from '../controllers/documentGeneration.controller.js';
import { authenticate } from '../middleware/authenticate.js';
import { requirePermissions } from '../middleware/authorize.js';
import { resolveTenantContext } from '../middleware/tenantContext.js';
import { validate } from '../middleware/validate.js';
import {
  approveGeneratedDocSchema,
  archiveGeneratedDocSchema,
  generatedDocIdParamSchema,
  listGeneratedDocsSchema,
  previewOrGenerateSchema,
  regenerateDocSchema,
  rejectGeneratedDocSchema,
  updateGeneratedDocSchema
} from '../validators/documentGeneration.validator.js';

const router = Router();

router.use(authenticate);
router.use(resolveTenantContext({ source: 'header', optionalForSuperAdmin: false }));

router.get(
  '/supported-types',
  requirePermissions(PERMISSIONS.DOCUMENT_GENERATION_VIEW),
  getSupportedTypes
);

router.post(
  '/preview',
  requirePermissions(PERMISSIONS.DOCUMENT_GENERATION_CREATE),
  validate(previewOrGenerateSchema),
  previewGeneration
);

router.post(
  '/generate',
  requirePermissions(PERMISSIONS.DOCUMENT_GENERATION_CREATE),
  validate(previewOrGenerateSchema),
  generateDocument
);

router.get(
  '/',
  requirePermissions(PERMISSIONS.DOCUMENT_GENERATION_VIEW),
  validate(listGeneratedDocsSchema),
  listGeneratedDocuments
);

router.get(
  '/:id',
  requirePermissions(PERMISSIONS.DOCUMENT_GENERATION_VIEW),
  validate(generatedDocIdParamSchema),
  getGeneratedDocument
);

router.get(
  '/:id/preview',
  requirePermissions(PERMISSIONS.DOCUMENT_GENERATION_VIEW),
  validate(generatedDocIdParamSchema),
  getGeneratedDocumentPreview
);

router.get(
  '/:id/download-url',
  requirePermissions(PERMISSIONS.DOCUMENT_GENERATION_DOWNLOAD),
  validate(generatedDocIdParamSchema),
  getGeneratedDocumentDownloadUrl
);

router.get(
  '/:id/versions',
  requirePermissions(PERMISSIONS.DOCUMENT_GENERATION_VIEW),
  validate(generatedDocIdParamSchema),
  getGeneratedDocumentVersions
);

router.post(
  '/:id/regenerate',
  requirePermissions(PERMISSIONS.DOCUMENT_GENERATION_CREATE),
  validate(regenerateDocSchema),
  regenerateDocument
);

router.patch(
  '/:id',
  requirePermissions(PERMISSIONS.DOCUMENT_GENERATION_UPDATE),
  validate(updateGeneratedDocSchema),
  updateGeneratedDocument
);

router.post(
  '/:id/approve',
  requirePermissions(PERMISSIONS.DOCUMENT_GENERATION_APPROVE),
  validate(approveGeneratedDocSchema),
  approveGeneratedDocument
);

router.post(
  '/:id/reject',
  requirePermissions(PERMISSIONS.DOCUMENT_GENERATION_APPROVE),
  validate(rejectGeneratedDocSchema),
  rejectGeneratedDocument
);

router.post(
  '/:id/archive',
  requirePermissions(PERMISSIONS.DOCUMENT_GENERATION_ARCHIVE),
  validate(archiveGeneratedDocSchema),
  archiveGeneratedDocument
);

export default router;
