import { z } from 'zod';
import { objectIdSchema } from './common.validator.js';

const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(128, 'Password cannot exceed 128 characters')
  .regex(/[A-Z]/, 'Password must contain at least one uppercase letter')
  .regex(/[a-z]/, 'Password must contain at least one lowercase letter')
  .regex(/[0-9]/, 'Password must contain at least one number');

export const registerSchema = {
  body: z
    .object({
      name: z.string().trim().min(2).max(120),
      email: z.string().trim().email().max(254).toLowerCase(),
      password: passwordSchema
    })
    .strict()
};

export const loginSchema = {
  body: z
    .object({
      email: z.string().trim().email().max(254).toLowerCase(),
      password: z.string().min(1, 'Password is required').max(128)
    })
    .strict()
};

export const refreshSchema = {
  body: z
    .object({
      refreshToken: z.string().min(10, 'Refresh token is required')
    })
    .strict()
};

export const forgotPasswordSchema = {
  body: z
    .object({
      email: z.string().trim().email().max(254).toLowerCase()
    })
    .strict()
};

export const resetPasswordSchema = {
  body: z
    .object({
      token: z.string().min(16, 'Reset token is required'),
      newPassword: passwordSchema
    })
    .strict()
};

export const verifyEmailSchema = {
  body: z
    .object({
      token: z.string().min(16, 'Verification token is required')
    })
    .strict()
};

export const revokeSessionSchema = {
  params: z.object({
    sessionId: objectIdSchema
  })
};
