import { AUDIT_ACTIONS } from '../constants/auditActions.js';
import { USER_STATUS } from '../constants/statuses.js';
import { sessionRepository } from '../repositories/session.repository.js';
import { userRepository } from '../repositories/user.repository.js';
import { ApiError } from '../utils/ApiError.js';
import { auditService } from './audit.service.js';

class UserService {
  async updateOwnProfile({ userId, name, requestMeta = {} }) {
    const updated = await userRepository.updateById(userId, { name });
    if (!updated) {
      throw ApiError.notFound('User not found', 'USER_NOT_FOUND');
    }

    await auditService.record({
      userId,
      action: AUDIT_ACTIONS.USER_PROFILE_UPDATED,
      resourceType: 'User',
      resourceId: userId,
      metadata: { ...requestMeta, updatedFields: ['name'] }
    });

    return updated.toJSON();
  }

  async updateAccountStatus({ actorUserId, targetUserId, status, reason = '', requestMeta = {} }) {
    if (String(actorUserId) === String(targetUserId) && status !== USER_STATUS.ACTIVE) {
      throw ApiError.badRequest('You cannot suspend or deactivate your own account', 'SELF_STATUS_CHANGE');
    }

    const target = await userRepository.findById(targetUserId);
    if (!target) {
      throw ApiError.notFound('Target user not found', 'USER_NOT_FOUND');
    }

    const previousStatus = target.status;
    const updated = await userRepository.updateById(targetUserId, { status });

    // Invalidate all sessions immediately if account is suspended or deactivated
    if (status !== USER_STATUS.ACTIVE) {
      await sessionRepository.revokeAllForUser(targetUserId, `account_${status.toLowerCase()}`);
    }

    await auditService.record({
      userId: actorUserId,
      action: AUDIT_ACTIONS.USER_STATUS_CHANGED,
      resourceType: 'User',
      resourceId: targetUserId,
      metadata: {
        ...requestMeta,
        previousStatus,
        newStatus: status,
        reason
      }
    });

    return updated.toJSON();
  }
}

export const userService = new UserService();
