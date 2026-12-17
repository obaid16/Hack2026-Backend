import { authService } from '../services/auth.service.js';
import { sendCreated, sendSuccess } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { extractRequestMeta } from '../utils/requestMeta.js';

export const register = asyncHandler(async (req, res) => {
  const result = await authService.register({
    ...req.body,
    requestMeta: extractRequestMeta(req)
  });
  return sendCreated(res, {
    message: 'Registration successful',
    data: result
  });
});

export const login = asyncHandler(async (req, res) => {
  const result = await authService.login({
    ...req.body,
    requestMeta: extractRequestMeta(req)
  });
  return sendSuccess(res, {
    message: 'Login successful',
    data: result
  });
});

export const refresh = asyncHandler(async (req, res) => {
  const result = await authService.refresh({
    refreshToken: req.body.refreshToken,
    requestMeta: extractRequestMeta(req)
  });
  return sendSuccess(res, {
    message: 'Tokens refreshed successfully',
    data: result
  });
});

export const logout = asyncHandler(async (req, res) => {
  await authService.logout({
    userId: req.user.id,
    sessionId: req.sessionId,
    requestMeta: extractRequestMeta(req)
  });
  return sendSuccess(res, {
    message: 'Logged out successfully',
    data: null
  });
});

export const logoutAll = asyncHandler(async (req, res) => {
  const result = await authService.logoutAll({
    userId: req.user.id,
    requestMeta: extractRequestMeta(req)
  });
  return sendSuccess(res, {
    message: 'All active sessions revoked',
    data: result
  });
});

export const listSessions = asyncHandler(async (req, res) => {
  const sessions = await authService.listActiveSessions(req.user.id);
  return sendSuccess(res, {
    message: 'Active sessions retrieved',
    data: { sessions }
  });
});

export const revokeSession = asyncHandler(async (req, res) => {
  await authService.revokeSession({
    userId: req.user.id,
    sessionId: req.params.sessionId,
    requestMeta: extractRequestMeta(req)
  });
  return sendSuccess(res, {
    message: 'Session revoked successfully',
    data: null
  });
});

export const forgotPassword = asyncHandler(async (req, res) => {
  const result = await authService.forgotPassword({
    email: req.body.email,
    requestMeta: extractRequestMeta(req)
  });
  return sendSuccess(res, {
    message: result.message,
    data: { emailProviderStatus: result.emailProviderStatus }
  });
});

export const resetPassword = asyncHandler(async (req, res) => {
  await authService.resetPassword({
    token: req.body.token,
    newPassword: req.body.newPassword,
    requestMeta: extractRequestMeta(req)
  });
  return sendSuccess(res, {
    message: 'Password has been reset successfully. All sessions have been invalidated.',
    data: null
  });
});

export const verifyEmail = asyncHandler(async (req, res) => {
  const result = await authService.verifyEmail({
    token: req.body.token,
    requestMeta: extractRequestMeta(req)
  });
  return sendSuccess(res, {
    message: 'Email verified successfully',
    data: result
  });
});

export const getMe = asyncHandler(async (req, res) => {
  const profile = await authService.getCurrentUserProfile(req.user.id);
  return sendSuccess(res, {
    message: 'Profile retrieved successfully',
    data: profile
  });
});
