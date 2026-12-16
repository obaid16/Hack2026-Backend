import { orderService } from '../services/order.service.js';
import { sendCreated, sendSuccess } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { extractRequestMeta } from '../utils/requestMeta.js';

export const createOrder = asyncHandler(async (req, res) => {
  const order = await orderService.createOrder({
    companyId: req.companyContext.companyId,
    userId: req.user.id,
    payload: req.body,
    requestMeta: extractRequestMeta(req)
  });

  return sendCreated(res, {
    message: 'Order created successfully',
    data: {
      order: orderService.redactFinancialsIfUnauthorized(order, req.companyContext.permissions)
    }
  });
});

export const listOrders = asyncHandler(async (req, res) => {
  const { items, meta } = await orderService.listOrders({
    companyId: req.companyContext.companyId,
    query: req.query
  });

  return sendSuccess(res, {
    message: 'Orders retrieved successfully',
    data: {
      orders: items.map((o) =>
        orderService.redactFinancialsIfUnauthorized(o, req.companyContext.permissions)
      )
    },
    meta
  });
});

export const getOrder = asyncHandler(async (req, res) => {
  const order = await orderService.getOrderById({
    companyId: req.companyContext.companyId,
    orderId: req.params.id
  });

  return sendSuccess(res, {
    message: 'Order retrieved successfully',
    data: {
      order: orderService.redactFinancialsIfUnauthorized(order, req.companyContext.permissions)
    }
  });
});

export const updateOrder = asyncHandler(async (req, res) => {
  const order = await orderService.updateOrder({
    companyId: req.companyContext.companyId,
    orderId: req.params.id,
    userId: req.user.id,
    updates: req.body,
    requestMeta: extractRequestMeta(req)
  });

  return sendSuccess(res, {
    message: 'Order updated successfully',
    data: {
      order: orderService.redactFinancialsIfUnauthorized(order, req.companyContext.permissions)
    }
  });
});

export const deleteOrder = asyncHandler(async (req, res) => {
  await orderService.deleteOrder({
    companyId: req.companyContext.companyId,
    orderId: req.params.id,
    userId: req.user.id,
    requestMeta: extractRequestMeta(req)
  });

  return sendSuccess(res, {
    message: 'Order deleted successfully',
    data: null
  });
});

export const compareOrderPo = asyncHandler(async (req, res) => {
  const result = await orderService.comparePurchaseOrder({
    companyId: req.companyContext.companyId,
    orderId: req.params.id,
    userId: req.user.id,
    poPayload: req.body,
    requestMeta: extractRequestMeta(req)
  });

  return sendSuccess(res, {
    message: 'PO comparison completed',
    data: {
      order: orderService.redactFinancialsIfUnauthorized(
        result.order,
        req.companyContext.permissions
      ),
      comparisonResult: result.comparisonResult
    }
  });
});

export const confirmOrder = asyncHandler(async (req, res) => {
  const order = await orderService.confirmOrder({
    companyId: req.companyContext.companyId,
    orderId: req.params.id,
    userId: req.user.id,
    note: req.body?.note,
    requestMeta: extractRequestMeta(req)
  });

  return sendSuccess(res, {
    message: 'Order confirmed successfully',
    data: {
      order: orderService.redactFinancialsIfUnauthorized(order, req.companyContext.permissions)
    }
  });
});

export const getOrderShipments = asyncHandler(async (req, res) => {
  const { items, meta } = await orderService.getOrderShipments({
    companyId: req.companyContext.companyId,
    orderId: req.params.id,
    query: req.query
  });

  return sendSuccess(res, {
    message: 'Order shipments retrieved successfully',
    data: { shipments: items },
    meta
  });
});
