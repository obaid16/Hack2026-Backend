import { Router } from 'express';
import {
  forgotPassword,
  getMe,
  listSessions,
  login,
  logout,
  logoutAll,
  refresh,
  register,
  resetPassword,
  revokeSession,
  verifyEmail
} from '../controllers/auth.controller.js';
import { authenticate } from '../middleware/authenticate.js';
import { authRateLimiter } from '../middleware/rateLimiter.js';
import { validate } from '../middleware/validate.js';
import {
  forgotPasswordSchema,
  loginSchema,
  refreshSchema,
  registerSchema,
  resetPasswordSchema,
  revokeSessionSchema,
  verifyEmailSchema
} from '../validators/auth.validator.js';

const router = Router();

router.post('/register', authRateLimiter, validate(registerSchema), register);
router.post('/login', authRateLimiter, validate(loginSchema), login);
router.post('/refresh', authRateLimiter, validate(refreshSchema), refresh);
router.post('/forgot-password', authRateLimiter, validate(forgotPasswordSchema), forgotPassword);
router.post('/reset-password', authRateLimiter, validate(resetPasswordSchema), resetPassword);
router.post('/verify-email', authRateLimiter, validate(verifyEmailSchema), verifyEmail);

router.post('/logout', authenticate, logout);
router.post('/logout-all', authenticate, logoutAll);
router.get('/me', authenticate, getMe);
router.get('/sessions', authenticate, listSessions);
router.delete('/sessions/:sessionId', authenticate, validate(revokeSessionSchema), revokeSession);

export default router;
