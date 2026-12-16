import { AUDIT_ACTIONS } from '../constants/auditActions.js';
import { COMPANY_ROLES, PLATFORM_ROLES } from '../constants/roles.js';
import { MEMBERSHIP_STATUS, USER_STATUS } from '../constants/statuses.js';
import { membershipRepository } from '../repositories/membership.repository.js';
import { userRepository } from '../repositories/user.repository.js';
import { ApiError } from '../utils/ApiError.js';
import { parsePagination } from '../utils/pagination.js';
import { auditService } from './audit.service.js';

class MembershipService {
  async listCompanyMembers({ companyId, query = {} }) {
    const { page, limit } = parsePagination(query);
    const filter = { companyId };

    if (query.role) filter.role = query.role;
    if (query.status) filter.status = query.status;

    return membershipRepository.findPaginated({
      filter,
      page,
      limit,
      sort: { createdAt: -1 },
      populate: { path: 'userId', select: 'name email status emailVerified lastLogin' }
    });
  }

  async addMember({
    companyId,
    actorUserId,
    actorRole,
    actorPlatformRole,
    email,
    role,
    permissions = [],
    requestMeta = {}
  }) {
    if (
      role === COMPANY_ROLES.COMPANY_OWNER &&
      actorRole !== COMPANY_ROLES.COMPANY_OWNER &&
      actorPlatformRole !== PLATFORM_ROLES.PLATFORM_SUPER_ADMIN
    ) {
      throw ApiError.forbidden(
        'Only a Company Owner can assign the Company Owner role',
        'OWNER_ROLE_RESTRICTED'
      );
    }

    const targetUser = await userRepository.findByEmail(email);
    if (!targetUser) {
      throw ApiError.notFound(
        'No registered user found with that email address',
        'USER_NOT_FOUND'
      );
    }

    if (targetUser.status !== USER_STATUS.ACTIVE) {
      throw ApiError.badRequest(
        'Cannot add a suspended or deactivated user to a company',
        'TARGET_USER_INACTIVE'
      );
    }

    const existingMembership = await membershipRepository.findByUserAndCompany(
      targetUser._id,
      companyId
    );
    if (existingMembership) {
      throw ApiError.conflict(
        'User is already a member of this company',
        'MEMBERSHIP_ALREADY_EXISTS'
      );
    }

    const membership = await membershipRepository.create({
      userId: targetUser._id,
      companyId,
      role,
      permissions,
      status: MEMBERSHIP_STATUS.ACTIVE,
      invitedBy: actorUserId,
      joinedAt: new Date()
    });

    await auditService.record({
      companyId,
      userId: actorUserId,
      action: AUDIT_ACTIONS.MEMBER_ADDED,
      resourceType: 'Membership',
      resourceId: membership._id,
      metadata: {
        ...requestMeta,
        targetUserId: String(targetUser._id),
        assignedRole: role
      }
    });

    return membershipRepository.findById(membership._id, {
      populate: { path: 'userId', select: 'name email status emailVerified' }
    });
  }

  async updateMember({
    companyId,
    memberId,
    actorUserId,
    actorRole,
    actorPlatformRole,
    updates,
    requestMeta = {}
  }) {
    const membership = await membershipRepository.findOne({ _id: memberId, companyId });
    if (!membership) {
      throw ApiError.notFound('Membership not found in this company', 'MEMBERSHIP_NOT_FOUND');
    }

    const isSuperAdmin = actorPlatformRole === PLATFORM_ROLES.PLATFORM_SUPER_ADMIN;

    // Only Company Owner or Super Admin can promote to Company Owner or modify a Company Owner
    if (
      (updates.role === COMPANY_ROLES.COMPANY_OWNER ||
        membership.role === COMPANY_ROLES.COMPANY_OWNER) &&
      actorRole !== COMPANY_ROLES.COMPANY_OWNER &&
      !isSuperAdmin
    ) {
      throw ApiError.forbidden(
        'Only a Company Owner can assign or modify a Company Owner membership',
        'OWNER_ROLE_RESTRICTED'
      );
    }

    // Prevent leaving a company without any active Company Owner
    const demotingOwner =
      membership.role === COMPANY_ROLES.COMPANY_OWNER &&
      membership.status === MEMBERSHIP_STATUS.ACTIVE &&
      ((updates.role && updates.role !== COMPANY_ROLES.COMPANY_OWNER) ||
        (updates.status && updates.status !== MEMBERSHIP_STATUS.ACTIVE));

    if (demotingOwner) {
      const ownerCount = await membershipRepository.countActiveOwners(companyId);
      if (ownerCount <= 1) {
        throw ApiError.badRequest(
          'Cannot demote or suspend the last active Company Owner',
          'LAST_OWNER_PROTECTED'
        );
      }
    }

    const allowedUpdates = {};
    if (updates.role !== undefined) allowedUpdates.role = updates.role;
    if (updates.permissions !== undefined) allowedUpdates.permissions = updates.permissions;
    if (updates.status !== undefined) allowedUpdates.status = updates.status;

    const updated = await membershipRepository.updateById(memberId, allowedUpdates);

    await auditService.record({
      companyId,
      userId: actorUserId,
      action: AUDIT_ACTIONS.MEMBER_UPDATED,
      resourceType: 'Membership',
      resourceId: memberId,
      metadata: {
        ...requestMeta,
        targetUserId: String(membership.userId),
        updates: allowedUpdates
      }
    });

    return updated;
  }

  async removeMember({
    companyId,
    memberId,
    actorUserId,
    actorRole,
    actorPlatformRole,
    requestMeta = {}
  }) {
    const membership = await membershipRepository.findOne({ _id: memberId, companyId });
    if (!membership) {
      throw ApiError.notFound('Membership not found in this company', 'MEMBERSHIP_NOT_FOUND');
    }

    const isSuperAdmin = actorPlatformRole === PLATFORM_ROLES.PLATFORM_SUPER_ADMIN;
    if (
      membership.role === COMPANY_ROLES.COMPANY_OWNER &&
      actorRole !== COMPANY_ROLES.COMPANY_OWNER &&
      !isSuperAdmin
    ) {
      throw ApiError.forbidden(
        'Only a Company Owner can remove a Company Owner',
        'OWNER_ROLE_RESTRICTED'
      );
    }

    if (
      membership.role === COMPANY_ROLES.COMPANY_OWNER &&
      membership.status === MEMBERSHIP_STATUS.ACTIVE
    ) {
      const ownerCount = await membershipRepository.countActiveOwners(companyId);
      if (ownerCount <= 1) {
        throw ApiError.badRequest(
          'Cannot remove the last active Company Owner from the company',
          'LAST_OWNER_PROTECTED'
        );
      }
    }

    await membershipRepository.softDeleteById(memberId);

    await auditService.record({
      companyId,
      userId: actorUserId,
      action: AUDIT_ACTIONS.MEMBER_REMOVED,
      resourceType: 'Membership',
      resourceId: memberId,
      metadata: {
        ...requestMeta,
        targetUserId: String(membership.userId),
        removedRole: membership.role
      }
    });
  }
}

export const membershipService = new MembershipService();
