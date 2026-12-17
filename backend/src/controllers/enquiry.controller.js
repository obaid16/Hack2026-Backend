import { enquiryService } from '../services/enquiry.service.js';
import { sendCreated, sendSuccess } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { extractRequestMeta } from '../utils/requestMeta.js';

export const createEnquiry = asyncHandler(async (req, res) => {
  const enquiry = await enquiryService.createEnquiry({
    companyId: req.companyContext.companyId,
    userId: req.user.id,
    permissions: req.companyContext.permissions,
    payload: req.body,
    requestMeta: extractRequestMeta(req)
  });

  return sendCreated(res, {
    message: 'Enquiry created successfully',
    data: { enquiry }
  });
});

export const listEnquiries = asyncHandler(async (req, res) => {
  const { items, meta } = await enquiryService.listEnquiries({
    companyId: req.companyContext.companyId,
    query: req.query
  });

  return sendSuccess(res, {
    message: 'Enquiries retrieved successfully',
    data: { enquiries: items },
    meta
  });
});

export const getEnquiry = asyncHandler(async (req, res) => {
  const enquiry = await enquiryService.getEnquiryById({
    companyId: req.companyContext.companyId,
    enquiryId: req.params.id
  });

  return sendSuccess(res, {
    message: 'Enquiry retrieved successfully',
    data: { enquiry }
  });
});

export const updateEnquiry = asyncHandler(async (req, res) => {
  const enquiry = await enquiryService.updateEnquiry({
    companyId: req.companyContext.companyId,
    enquiryId: req.params.id,
    userId: req.user.id,
    permissions: req.companyContext.permissions,
    updates: req.body,
    requestMeta: extractRequestMeta(req)
  });

  return sendSuccess(res, {
    message: 'Enquiry updated successfully',
    data: { enquiry }
  });
});

export const deleteEnquiry = asyncHandler(async (req, res) => {
  await enquiryService.deleteEnquiry({
    companyId: req.companyContext.companyId,
    enquiryId: req.params.id,
    userId: req.user.id,
    requestMeta: extractRequestMeta(req)
  });

  return sendSuccess(res, {
    message: 'Enquiry deleted successfully',
    data: null
  });
});

export const convertEnquiryToQuotation = asyncHandler(async (req, res) => {
  const result = await enquiryService.convertToQuotation({
    companyId: req.companyContext.companyId,
    enquiryId: req.params.id,
    userId: req.user.id,
    payload: req.body,
    requestMeta: extractRequestMeta(req)
  });

  return sendCreated(res, {
    message: 'Enquiry converted to quotation successfully',
    data: result
  });
});
