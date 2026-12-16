import { quotationService } from '../services/quotation.service.js';
import { sendCreated, sendSuccess } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { extractRequestMeta } from '../utils/requestMeta.js';

export const createQuotation = asyncHandler(async (req, res) => {
  const quotation = await quotationService.createQuotation({
    companyId: req.companyContext.companyId,
    userId: req.user.id,
    payload: req.body,
    requestMeta: extractRequestMeta(req)
  });

  return sendCreated(res, {
    message: 'Quotation created successfully',
    data: {
      quotation: quotationService.redactFinancialsIfUnauthorized(
        quotation,
        req.companyContext.permissions
      )
    }
  });
});

export const listQuotations = asyncHandler(async (req, res) => {
  const { items, meta } = await quotationService.listQuotations({
    companyId: req.companyContext.companyId,
    query: req.query
  });

  return sendSuccess(res, {
    message: 'Quotations retrieved successfully',
    data: {
      quotations: items.map((q) =>
        quotationService.redactFinancialsIfUnauthorized(q, req.companyContext.permissions)
      )
    },
    meta
  });
});

export const getQuotation = asyncHandler(async (req, res) => {
  const quotation = await quotationService.getQuotationById({
    companyId: req.companyContext.companyId,
    quotationId: req.params.id
  });

  return sendSuccess(res, {
    message: 'Quotation retrieved successfully',
    data: {
      quotation: quotationService.redactFinancialsIfUnauthorized(
        quotation,
        req.companyContext.permissions
      )
    }
  });
});

export const updateQuotation = asyncHandler(async (req, res) => {
  const quotation = await quotationService.updateQuotation({
    companyId: req.companyContext.companyId,
    quotationId: req.params.id,
    userId: req.user.id,
    updates: req.body,
    requestMeta: extractRequestMeta(req)
  });

  return sendSuccess(res, {
    message: req.body.createNewVersion
      ? 'New quotation version created successfully'
      : 'Quotation updated successfully',
    data: {
      quotation: quotationService.redactFinancialsIfUnauthorized(
        quotation,
        req.companyContext.permissions
      )
    }
  });
});

export const deleteQuotation = asyncHandler(async (req, res) => {
  await quotationService.deleteQuotation({
    companyId: req.companyContext.companyId,
    quotationId: req.params.id,
    userId: req.user.id,
    requestMeta: extractRequestMeta(req)
  });

  return sendSuccess(res, {
    message: 'Quotation deleted successfully',
    data: null
  });
});

export const approveQuotation = asyncHandler(async (req, res) => {
  const quotation = await quotationService.approveQuotation({
    companyId: req.companyContext.companyId,
    quotationId: req.params.id,
    userId: req.user.id,
    comment: req.body?.comment,
    requestMeta: extractRequestMeta(req)
  });

  return sendSuccess(res, {
    message: 'Quotation approved successfully',
    data: {
      quotation: quotationService.redactFinancialsIfUnauthorized(
        quotation,
        req.companyContext.permissions
      )
    }
  });
});

export const rejectQuotation = asyncHandler(async (req, res) => {
  const quotation = await quotationService.rejectQuotation({
    companyId: req.companyContext.companyId,
    quotationId: req.params.id,
    userId: req.user.id,
    reason: req.body.reason,
    requestMeta: extractRequestMeta(req)
  });

  return sendSuccess(res, {
    message: 'Quotation rejected',
    data: {
      quotation: quotationService.redactFinancialsIfUnauthorized(
        quotation,
        req.companyContext.permissions
      )
    }
  });
});

export const convertQuotationToOrder = asyncHandler(async (req, res) => {
  const result = await quotationService.convertToOrder({
    companyId: req.companyContext.companyId,
    quotationId: req.params.id,
    userId: req.user.id,
    payload: req.body,
    requestMeta: extractRequestMeta(req)
  });

  return sendCreated(res, {
    message: 'Quotation converted to order successfully',
    data: result
  });
});

export const getQuotationVersions = asyncHandler(async (req, res) => {
  const versions = await quotationService.getQuotationVersions({
    companyId: req.companyContext.companyId,
    quotationId: req.params.id
  });

  return sendSuccess(res, {
    message: 'Quotation versions retrieved successfully',
    data: {
      versions: versions.map((v) =>
        quotationService.redactFinancialsIfUnauthorized(v, req.companyContext.permissions)
      )
    }
  });
});
