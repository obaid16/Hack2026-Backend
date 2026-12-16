import { z } from 'zod';
import { USER_STATUS } from '../constants/statuses.js';
import { objectIdSchema } from './common.validator.js';

export const updateProfileSchema = {
  body: z
    .object({
      name: z.string().trim().min(2).max(120)
    })
    .strict()
};

export const updateUserStatusSchema = {
  params: z.object({
    id: objectIdSchema
  }),
  body: z
    .object({
      status: z.enum(Object.values(USER_STATUS)),
      reason: z.string().trim().max(500).optional()
    })
    .strict()
};
