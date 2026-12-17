import express, { Router } from 'express';
import multer from 'multer';
import { env } from '../config/environment.js';
import { PERMISSIONS } from '../constants/roles.js';
import {
  approveDocument,
  archiveDocument,
  completeUpload,
  createNewVersion,
  createUploadIntent,
  deleteDocument,
  getDocument,
  getDocumentActivities,
  getDownloadUrl,
  handleSignedLocalDownload,
  handleSignedLocalUpload,
  linkEntity,
  listDocuments,
  listDocumentsByEntity,
  listDocumentVersions,
  rejectDocument,
  unlinkEntity,
  updateDocument,
  uploadContentMultipart
} from '../controllers/document.controller.js';
import { authenticate } from '../middleware/authenticate.js';
import { requirePermissions } from '../middleware/authorize.js';
import { resolveTenantContext } from '../middleware/tenantContext.js';
import { validate } from '../middleware/validate.js';
import { ApiError } from '../utils/ApiError.js';
import {
  approveDocumentSchema,
  archiveDocumentSchema,
  completeUploadSchema,
  documentActivitiesSchema,
  documentIdParamSchema,
  downloadUrlSchema,
  entityParamsSchema,
  linkEntitySchema,
  listDocumentsSchema,
  newVersionSchema,
  rejectDocumentSchema,
  updateDocumentSchema,
  uploadIntentSchema
} from '../validators/document.validator.js';

const router = Router();

const uploadMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: env.maxDocumentSizeBytes,
    files: 1
  }
});

function handleMulterUpload(req, res, next) {
  uploadMiddleware.single('file')(req, res, (err) => {
    if (err) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return next(
          ApiError.unprocessable(
            `File size exceeds maximum limit of ${env.MAX_DOCUMENT_SIZE_MB} MB`,
            'FILE_TOO_LARGE'
          )
        );
      }
      return next(ApiError.badRequest(err.message || 'Multipart upload failed', 'UPLOAD_ERROR'));
    }
    return next();
  });
}

// HMAC-signed local storage transfer endpoints (token-authenticated, no client storage keys)
router.put(
  '/storage/upload',
  express.raw({ type: '*/*', limit: `${env.MAX_DOCUMENT_SIZE_MB}mb` }),
  handleSignedLocalUpload
);
router.get('/storage/download', handleSignedLocalDownload);

// All metadata and lifecycle routes require JWT + active company membership
router.use(authenticate);
router.use(resolveTenantContext({ source: 'header', optionalForSuperAdmin: false }));

// Upload & Completion
router.post(
  '/upload-intent',
  requirePermissions(PERMISSIONS.DOCUMENTS_UPLOAD),
  validate(uploadIntentSchema),
  createUploadIntent
);
router.put(
  '/:id/upload-content',
  requirePermissions(PERMISSIONS.DOCUMENTS_UPLOAD),
  validate(documentIdParamSchema),
  handleMulterUpload,
  uploadContentMultipart
);
router.post(
  '/:id/complete-upload',
  requirePermissions(PERMISSIONS.DOCUMENTS_UPLOAD),
  validate(completeUploadSchema),
  completeUpload
);

// Entity-scoped document lookup (defined before /:id to avoid route collision)
router.get(
  '/entity/:entityType/:entityId',
  requirePermissions(PERMISSIONS.DOCUMENTS_VIEW),
  validate(entityParamsSchema),
  listDocumentsByEntity
);

// Retrieval
router.get(
  '/',
  requirePermissions(PERMISSIONS.DOCUMENTS_VIEW),
  validate(listDocumentsSchema),
  listDocuments
);
router.get(
  '/:id',
  requirePermissions(PERMISSIONS.DOCUMENTS_VIEW),
  validate(documentIdParamSchema),
  getDocument
);
router.get(
  '/:id/download-url',
  requirePermissions(PERMISSIONS.DOCUMENTS_DOWNLOAD),
  validate(downloadUrlSchema),
  getDownloadUrl
);
router.get(
  '/:id/versions',
  requirePermissions(PERMISSIONS.DOCUMENTS_VIEW),
  validate(documentIdParamSchema),
  listDocumentVersions
);
router.get(
  '/:id/activities',
  requirePermissions(PERMISSIONS.DOCUMENTS_VIEW),
  validate(documentActivitiesSchema),
  getDocumentActivities
);

// Modification & Versioning
router.patch(
  '/:id',
  requirePermissions(PERMISSIONS.DOCUMENTS_UPDATE),
  validate(updateDocumentSchema),
  updateDocument
);
router.post(
  '/:id/new-version',
  requirePermissions(PERMISSIONS.DOCUMENTS_MANAGE_VERSIONS),
  validate(newVersionSchema),
  createNewVersion
);

// Lifecycle
router.post(
  '/:id/approve',
  requirePermissions(PERMISSIONS.DOCUMENTS_APPROVE),
  validate(approveDocumentSchema),
  approveDocument
);
router.post(
  '/:id/reject',
  requirePermissions(PERMISSIONS.DOCUMENTS_APPROVE),
  validate(rejectDocumentSchema),
  rejectDocument
);
router.post(
  '/:id/archive',
  requirePermissions(PERMISSIONS.DOCUMENTS_ARCHIVE),
  validate(archiveDocumentSchema),
  archiveDocument
);
router.delete(
  '/:id',
  requirePermissions(PERMISSIONS.DOCUMENTS_DELETE),
  validate(documentIdParamSchema),
  deleteDocument
);

// Entity Linking
router.post(
  '/:id/link',
  requirePermissions(PERMISSIONS.DOCUMENTS_UPDATE),
  validate(linkEntitySchema),
  linkEntity
);
router.delete(
  '/:id/link',
  requirePermissions(PERMISSIONS.DOCUMENTS_UPDATE),
  validate(linkEntitySchema),
  unlinkEntity
);

export default router;
