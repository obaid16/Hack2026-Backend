import { DOCUMENT_ENTITY_TYPES } from '../constants/documentCategories.js';
import { buyerRepository } from '../repositories/buyer.repository.js';
import { companyRepository } from '../repositories/company.repository.js';
import { enquiryRepository } from '../repositories/enquiry.repository.js';
import { membershipRepository } from '../repositories/membership.repository.js';
import { orderRepository } from '../repositories/order.repository.js';
import { productRepository } from '../repositories/product.repository.js';
import { quotationRepository } from '../repositories/quotation.repository.js';
import { shipmentRepository } from '../repositories/shipment.repository.js';
import { supplierRepository } from '../repositories/supplier.repository.js';
import { ApiError } from './ApiError.js';

/**
 * Verifies a Buyer exists, is non-deleted, and belongs to the target company.
 */
export async function verifyBuyerInCompany(companyId, buyerId, session = null) {
  const buyer = await buyerRepository.findByIdForCompany(buyerId, companyId, { session });
  if (!buyer) {
    throw ApiError.unprocessable(
      'Referenced buyer does not exist in this company',
      'INVALID_BUYER_REFERENCE'
    );
  }
  return buyer;
}

/**
 * Verifies an assigned user has an active membership in the target company.
 */
export async function verifyActiveMemberInCompany(companyId, userId) {
  if (!userId) return null;
  const membership = await membershipRepository.findActiveByUserAndCompany(userId, companyId);
  if (!membership) {
    throw ApiError.unprocessable(
      'Assigned user does not have an active membership in this company',
      'INVALID_ASSIGNEE_REFERENCE'
    );
  }
  return membership;
}

/**
 * Validates all productId references in an array of product/line items belong to the target company,
 * and enriches missing productName/sku/hsCode/uom from the verified Product master when appropriate.
 */
export async function verifyAndEnrichProductItems(companyId, items = [], { session = null } = {}) {
  const productIds = [...new Set(items.map((i) => i.productId).filter(Boolean).map(String))];
  const foundMap = new Map();

  if (productIds.length > 0) {
    const products = await productRepository.findManyByIdsForCompany(companyId, productIds);
    for (const product of products) {
      foundMap.set(String(product._id), product);
    }
    for (const pid of productIds) {
      if (!foundMap.has(pid)) {
        throw ApiError.unprocessable(
          `Referenced product ${pid} does not exist in this company`,
          'INVALID_PRODUCT_REFERENCE'
        );
      }
    }
  }

  return items.map((item) => {
    if (!item.productId) return item;
    const prod = foundMap.get(String(item.productId));
    return {
      ...item,
      productName: item.productName || prod.productName,
      sku: item.sku || prod.SKU || '',
      hsCode: item.hsCode || prod.selectedHsCode || '',
      unitOfMeasurement: item.unitOfMeasurement || prod.unitOfMeasurement || 'UNIT'
    };
  });
}

/**
 * Verifies a polymorphic business entity reference exists, is active (not deleted),
 * and belongs strictly to the specified companyId.
 */
export async function verifyEntityInCompany(companyId, entityType, entityId, session = null) {
  if (entityType === DOCUMENT_ENTITY_TYPES.COMPANY) {
    if (String(entityId) !== String(companyId)) {
      throw ApiError.forbidden(
        'Cannot link a document to a different company',
        'CROSS_COMPANY_ENTITY_FORBIDDEN'
      );
    }
    const company = await companyRepository.findById(companyId, { session });
    if (!company) {
      throw ApiError.notFound('Company not found', 'COMPANY_NOT_FOUND');
    }
    return company;
  }

  const repoMap = {
    [DOCUMENT_ENTITY_TYPES.BUYER]: buyerRepository,
    [DOCUMENT_ENTITY_TYPES.SUPPLIER]: supplierRepository,
    [DOCUMENT_ENTITY_TYPES.PRODUCT]: productRepository,
    [DOCUMENT_ENTITY_TYPES.ENQUIRY]: enquiryRepository,
    [DOCUMENT_ENTITY_TYPES.QUOTATION]: quotationRepository,
    [DOCUMENT_ENTITY_TYPES.ORDER]: orderRepository,
    [DOCUMENT_ENTITY_TYPES.SHIPMENT]: shipmentRepository
  };

  const repo = repoMap[entityType];
  if (!repo) {
    throw ApiError.unprocessable(`Unsupported entityType "${entityType}"`, 'INVALID_ENTITY_TYPE');
  }

  const record = await repo.findByIdForCompany(entityId, companyId, { session });
  if (!record) {
    throw ApiError.unprocessable(
      `Referenced ${entityType} (${entityId}) does not exist in this company`,
      'INVALID_ENTITY_REFERENCE'
    );
  }
  return record;
}
