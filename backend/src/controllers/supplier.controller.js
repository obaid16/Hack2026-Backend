import { supplierService } from '../services/supplier.service.js';
import { sendCreated, sendSuccess } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { extractRequestMeta } from '../utils/requestMeta.js';

export const createSupplier = asyncHandler(async (req, res) => {
  const supplier = await supplierService.createSupplier({
    companyId: req.companyContext.companyId,
    userId: req.user.id,
    payload: req.body,
    requestMeta: extractRequestMeta(req)
  });

  return sendCreated(res, {
    message: 'Supplier created successfully',
    data: { supplier }
  });
});

export const listSuppliers = asyncHandler(async (req, res) => {
  const { items, meta } = await supplierService.listSuppliers({
    companyId: req.companyContext.companyId,
    query: req.query
  });

  return sendSuccess(res, {
    message: 'Suppliers retrieved successfully',
    data: { suppliers: items },
    meta
  });
});

export const getSupplier = asyncHandler(async (req, res) => {
  const supplier = await supplierService.getSupplierById({
    companyId: req.companyContext.companyId,
    supplierId: req.params.id
  });

  return sendSuccess(res, {
    message: 'Supplier retrieved successfully',
    data: { supplier }
  });
});

export const updateSupplier = asyncHandler(async (req, res) => {
  const supplier = await supplierService.updateSupplier({
    companyId: req.companyContext.companyId,
    supplierId: req.params.id,
    userId: req.user.id,
    updates: req.body,
    requestMeta: extractRequestMeta(req)
  });

  return sendSuccess(res, {
    message: 'Supplier updated successfully',
    data: { supplier }
  });
});

export const deleteSupplier = asyncHandler(async (req, res) => {
  await supplierService.deleteSupplier({
    companyId: req.companyContext.companyId,
    supplierId: req.params.id,
    userId: req.user.id,
    requestMeta: extractRequestMeta(req)
  });

  return sendSuccess(res, {
    message: 'Supplier deleted successfully',
    data: null
  });
});

export const getSupplierActivities = asyncHandler(async (req, res) => {
  const activities = await supplierService.getSupplierActivities({
    companyId: req.companyContext.companyId,
    supplierId: req.params.id,
    query: req.query
  });

  return sendSuccess(res, {
    message: 'Supplier activities retrieved successfully',
    data: activities
  });
});
