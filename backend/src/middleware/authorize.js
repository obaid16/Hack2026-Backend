import { PLATFORM_ROLES } from '../constants/roles.js';
import { ApiError } from '../utils/ApiError.js';

/**
 * Enforces platform-level role authorization (e.g., PLATFORM_SUPER_ADMIN).
 */
export function requirePlatformRole(...allowedPlatformRoles) {
  return (req, _res, next) => {
    if (!req.user) {
      return next(ApiError.unauthorized());
    }

    if (!allowedPlatformRoles.includes(req.user.platformRole)) {
      return next(
        ApiError.forbidden('Platform administrator privileges required', 'PLATFORM_ROLE_REQUIRED')
      );
    }

    return next();
  };
}

/**
 * Enforces company-level permissions derived from verified Membership (or Platform Super Admin).
 */
export function requirePermissions(...requiredPermissions) {
  return (req, _res, next) => {
    if (!req.user) {
      return next(ApiError.unauthorized());
    }

    if (req.user.platformRole === PLATFORM_ROLES.PLATFORM_SUPER_ADMIN) {
      return next();
    }

    if (!req.companyContext) {
      return next(
        ApiError.forbidden('Company membership context is required', 'COMPANY_CONTEXT_MISSING')
      );
    }

    const hasAll = requiredPermissions.every((perm) => req.companyContext.permissions.has(perm));
    if (!hasAll) {
      return next(
        ApiError.forbidden(
          'Your company role does not have permission to perform this action',
          'INSUFFICIENT_PERMISSIONS'
        )
      );
    }

    return next();
  };
}

/**
 * Enforces specific company roles (in addition to Platform Super Admin).
 */
export function requireCompanyRoles(...allowedRoles) {
  return (req, _res, next) => {
    if (!req.user) {
      return next(ApiError.unauthorized());
    }

    if (req.user.platformRole === PLATFORM_ROLES.PLATFORM_SUPER_ADMIN) {
      return next();
    }

    if (!req.companyContext || !allowedRoles.includes(req.companyContext.role)) {
      return next(
        ApiError.forbidden('Your role is not authorized for this operation', 'ROLE_FORBIDDEN')
      );
    }

    return next();
  };
}
