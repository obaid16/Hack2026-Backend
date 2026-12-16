import { productService } from '../services/product.service.js';
import { sendCreated, sendSuccess } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { extractRequestMeta } from '../utils/requestMeta.js';

export const createProduct = asyncHandler(async (req, res) => {
  const product = await productService.createProduct({
    companyId: req.companyContext.companyId,
    userId: req.user.id,
    payload: req.body,
    requestMeta: extractRequestMeta(req)
  });

  return sendCreated(res, {
    message: 'Product created successfully',
    data: { product }
  });
});

export const listProducts = asyncHandler(async (req, res) => {
  const { items, meta } = await productService.listProducts({
    companyId: req.companyContext.companyId,
    query: req.query
  });

  return sendSuccess(res, {
    message: 'Products retrieved successfully',
    data: { products: items },
    meta
  });
});

export const getProduct = asyncHandler(async (req, res) => {
  const product = await productService.getProductById({
    companyId: req.companyContext.companyId,
    productId: req.params.id
  });

  return sendSuccess(res, {
    message: 'Product retrieved successfully',
    data: { product }
  });
});

export const updateProduct = asyncHandler(async (req, res) => {
  const product = await productService.updateProduct({
    companyId: req.companyContext.companyId,
    productId: req.params.id,
    userId: req.user.id,
    updates: req.body,
    requestMeta: extractRequestMeta(req)
  });

  return sendSuccess(res, {
    message: 'Product updated successfully',
    data: { product }
  });
});

export const deleteProduct = asyncHandler(async (req, res) => {
  await productService.deleteProduct({
    companyId: req.companyContext.companyId,
    productId: req.params.id,
    userId: req.user.id,
    requestMeta: extractRequestMeta(req)
  });

  return sendSuccess(res, {
    message: 'Product deleted successfully',
    data: null
  });
});
