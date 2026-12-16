import mongoose from 'mongoose';
import { getEffectivePermissions, PERMISSIONS, PLATFORM_ROLES } from '../constants/roles.js';
import { COMPANY_STATUS } from '../constants/statuses.js';
import { companyRepository } from '../repositories/company.repository.js';
import { membershipRepository } from '../repositories/membership.repository.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

/**
 * Resolves and verifies tenant (company) membership from verified route param `:id`
 * or `x-company-id` header. Never trusts `req.body.companyId` or `req.body.role`.
 */
export function resolveTenantContext({ source = 'param', paramName = 'id', optionalForSuperAdmin = false } = {}) {
  return asyncHandler(async (req, _res, next) => {
    const rawCompanyId =
      source === 'param' ? req.params?.[paramName] : req.headers?.['x-company-id'];

    const isSuperAdmin = req.user?.platformRole === PLATFORM_ROLES.PLATFORM_SUPER_ADMIN;

    if (!rawCompanyId) {
      if (optionalForSuperAdmin && isSuperAdmin) {
        req.companyContext = {
          companyId: null,
          role: PLATFORM_ROLES.PLATFORM_SUPER_ADMIN,
          permissions: new Set(Object.values(PERMISSIONS)),
          isPlatformSuperAdmin: true
        };
        return next();
      }
      throw ApiError.badRequest(
        source === 'param'
          ? 'Company ID parameter is required'
          : 'x-company-id header is required for company-scoped access',
        'COMPANY_CONTEXT_REQUIRED'
      );
    }

    const companyId = String(rawCompanyId).trim();
    if (!mongoose.Types.ObjectId.isValid(companyId)) {
      throw ApiError.badRequest('Invalid company ID format', 'INVALID_COMPANY_ID');
    }

    const company = await companyRepository.findById(companyId);
    if (!company) {
      if (isSuperAdmin) {
        throw ApiError.notFound('Company not found', 'COMPANY_NOT_FOUND');
      }
      // Return 403 to prevent cross-tenant company existence enumeration
      throw ApiError.forbidden('You do not have access to this company', 'TENANT_ACCESS_DENIED');
    }

    if (company.status !== COMPANY_STATUS.ACTIVE && !isSuperAdmin) {
      throw ApiError.forbidden('Company workspace is currently inactive', 'COMPANY_INACTIVE');
    }

    if (isSuperAdmin) {
      req.companyContext = {
        companyId: String(company._id),
        company,
        role: PLATFORM_ROLES.PLATFORM_SUPER_ADMIN,
        permissions: new Set(Object.values(PERMISSIONS)),
        membershipId: null,
        isPlatformSuperAdmin: true
      };
      return next();
    }

    const membership = await membershipRepository.findActiveByUserAndCompany(
      req.user.id,
      companyId
    );

    if (!membership) {
      throw ApiError.forbidden('You do not have access to this company', 'TENANT_ACCESS_DENIED');
    }

    req.companyContext = {
      companyId: String(company._id),
      company,
      role: membership.role,
      permissions: getEffectivePermissions(membership.role, membership.permissions),
      membershipId: String(membership._id),
      isPlatformSuperAdmin: false
    };

    next();
  });
}
