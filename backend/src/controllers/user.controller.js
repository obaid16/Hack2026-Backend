import { userService } from '../services/user.service.js';
import { sendSuccess } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { extractRequestMeta } from '../utils/requestMeta.js';

export const updateProfile = asyncHandler(async (req, res) => {
  const user = await userService.updateOwnProfile({
    userId: req.user.id,
    name: req.body.name,
    requestMeta: extractRequestMeta(req)
  });

  return sendSuccess(res, {
    message: 'Profile updated successfully',
    data: { user }
  });
});

export const updateAccountStatus = asyncHandler(async (req, res) => {
  const user = await userService.updateAccountStatus({
    actorUserId: req.user.id,
    targetUserId: req.params.id,
    status: req.body.status,
    reason: req.body.reason,
    requestMeta: extractRequestMeta(req)
  });

  return sendSuccess(res, {
    message: 'Account status updated successfully',
    data: { user }
  });
});
