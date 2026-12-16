import { env } from '../config/environment.js';
import { documentService } from '../services/document.service.js';
import { documentVersionService } from '../services/documentVersion.service.js';
import { LocalStorageProvider } from '../services/storage/localStorage.provider.js';
import { getStorageProvider } from '../services/storage/storage.factory.js';
import { ApiError } from '../utils/ApiError.js';
import { sendCreated, sendSuccess } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { extractRequestMeta } from '../utils/requestMeta.js';

export const createUploadIntent = asyncHandler(async (req, res) => {
  const result = await documentService.createUploadIntent({
    companyId: req.companyContext.companyId,
    userId: req.user.id,
    payload: req.body,
    requestMeta: extractRequestMeta(req)
  });

  return sendCreated(res, {
    message: 'Document upload intent created',
    data: result
  });
});

export const uploadContentMultipart = asyncHandler(async (req, res) => {
  const versionNumber = req.query.version ? Number.parseInt(req.query.version, 10) : null;
  const result = await documentService.uploadContentMultipart({
    companyId: req.companyContext.companyId,
    documentId: req.params.id,
    userId: req.user.id,
    file: req.file,
    versionNumber
  });

  return sendSuccess(res, {
    message: 'File content uploaded to staging storage',
    data: result
  });
});

export const completeUpload = asyncHandler(async (req, res) => {
  const result = await documentService.completeUpload({
    companyId: req.companyContext.companyId,
    documentId: req.params.id,
    userId: req.user.id,
    payload: req.body,
    requestMeta: extractRequestMeta(req)
  });

  return sendSuccess(res, {
    message: 'Document upload verified and finalized',
    data: result
  });
});

export const listDocuments = asyncHandler(async (req, res) => {
  const { items, meta } = await documentService.listDocuments({
    companyId: req.companyContext.companyId,
    query: req.query
  });

  return sendSuccess(res, {
    message: 'Documents retrieved successfully',
    data: { documents: items },
    meta
  });
});

export const getDocument = asyncHandler(async (req, res) => {
  const result = await documentService.getDocumentById({
    companyId: req.companyContext.companyId,
    documentId: req.params.id
  });

  return sendSuccess(res, {
    message: 'Document retrieved successfully',
    data: result
  });
});

export const getDownloadUrl = asyncHandler(async (req, res) => {
  const result = await documentService.generateDownloadUrl({
    companyId: req.companyContext.companyId,
    documentId: req.params.id,
    userId: req.user.id,
    versionNumber: req.query.version || null,
    requestMeta: extractRequestMeta(req)
  });

  return sendSuccess(res, {
    message: 'Signed download URL generated',
    data: result
  });
});

export const listDocumentVersions = asyncHandler(async (req, res) => {
  const versions = await documentVersionService.listVersions({
    companyId: req.companyContext.companyId,
    documentId: req.params.id
  });

  return sendSuccess(res, {
    message: 'Document versions retrieved successfully',
    data: { versions }
  });
});

export const createNewVersion = asyncHandler(async (req, res) => {
  const result = await documentVersionService.createNewVersionIntent({
    companyId: req.companyContext.companyId,
    documentId: req.params.id,
    userId: req.user.id,
    payload: req.body,
    requestMeta: extractRequestMeta(req)
  });

  return sendCreated(res, {
    message: 'New document version upload intent created',
    data: result
  });
});

export const updateDocument = asyncHandler(async (req, res) => {
  const document = await documentService.updateDocument({
    companyId: req.companyContext.companyId,
    documentId: req.params.id,
    userId: req.user.id,
    updates: req.body,
    requestMeta: extractRequestMeta(req)
  });

  return sendSuccess(res, {
    message: 'Document updated successfully',
    data: { document }
  });
});

export const approveDocument = asyncHandler(async (req, res) => {
  const document = await documentService.approveDocument({
    companyId: req.companyContext.companyId,
    documentId: req.params.id,
    userId: req.user.id,
    comment: req.body?.comment,
    requestMeta: extractRequestMeta(req)
  });

  return sendSuccess(res, {
    message: 'Document approved successfully',
    data: { document }
  });
});

export const rejectDocument = asyncHandler(async (req, res) => {
  const document = await documentService.rejectDocument({
    companyId: req.companyContext.companyId,
    documentId: req.params.id,
    userId: req.user.id,
    reason: req.body.reason,
    requestMeta: extractRequestMeta(req)
  });

  return sendSuccess(res, {
    message: 'Document rejected',
    data: { document }
  });
});

