import mongoose from 'mongoose';
import { AUDIT_ACTIONS } from '../constants/auditActions.js';
import { auditLogRepository } from '../repositories/auditLog.repository.js';
import { buyerRepository } from '../repositories/buyer.repository.js';
import { ApiError } from '../utils/ApiError.js';
import { buildSearchRegex } from '../utils/entityLookup.js';
import { parsePagination } from '../utils/pagination.js';
import { auditService } from './audit.service.js';

class BuyerService {
  async createBuyer({ companyId, userId, payload, requestMeta = {} }) {
    const duplicate = await buyerRepository.findDuplicateIdentity(companyId, payload);
    if (duplicate) {
      throw ApiError.conflict(
        'An active buyer with matching email, registration/tax ID, or company identity already exists in this company',
        'DUPLICATE_BUYER'
      );
    }

    const buyer = await buyerRepository.create({
      ...payload,
      companyId,
      createdBy: userId,
      updatedBy: userId
    });

    await auditService.record({
      companyId,
      userId,
      action: AUDIT_ACTIONS.BUYER_CREATED,
      resourceType: 'Buyer',
      resourceId: buyer._id,
      metadata: { ...requestMeta, buyerName: buyer.buyerName, country: buyer.country }
    });

    return buyer;
  }

  async listBuyers({ companyId, query = {} }) {
    const { page, limit } = parsePagination(query);
    const filter = {};

    if (query.status) filter.status = query.status;
    if (query.country) filter.country = buildSearchRegex(query.country);
    if (query.search) {
      const regex = buildSearchRegex(query.search);
      filter.$or = [
        { buyerName: regex },
        { companyName: regex },
        { email: regex },
        { city: regex },
        { taxIdentificationNumber: regex },
        { businessRegistrationNumber: regex }
      ];
    }

    return buyerRepository.findPaginatedForCompany(companyId, {
      filter,
      page,
      limit,
      sort: { createdAt: -1 }
    });
  }

  async getBuyerById({ companyId, buyerId }) {
    const buyer = await buyerRepository.findByIdForCompany(buyerId, companyId);
    if (!buyer) {
      throw ApiError.notFound('Buyer not found', 'BUYER_NOT_FOUND');
    }
    return buyer;
  }

  async updateBuyer({ companyId, buyerId, userId, updates, requestMeta = {} }) {
    const existing = await this.getBuyerById({ companyId, buyerId });

    const candidateIdentity = {
      buyerName: updates.buyerName ?? existing.buyerName,
      companyName: updates.companyName ?? existing.companyName,
      email: updates.email ?? existing.email,
      phone: updates.phone ?? existing.phone,
      country: updates.country ?? existing.country,
      taxIdentificationNumber:
        updates.taxIdentificationNumber ?? existing.taxIdentificationNumber,
      businessRegistrationNumber:
        updates.businessRegistrationNumber ?? existing.businessRegistrationNumber
    };

    const duplicate = await buyerRepository.findDuplicateIdentity(
      companyId,
      candidateIdentity,
      buyerId
    );
    if (duplicate) {
      throw ApiError.conflict(
        'Another active buyer in this company already uses this identity information',
        'DUPLICATE_BUYER'
      );
    }

    const updated = await buyerRepository.updateByIdForCompany(buyerId, companyId, {
      ...updates,
      updatedBy: userId
    });

    await auditService.record({
      companyId,
      userId,
      action: AUDIT_ACTIONS.BUYER_UPDATED,
      resourceType: 'Buyer',
      resourceId: buyerId,
      metadata: { ...requestMeta, updatedFields: Object.keys(updates) }
    });

    return updated;
  }

  async deleteBuyer({ companyId, buyerId, userId, requestMeta = {} }) {
    await this.getBuyerById({ companyId, buyerId });

    await buyerRepository.updateByIdForCompany(buyerId, companyId, {
      deletedAt: new Date(),
      updatedBy: userId
    });

    await auditService.record({
      companyId,
      userId,
      action: AUDIT_ACTIONS.BUYER_DELETED,
      resourceType: 'Buyer',
      resourceId: buyerId,
      metadata: requestMeta
    });
  }

  async getBuyerActivities({ companyId, buyerId, query = {} }) {
    const buyer = await this.getBuyerById({ companyId, buyerId });
    const { page, limit } = parsePagination(query);
    const type = query.type || 'all';

    const queryModel = async (modelName, select) => {
      const model = mongoose.models[modelName];
      if (!model) return [];
      return model
        .find({ companyId, buyerId, deletedAt: null })
        .select(select)
        .sort({ createdAt: -1 })
        .limit(limit)
        .exec();
    };

    const [enquiries, quotations, orders, shipments, auditLogs] = await Promise.all([
      type === 'all' || type === 'enquiries'
        ? queryModel('Enquiry', 'enquiryNumber status enquiryDate destinationCountry currency createdAt')
        : [],
      type === 'all' || type === 'quotations'
        ? queryModel('Quotation', 'quotationNumber version status quotationDate validUntil currency totalAmount createdAt')
        : [],
      type === 'all' || type === 'orders'
        ? queryModel('Order', 'orderNumber purchaseOrderNumber orderStatus currency totalAmount confirmedDate createdAt')
        : [],
      type === 'all' || type === 'shipments'
        ? queryModel('Shipment', 'shipmentNumber shipmentStatus originCountry destinationCountry shipmentDate createdAt')
        : [],
      auditLogRepository.findPaginated({
        filter: { companyId, resourceType: 'Buyer', resourceId: String(buyerId) },
        page,
        limit,
        sort: { timestamp: -1 }
      })
    ]);

    return {
      buyer,
      enquiries,
      quotations,
      orders,
      shipments,
      auditLogs: auditLogs.items,
      auditMeta: auditLogs.meta
    };
  }
}

export const buyerService = new BuyerService();
