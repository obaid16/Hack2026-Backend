import { AUDIT_ACTIONS } from '../constants/auditActions.js';
import { COMPANY_ROLES } from '../constants/roles.js';
import { COMPANY_STATUS, MEMBERSHIP_STATUS } from '../constants/statuses.js';
import { companyRepository } from '../repositories/company.repository.js';
import { membershipRepository } from '../repositories/membership.repository.js';
import { ApiError } from '../utils/ApiError.js';
import { runInTransaction } from '../utils/transaction.js';
import { auditService } from './audit.service.js';

class CompanyService {
  /**
   * Atomically creates a company and assigns the authenticated creator as COMPANY_OWNER.
   */
  async createCompany({ userId, payload, requestMeta = {} }) {
    return runInTransaction(async (session) => {
      const company = await companyRepository.create(
        {
          companyName: payload.companyName,
          companyAddress: payload.companyAddress,
          country: payload.country,
          businessIdentifiers: payload.businessIdentifiers || {},
          logo: payload.logo || null,
          settings: payload.settings || {},
          status: COMPANY_STATUS.ACTIVE,
          createdBy: userId
        },
        session
      );

      const membership = await membershipRepository.create(
        {
          userId,
          companyId: company._id,
          role: COMPANY_ROLES.COMPANY_OWNER,
          status: MEMBERSHIP_STATUS.ACTIVE,
          invitedBy: userId,
          joinedAt: new Date()
        },
        session
      );

      await auditService.record(
        {
          companyId: company._id,
          userId,
          action: AUDIT_ACTIONS.COMPANY_CREATED,
          resourceType: 'Company',
          resourceId: company._id,
          metadata: {
            ...requestMeta,
            assignedRole: COMPANY_ROLES.COMPANY_OWNER
          }
        },
        session
      );

      return { company, membership };
    });
  }

  async getCompanyById(companyId) {
    const company = await companyRepository.findById(companyId);
    if (!company) {
      throw ApiError.notFound('Company not found', 'COMPANY_NOT_FOUND');
    }
    return company;
  }

  async updateCompany({ companyId, actorUserId, updates, requestMeta = {} }) {
    const existing = await companyRepository.findById(companyId);
    if (!existing) {
      throw ApiError.notFound('Company not found', 'COMPANY_NOT_FOUND');
    }

    const allowedUpdates = {};
    const updatableFields = [
      'companyName',
      'companyAddress',
      'country',
      'businessIdentifiers',
      'logo',
      'settings'
    ];

    for (const field of updatableFields) {
      if (updates[field] !== undefined) {
        if (
          (field === 'businessIdentifiers' || field === 'settings' || field === 'companyAddress') &&
          existing[field]
        ) {
          allowedUpdates[field] = {
            ...existing[field].toObject(),
            ...updates[field]
          };
        } else {
          allowedUpdates[field] = updates[field];
        }
      }
    }

    const updated = await companyRepository.updateById(companyId, allowedUpdates);

    await auditService.record({
      companyId,
      userId: actorUserId,
      action: AUDIT_ACTIONS.COMPANY_UPDATED,
      resourceType: 'Company',
      resourceId: companyId,
      metadata: {
        ...requestMeta,
        updatedFields: Object.keys(allowedUpdates)
      }
    });

    return updated;
  }
}

export const companyService = new CompanyService();
