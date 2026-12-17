import { AUDIT_ACTIONS } from '../constants/auditActions.js';
import { auditLogRepository } from '../repositories/auditLog.repository.js';
import { productRepository } from '../repositories/product.repository.js';
import { supplierRepository } from '../repositories/supplier.repository.js';
import { ApiError } from '../utils/ApiError.js';
import { buildSearchRegex } from '../utils/entityLookup.js';
import { parsePagination } from '../utils/pagination.js';
import { auditService } from './audit.service.js';

class SupplierService {
  async _validateSuppliedProducts(companyId, suppliedProducts = []) {
    const productIds = suppliedProducts
      .map((item) => item.productId)
      .filter(Boolean)
      .map(String);

    if (productIds.length === 0) return suppliedProducts;

    const uniqueIds = [...new Set(productIds)];
    const foundProducts = await productRepository.findManyByIdsForCompany(companyId, uniqueIds);
    const foundMap = new Map(foundProducts.map((p) => [String(p._id), p]));

    for (const pid of uniqueIds) {
      if (!foundMap.has(pid)) {
        throw ApiError.unprocessable(
          `Referenced product ${pid} does not exist in this company`,
          'INVALID_PRODUCT_REFERENCE'
        );
      }
    }

    return suppliedProducts.map((item) => {
      if (!item.productId) return item;
      const prod = foundMap.get(String(item.productId));
      return {
        ...item,
        productName: item.productName || prod.productName,
        sku: item.sku || prod.SKU || ''
      };
    });
  }

  async createSupplier({ companyId, userId, payload, requestMeta = {} }) {
    const suppliedProducts = await this._validateSuppliedProducts(
      companyId,
      payload.suppliedProducts || []
    );

    const supplier = await supplierRepository.create({
      ...payload,
      suppliedProducts,
      companyId,
      createdBy: userId,
      updatedBy: userId
    });

    await auditService.record({
      companyId,
      userId,
      action: AUDIT_ACTIONS.SUPPLIER_CREATED,
      resourceType: 'Supplier',
      resourceId: supplier._id,
      metadata: {
        ...requestMeta,
        supplierName: supplier.supplierName,
        country: supplier.country
      }
    });

    return supplier;
  }

  async listSuppliers({ companyId, query = {} }) {
    const { page, limit } = parsePagination(query);
    const filter = {};

    if (query.status) filter.status = query.status;
    if (query.country) filter.country = buildSearchRegex(query.country);
    if (query.supplierCategory) {
      filter.supplierCategory = buildSearchRegex(query.supplierCategory);
    }
    if (query.search) {
      const regex = buildSearchRegex(query.search);
      filter.$or = [
        { supplierName: regex },
        { companyName: regex },
        { email: regex },
        { city: regex },
        { supplierCategory: regex },
        { 'suppliedProducts.productName': regex }
      ];
    }

    return supplierRepository.findPaginatedForCompany(companyId, {
      filter,
      page,
      limit,
      sort: { createdAt: -1 }
    });
  }

  async getSupplierById({ companyId, supplierId }) {
    const supplier = await supplierRepository.findByIdForCompany(supplierId, companyId, {
      populate: { path: 'suppliedProducts.productId', select: 'productName SKU category status' }
    });
    if (!supplier) {
      throw ApiError.notFound('Supplier not found', 'SUPPLIER_NOT_FOUND');
    }
    return supplier;
  }

  async updateSupplier({ companyId, supplierId, userId, updates, requestMeta = {} }) {
    await this.getSupplierById({ companyId, supplierId });

    const nextUpdates = { ...updates, updatedBy: userId };
    if (updates.suppliedProducts !== undefined) {
      nextUpdates.suppliedProducts = await this._validateSuppliedProducts(
        companyId,
        updates.suppliedProducts
      );
    }

    const updated = await supplierRepository.updateByIdForCompany(
      supplierId,
      companyId,
      nextUpdates
    );

    await auditService.record({
      companyId,
      userId,
      action: AUDIT_ACTIONS.SUPPLIER_UPDATED,
      resourceType: 'Supplier',
      resourceId: supplierId,
      metadata: { ...requestMeta, updatedFields: Object.keys(updates) }
    });

    return updated;
  }

  async deleteSupplier({ companyId, supplierId, userId, requestMeta = {} }) {
    await this.getSupplierById({ companyId, supplierId });

    await supplierRepository.updateByIdForCompany(supplierId, companyId, {
      deletedAt: new Date(),
      updatedBy: userId
    });

    await auditService.record({
      companyId,
      userId,
      action: AUDIT_ACTIONS.SUPPLIER_DELETED,
      resourceType: 'Supplier',
      resourceId: supplierId,
      metadata: requestMeta
    });
  }

  async getSupplierActivities({ companyId, supplierId, query = {} }) {
    const supplier = await this.getSupplierById({ companyId, supplierId });
    const { page, limit } = parsePagination(query);

    const linkedProductIds = (supplier.suppliedProducts || [])
      .map((sp) => sp.productId?._id || sp.productId)
      .filter(Boolean);

    const auditLogs = await auditLogRepository.findPaginated({
      filter: { companyId, resourceType: 'Supplier', resourceId: String(supplierId) },
      page,
      limit,
      sort: { timestamp: -1 }
    });

    return {
      supplier,
      suppliedProductsCount: (supplier.suppliedProducts || []).length,
      linkedProductIds,
      auditLogs: auditLogs.items,
      auditMeta: auditLogs.meta
    };
  }
}

export const supplierService = new SupplierService();
