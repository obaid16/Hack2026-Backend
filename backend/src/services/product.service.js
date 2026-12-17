import { AUDIT_ACTIONS } from '../constants/auditActions.js';
import { HS_REVIEW_STATUS } from '../constants/statuses.js';
import { productRepository } from '../repositories/product.repository.js';
import { ApiError } from '../utils/ApiError.js';
import { buildSearchRegex } from '../utils/entityLookup.js';
import { parsePagination } from '../utils/pagination.js';
import { auditService } from './audit.service.js';
import { staleValidationService } from './validation/staleValidation.service.js';

class ProductService {
  async createProduct({ companyId, userId, payload, requestMeta = {} }) {
    if (payload.SKU) {
      const existingSku = await productRepository.findBySkuForCompany(companyId, payload.SKU);
      if (existingSku) {
        throw ApiError.conflict(
          `A product with SKU "${payload.SKU.toUpperCase()}" already exists in this company`,
          'DUPLICATE_SKU'
        );
      }
    }

    // Never auto-verify HS code candidates without explicit selection & review
    const normalizedPayload = { ...payload };
    if (
      normalizedPayload.hsCodeReviewStatus === HS_REVIEW_STATUS.VERIFIED &&
      !normalizedPayload.selectedHsCode
    ) {
      throw ApiError.unprocessable(
        'Cannot mark HS code as VERIFIED without a selectedHsCode',
        'SELECTED_HS_CODE_REQUIRED'
      );
    }

    if (
      Array.isArray(normalizedPayload.hsCodeCandidates) &&
      normalizedPayload.hsCodeCandidates.length > 0 &&
      !normalizedPayload.selectedHsCode &&
      !normalizedPayload.hsCodeReviewStatus
    ) {
      normalizedPayload.hsCodeReviewStatus = HS_REVIEW_STATUS.PENDING_REVIEW;
    }

    const product = await productRepository.create({
      ...normalizedPayload,
      companyId,
      createdBy: userId,
      updatedBy: userId
    });

    await auditService.record({
      companyId,
      userId,
      action: AUDIT_ACTIONS.PRODUCT_CREATED,
      resourceType: 'Product',
      resourceId: product._id,
      metadata: {
        ...requestMeta,
        productName: product.productName,
        SKU: product.SKU || null
      }
    });

    return product;
  }

  async listProducts({ companyId, query = {} }) {
    const { page, limit } = parsePagination(query);
    const filter = {};

    if (query.status) filter.status = query.status;
    if (query.category) filter.category = buildSearchRegex(query.category);
    if (query.countryOfOrigin) filter.countryOfOrigin = buildSearchRegex(query.countryOfOrigin);
    if (query.hsCodeReviewStatus) filter.hsCodeReviewStatus = query.hsCodeReviewStatus;

    if (query.search) {
      const regex = buildSearchRegex(query.search);
      filter.$or = [
        { productName: regex },
        { SKU: regex },
        { description: regex },
        { category: regex },
        { selectedHsCode: regex }
      ];
    }

    return productRepository.findPaginatedForCompany(companyId, {
      filter,
      page,
      limit,
      sort: { createdAt: -1 }
    });
  }

  async getProductById({ companyId, productId }) {
    const product = await productRepository.findByIdForCompany(productId, companyId);
    if (!product) {
      throw ApiError.notFound('Product not found', 'PRODUCT_NOT_FOUND');
    }
    return product;
  }

  async updateProduct({ companyId, productId, userId, updates, requestMeta = {} }) {
    const existing = await this.getProductById({ companyId, productId });

    if (updates.SKU) {
      const dupSku = await productRepository.findBySkuForCompany(companyId, updates.SKU, productId);
      if (dupSku) {
        throw ApiError.conflict(
          `Another product with SKU "${updates.SKU.toUpperCase()}" already exists in this company`,
          'DUPLICATE_SKU'
        );
      }
    }

    const nextSelectedHs =
      updates.selectedHsCode !== undefined ? updates.selectedHsCode : existing.selectedHsCode;
    const nextReviewStatus = updates.hsCodeReviewStatus ?? existing.hsCodeReviewStatus;

    if (nextReviewStatus === HS_REVIEW_STATUS.VERIFIED && !nextSelectedHs) {
      throw ApiError.unprocessable(
        'Cannot mark HS code as VERIFIED without a selectedHsCode',
        'SELECTED_HS_CODE_REQUIRED'
      );
    }

    const updated = await productRepository.updateByIdForCompany(productId, companyId, {
      ...updates,
      updatedBy: userId
    });

    await auditService.record({
      companyId,
      userId,
      action: AUDIT_ACTIONS.PRODUCT_UPDATED,
      resourceType: 'Product',
      resourceId: productId,
      metadata: { ...requestMeta, updatedFields: Object.keys(updates) }
    });

    if (updates.selectedHsCode !== undefined || updates.hsCodeReviewStatus !== undefined || updates.SKU !== undefined) {
      await staleValidationService.markStaleForCompanyRules({
        companyId,
        reason: `Product ${updated.productName} identity or HS verification updated`
      });
    }

    return updated;
  }

  async deleteProduct({ companyId, productId, userId, requestMeta = {} }) {
    await this.getProductById({ companyId, productId });

    await productRepository.updateByIdForCompany(productId, companyId, {
      deletedAt: new Date(),
      updatedBy: userId
    });

    await auditService.record({
      companyId,
      userId,
      action: AUDIT_ACTIONS.PRODUCT_DELETED,
      resourceType: 'Product',
      resourceId: productId,
      metadata: requestMeta
    });
  }
}

export const productService = new ProductService();
