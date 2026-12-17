import { shipmentService } from '../services/shipment.service.js';
import { sendCreated, sendSuccess } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { extractRequestMeta } from '../utils/requestMeta.js';

export const createShipment = asyncHandler(async (req, res) => {
  const shipment = await shipmentService.createShipment({
    companyId: req.companyContext.companyId,
    userId: req.user.id,
    payload: req.body,
    requestMeta: extractRequestMeta(req)
  });

  return sendCreated(res, {
    message: 'Shipment created successfully',
    data: { shipment }
  });
});

export const listShipments = asyncHandler(async (req, res) => {
  const { items, meta } = await shipmentService.listShipments({
    companyId: req.companyContext.companyId,
    query: req.query
  });

  return sendSuccess(res, {
    message: 'Shipments retrieved successfully',
    data: { shipments: items },
    meta
  });
});

export const getShipment = asyncHandler(async (req, res) => {
  const shipment = await shipmentService.getShipmentById({
    companyId: req.companyContext.companyId,
    shipmentId: req.params.id
  });

  return sendSuccess(res, {
    message: 'Shipment retrieved successfully',
    data: { shipment }
  });
});

export const updateShipment = asyncHandler(async (req, res) => {
  const shipment = await shipmentService.updateShipment({
    companyId: req.companyContext.companyId,
    shipmentId: req.params.id,
    userId: req.user.id,
    updates: req.body,
    requestMeta: extractRequestMeta(req)
  });

  return sendSuccess(res, {
    message: 'Shipment updated successfully',
    data: { shipment }
  });
});

export const deleteShipment = asyncHandler(async (req, res) => {
  await shipmentService.deleteShipment({
    companyId: req.companyContext.companyId,
    shipmentId: req.params.id,
    userId: req.user.id,
    requestMeta: extractRequestMeta(req)
  });

  return sendSuccess(res, {
    message: 'Shipment deleted successfully',
    data: null
  });
});

export const addShipmentMilestone = asyncHandler(async (req, res) => {
  const milestone = await shipmentService.addMilestone({
    companyId: req.companyContext.companyId,
    shipmentId: req.params.id,
    userId: req.user.id,
    payload: req.body,
    requestMeta: extractRequestMeta(req)
  });

  return sendCreated(res, {
    message: 'Shipment milestone created successfully',
    data: { milestone }
  });
});

export const listShipmentMilestones = asyncHandler(async (req, res) => {
  const milestones = await shipmentService.listMilestones({
    companyId: req.companyContext.companyId,
    shipmentId: req.params.id
  });

  return sendSuccess(res, {
    message: 'Shipment milestones retrieved successfully',
    data: { milestones }
  });
});

export const updateShipmentMilestone = asyncHandler(async (req, res) => {
  const milestone = await shipmentService.updateMilestone({
    companyId: req.companyContext.companyId,
    shipmentId: req.params.id,
    milestoneId: req.params.milestoneId,
    userId: req.user.id,
    updates: req.body,
    requestMeta: extractRequestMeta(req)
  });

  return sendSuccess(res, {
    message: 'Shipment milestone updated successfully',
    data: { milestone }
  });
});

export const getShipmentActivities = asyncHandler(async (req, res) => {
  const activities = await shipmentService.getShipmentActivities({
    companyId: req.companyContext.companyId,
    shipmentId: req.params.id,
    query: req.query
  });

  return sendSuccess(res, {
    message: 'Shipment activities retrieved successfully',
    data: activities
  });
});
