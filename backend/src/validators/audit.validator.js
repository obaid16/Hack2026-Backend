import { z } from 'zod';
import { AUDIT_ACTIONS } from '../constants/auditActions.js';
import { objectIdSchema, paginationQuerySchema } from './common.validator.js';

export const listAuditLogsSchema = {
  query: paginationQuerySchema.extend({
    action: z.enum(Object.values(AUDIT_ACTIONS)).optional(),
    resourceType: z.string().trim().max(64).optional(),
    userId: objectIdSchema.optional()
  })
};
