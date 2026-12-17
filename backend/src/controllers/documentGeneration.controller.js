import { documentGenerationService } from '../services/document-generation/documentGeneration.service.js';
import { sendCreated, sendSuccess } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { extractRequestMeta } from '../utils/requestMeta.js';

export const getSupportedTypes = asyncHandler(async (_req, res) => {
  const types = documentGenerationService.getSupportedTypes();
  return sendSuccess(res, {
    message: 'Supported document generation types retrieved',
    data: types
  });
});

export const previewGeneration = asyncHandler(async (req, res) => {
  const preview = await documentGenerationService.previewGeneration({
    companyId: req.companyContext.companyId,
    userId: req.user.id,
    payload: req.body,
    requestMeta: extractRequestMeta(req)
  });

  return sendSuccess(res, {
    message: 'Generation preview prepared',
    data: preview
  });
});

export const generateDocument = asyncHandler(async (req, res) => {
  const generatedDocument = await documentGenerationService.generateDocument({
    companyId: req.companyContext.companyId,
    userId: req.user.id,
    payload: req.body,
    requestMeta: extractRequestMeta(req)
  });

  return sendCreated(res, {
    message:
      generatedDocument.status === 'NEEDS_INFORMATION'
        ? 'Draft saved with missing fields requiring user input'
        : 'Document generated and stored securely',
    data: { generatedDocument }
  });
});

export const listGeneratedDocuments = asyncHandler(async (req, res) => {
  const { items, meta } = await documentGenerationService.listGeneratedDocuments({
    companyId: req.companyContext.companyId,
    query: req.query
  });

  return sendSuccess(res, {
    message: 'Generated documents retrieved',
    data: { generatedDocuments: items },
    meta
  });
});

export const getGeneratedDocument = asyncHandler(async (req, res) => {
  const generatedDocument = await documentGenerationService.getGeneratedDocumentById({
    companyId: req.companyContext.companyId,
    generatedDocumentId: req.params.id
  });

  return sendSuccess(res, {
    message: 'Generated document retrieved',
    data: { generatedDocument }
  });
});

export const getGeneratedDocumentPreview = asyncHandler(async (req, res) => {
  const result = await documentGenerationService.getExistingPreview({
    companyId: req.companyContext.companyId,
    generatedDocumentId: req.params.id
  });

  return sendSuccess(res, {
    message: 'Generated document preview retrieved',
    data: result
  });
});

export const getGeneratedDocumentDownloadUrl = asyncHandler(async (req, res) => {
  const download = await documentGenerationService.getDownloadUrl({
    companyId: req.companyContext.companyId,
    generatedDocumentId: req.params.id,
    userId: req.user.id,
    requestMeta: extractRequestMeta(req)
  });

  return sendSuccess(res, {
    message: 'Signed download URL generated',
    data: download
  });
});

export const getGeneratedDocumentVersions = asyncHandler(async (req, res) => {
  const versions = await documentGenerationService.getVersions({
    companyId: req.companyContext.companyId,
    generatedDocumentId: req.params.id
  });

  return sendSuccess(res, {
    message: 'Generated document versions retrieved',
    data: { versions }
  });
});

export const regenerateDocument = asyncHandler(async (req, res) => {
  const generatedDocument = await documentGenerationService.regenerateDocument({
    companyId: req.companyContext.companyId,
    generatedDocumentId: req.params.id,
    userId: req.user.id,
    payload: req.body,
    requestMeta: extractRequestMeta(req)
  });

  return sendCreated(res, {
    message: 'Document regenerated as a new version',
    data: { generatedDocument }
  });
});

export const updateGeneratedDocument = asyncHandler(async (req, res) => {
  const generatedDocument = await documentGenerationService.updateGeneratedDocument({
    companyId: req.companyContext.companyId,
    generatedDocumentId: req.params.id,
    userId: req.user.id,
    payload: req.body,
    requestMeta: extractRequestMeta(req)
  });

  return sendSuccess(res, {
    message: 'Generated document updated',
    data: { generatedDocument }
  });
});

export const approveGeneratedDocument = asyncHandler(async (req, res) => {
  const generatedDocument = await documentGenerationService.approve({
    companyId: req.companyContext.companyId,
    generatedDocumentId: req.params.id,
    userId: req.user.id,
    comment: req.body?.comment,
    requestMeta: extractRequestMeta(req)
  });

  return sendSuccess(res, {
    message: 'Generated document approved',
    data: { generatedDocument }
  });
});

export const rejectGeneratedDocument = asyncHandler(async (req, res) => {
  const generatedDocument = await documentGenerationService.reject({
    companyId: req.companyContext.companyId,
    generatedDocumentId: req.params.id,
    userId: req.user.id,
    reason: req.body.reason,
    requestMeta: extractRequestMeta(req)
  });

  return sendSuccess(res, {
    message: 'Generated document rejected',
    data: { generatedDocument }
  });
});

export const archiveGeneratedDocument = asyncHandler(async (req, res) => {
  const generatedDocument = await documentGenerationService.archive({
    companyId: req.companyContext.companyId,
    generatedDocumentId: req.params.id,
    userId: req.user.id,
    reason: req.body?.reason,
    requestMeta: extractRequestMeta(req)
  });

  return sendSuccess(res, {
    message: 'Generated document archived',
    data: { generatedDocument }
  });
});