export const archiveDocument = asyncHandler(async (req, res) => {
  const document = await documentService.archiveDocument({
    companyId: req.companyContext.companyId,
    documentId: req.params.id,
    userId: req.user.id,
    reason: req.body?.reason,
    requestMeta: extractRequestMeta(req)
  });

  return sendSuccess(res, {
    message: 'Document archived successfully',
    data: { document }
  });
});

export const deleteDocument = asyncHandler(async (req, res) => {
  await documentService.deleteDocument({
    companyId: req.companyContext.companyId,
    documentId: req.params.id,
    userId: req.user.id,
    requestMeta: extractRequestMeta(req)
  });

  return sendSuccess(res, {
    message: 'Document deleted successfully',
    data: null
  });
});

export const linkEntity = asyncHandler(async (req, res) => {
  const document = await documentService.linkEntity({
    companyId: req.companyContext.companyId,
    documentId: req.params.id,
    userId: req.user.id,
    entityType: req.body.entityType,
    entityId: req.body.entityId,
    requestMeta: extractRequestMeta(req)
  });

  return sendSuccess(res, {
    message: 'Business entity linked to document',
    data: { document }
  });
});

export const unlinkEntity = asyncHandler(async (req, res) => {
  const document = await documentService.unlinkEntity({
    companyId: req.companyContext.companyId,
    documentId: req.params.id,
    userId: req.user.id,
    entityType: req.body.entityType,
    entityId: req.body.entityId,
    requestMeta: extractRequestMeta(req)
  });

  return sendSuccess(res, {
    message: 'Business entity unlinked from document',
    data: { document }
  });
});

export const listDocumentsByEntity = asyncHandler(async (req, res) => {
  const { items, meta } = await documentService.listDocumentsByEntity({
    companyId: req.companyContext.companyId,
    entityType: req.params.entityType,
    entityId: req.params.entityId,
    query: req.query
  });

  return sendSuccess(res, {
    message: 'Entity documents retrieved successfully',
    data: { documents: items },
    meta
  });
});

export const getDocumentActivities = asyncHandler(async (req, res) => {
  const activities = await documentService.getDocumentActivities({
    companyId: req.companyContext.companyId,
    documentId: req.params.id,
    query: req.query
  });

  return sendSuccess(res, {
    message: 'Document activities retrieved successfully',
    data: activities
  });
});

/**
 * Signed local storage upload endpoint (used only when STORAGE_PROVIDER=local).
 */
export const handleSignedLocalUpload = asyncHandler(async (req, res) => {
  const storage = getStorageProvider();
  if (!(storage instanceof LocalStorageProvider)) {
    throw ApiError.badRequest(
      'Local signed upload endpoint is unavailable for remote storage providers',
      'LOCAL_STORAGE_DISABLED'
    );
  }

  const tokenPayload = storage.verifySignedToken(req.query.token, 'upload');
  const bodyBuffer = Buffer.isBuffer(req.body) ? req.body : Buffer.from([]);

  if (bodyBuffer.length === 0) {
    throw ApiError.unprocessable('Empty upload payload', 'EMPTY_FILE');
  }
  if (bodyBuffer.length > (tokenPayload.maxFileSize || env.maxDocumentSizeBytes)) {
    throw ApiError.unprocessable('Uploaded payload exceeds authorized size', 'FILE_TOO_LARGE');
  }

  await storage.upload({
    storageKey: tokenPayload.storageKey,
    buffer: bodyBuffer,
    contentType: tokenPayload.contentType
  });

  return sendSuccess(res, {
    message: 'File uploaded to local storage',
    data: { uploadedBytes: bodyBuffer.length }
  });
});

/**
 * Signed local storage download endpoint (used only when STORAGE_PROVIDER=local).
 */
export const handleSignedLocalDownload = asyncHandler(async (req, res) => {
  const storage = getStorageProvider();
  if (!(storage instanceof LocalStorageProvider)) {
    throw ApiError.badRequest(
      'Local signed download endpoint is unavailable for remote storage providers',
      'LOCAL_STORAGE_DISABLED'
    );
  }

  const tokenPayload = storage.verifySignedToken(req.query.token, 'download');
  const buffer = await storage.getObjectBuffer(tokenPayload.storageKey);

  const safeName = String(tokenPayload.fileName || 'document').replace(/["\\\r\n]/g, '_');
  res.setHeader('Content-Type', tokenPayload.contentType || 'application/octet-stream');
  res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'private, no-store');

  return res.status(200).send(buffer);
});
