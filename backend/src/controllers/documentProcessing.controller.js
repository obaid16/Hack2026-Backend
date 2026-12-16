import { documentProcessingService } from '../services/documentProcessing.service.js';
import { extractionReviewService } from '../services/extractionReview.service.js';
import { sendSuccess } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { extractRequestMeta } from '../utils/requestMeta.js';

export const triggerDocumentProcessing = asyncHandler(async (req, res) => {
  const result = await documentProcessingService.requestProcessing({
    companyId: req.companyContext.companyId,
    documentId: req.params.documentId,
    userId: req.user.id,
    payload: req.body,
    requestMeta: extractRequestMeta(req)
  });

  return sendSuccess(res, {
    statusCode: 202,
    message: result.deduplicated
      ? 'Existing processing job returned for idempotency key'
      : 'Document processing queued',
    data: result
  });
});

export const listDocumentProcessings = asyncHandler(async (req, res) => {
  const { items, meta } = await documentProcessingService.listDocumentProcessings({
    companyId: req.companyContext.companyId,
    documentId: req.params.documentId,
    query: req.query
  });

  return sendSuccess(res, {
    message: 'Document processing records retrieved',
    data: { processings: items },
    meta
  });
});

export const getProcessing = asyncHandler(async (req, res) => {
  const processing = await documentProcessingService.getProcessingById({
    companyId: req.companyContext.companyId,
    processingId: req.params.processingId
  });

  return sendSuccess(res, {
    message: 'Processing record retrieved',
    data: { processing }
  });
});

export const getProcessingResult = asyncHandler(async (req, res) => {
  const result = await documentProcessingService.getProcessingResult({
    companyId: req.companyContext.companyId,
    processingId: req.params.processingId
  });

  return sendSuccess(res, {
    message: 'Processing result retrieved',
    data: result
  });
});

export const retryProcessing = asyncHandler(async (req, res) => {
  const result = await documentProcessingService.retryProcessing({
    companyId: req.companyContext.companyId,
    processingId: req.params.processingId,
    userId: req.user.id,
    requestMeta: extractRequestMeta(req)
  });

  return sendSuccess(res, {
    statusCode: 202,
    message: 'Retry processing job queued',
    data: result
  });
});

export const cancelProcessing = asyncHandler(async (req, res) => {
  const processing = await documentProcessingService.cancelProcessing({
    companyId: req.companyContext.companyId,
    processingId: req.params.processingId,
    userId: req.user.id,
    requestMeta: extractRequestMeta(req)
  });

  return sendSuccess(res, {
    message: 'Processing job cancelled',
    data: { processing }
  });
});

export const getProcessingReview = asyncHandler(async (req, res) => {
  const payload = await extractionReviewService.getReviewPayload({
    companyId: req.companyContext.companyId,
    processingId: req.params.processingId
  });

  return sendSuccess(res, {
    message: 'Extraction review payload retrieved',
    data: payload
  });
});

export const updateExtractedField = asyncHandler(async (req, res) => {
  const field = await extractionReviewService.updateField({
    companyId: req.companyContext.companyId,
    processingId: req.params.processingId,
    fieldId: req.params.fieldId,
    userId: req.user.id,
    payload: req.body,
    requestMeta: extractRequestMeta(req)
  });

  return sendSuccess(res, {
    message: 'Extracted field updated',
    data: { field }
  });
});

export const approveExtractedField = asyncHandler(async (req, res) => {
  const field = await extractionReviewService.approveField({
    companyId: req.companyContext.companyId,
    processingId: req.params.processingId,
    fieldId: req.params.fieldId,
    userId: req.user.id,
    comment: req.body?.comment,
    requestMeta: extractRequestMeta(req)
  });

  return sendSuccess(res, {
    message: 'Extracted field approved',
    data: { field }
  });
});

export const rejectExtractedField = asyncHandler(async (req, res) => {
  const field = await extractionReviewService.rejectField({
    companyId: req.companyContext.companyId,
    processingId: req.params.processingId,
    fieldId: req.params.fieldId,
    userId: req.user.id,
    reason: req.body.reason,
    requestMeta: extractRequestMeta(req)
  });

  return sendSuccess(res, {
    message: 'Extracted field rejected',
    data: { field }
  });
});

export const approveExtraction = asyncHandler(async (req, res) => {
  const processing = await extractionReviewService.approveExtraction({
    companyId: req.companyContext.companyId,
    processingId: req.params.processingId,
    userId: req.user.id,
    comment: req.body?.comment,
    requestMeta: extractRequestMeta(req)
  });

  return sendSuccess(res, {
    message: 'Extraction approved',
    data: { processing }
  });
});

export const rejectExtraction = asyncHandler(async (req, res) => {
  const processing = await extractionReviewService.rejectExtraction({
    companyId: req.companyContext.companyId,
    processingId: req.params.processingId,
    userId: req.user.id,
    reason: req.body.reason,
    requestMeta: extractRequestMeta(req)
  });

  return sendSuccess(res, {
    message: 'Extraction rejected',
    data: { processing }
  });
});
