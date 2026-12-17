import { buyerService } from '../services/buyer.service.js';
import { sendCreated, sendSuccess } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { extractRequestMeta } from '../utils/requestMeta.js';

export const createBuyer = asyncHandler(async (req, res) => {
  const buyer = await buyerService.createBuyer({
    companyId: req.companyContext.companyId,
    userId: req.user.id,
    payload: req.body,
    requestMeta: extractRequestMeta(req)
  });

  return sendCreated(res, {
    message: 'Buyer created successfully',
    data: { buyer }
  });
});

export const listBuyers = asyncHandler(async (req, res) => {
  const { items, meta } = await buyerService.listBuyers({
    companyId: req.companyContext.companyId,
    query: req.query
  });

  return sendSuccess(res, {
    message: 'Buyers retrieved successfully',
    data: { buyers: items },
    meta
  });
});

export const getBuyer = asyncHandler(async (req, res) => {
  const buyer = await buyerService.getBuyerById({
    companyId: req.companyContext.companyId,
    buyerId: req.params.id
  });

  return sendSuccess(res, {
    message: 'Buyer retrieved successfully',
    data: { buyer }
  });
});

export const updateBuyer = asyncHandler(async (req, res) => {
  const buyer = await buyerService.updateBuyer({
    companyId: req.companyContext.companyId,
    buyerId: req.params.id,
    userId: req.user.id,
    updates: req.body,
    requestMeta: extractRequestMeta(req)
  });

  return sendSuccess(res, {
    message: 'Buyer updated successfully',
    data: { buyer }
  });
});

export const deleteBuyer = asyncHandler(async (req, res) => {
  await buyerService.deleteBuyer({
    companyId: req.companyContext.companyId,
    buyerId: req.params.id,
    userId: req.user.id,
    requestMeta: extractRequestMeta(req)
  });

  return sendSuccess(res, {
    message: 'Buyer deleted successfully',
    data: null
  });
});

export const getBuyerActivities = asyncHandler(async (req, res) => {
  const activities = await buyerService.getBuyerActivities({
    companyId: req.companyContext.companyId,
    buyerId: req.params.id,
    query: req.query
  });

  return sendSuccess(res, {
    message: 'Buyer activities retrieved successfully',
    data: activities
  });
});
