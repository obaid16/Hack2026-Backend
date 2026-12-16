import { z } from 'zod';
import { COMPANY_ROLES, PERMISSIONS } from '../constants/roles.js';
import { MEMBERSHIP_STATUS } from '../constants/statuses.js';
import { objectIdSchema, paginationQuerySchema } from './common.validator.js';

const addressSchema = z
  .object({
    line1: z.string().trim().min(2).max(200),
    line2: z.string().trim().max(200).optional(),
    city: z.string().trim().min(1).max(100),
    state: z.string().trim().max(100).optional(),
    postalCode: z.string().trim().max(30).optional(),
    country: z.string().trim().min(2).max(100)
  })
  .strict();

const businessIdentifiersSchema = z
  .object({
    taxId: z.string().trim().max(60).optional(),
    iecCode: z.string().trim().max(60).optional(),
    registrationNumber: z.string().trim().max(80).optional(),
    eoriNumber: z.string().trim().max(60).optional()
  })
  .strict();

const settingsSchema = z
  .object({
    defaultCurrency: z.string().trim().length(3).toUpperCase().optional(),
    defaultIncoterm: z.string().trim().min(2).max(10).toUpperCase().optional(),
    timezone: z.string().trim().min(1).max(64).optional(),
    documentPrefix: z.string().trim().min(1).max(12).toUpperCase().optional()
  })
  .strict();

export const createCompanySchema = {
  body: z
    .object({
      companyName: z.string().trim().min(2).max(160),
      companyAddress: addressSchema,
      country: z.string().trim().min(2).max(100),
      businessIdentifiers: businessIdentifiersSchema.optional(),
      logo: z.string().trim().max(500).nullable().optional(),
      settings: settingsSchema.optional()
    })
    .strict()
};

export const companyIdParamSchema = {
  params: z.object({
    id: objectIdSchema
  })
};

export const updateCompanySchema = {
  params: z.object({
    id: objectIdSchema
  }),
  body: z
    .object({
      companyName: z.string().trim().min(2).max(160).optional(),
      companyAddress: addressSchema.partial().optional(),
      country: z.string().trim().min(2).max(100).optional(),
      businessIdentifiers: businessIdentifiersSchema.optional(),
      logo: z.string().trim().max(500).nullable().optional(),
      settings: settingsSchema.optional()
    })
    .strict()
    .refine((data) => Object.keys(data).length > 0, {
      message: 'At least one field must be provided for update'
    })
};

export const listMembersSchema = {
  params: z.object({
    id: objectIdSchema
  }),
  query: paginationQuerySchema.extend({
    role: z.enum(Object.values(COMPANY_ROLES)).optional(),
    status: z.enum(Object.values(MEMBERSHIP_STATUS)).optional()
  })
};

export const addMemberSchema = {
  params: z.object({
    id: objectIdSchema
  }),
  body: z
    .object({
      email: z.string().trim().email().max(254).toLowerCase(),
      role: z.enum(Object.values(COMPANY_ROLES)),
      permissions: z.array(z.enum(Object.values(PERMISSIONS))).optional()
    })
    .strict()
};

export const updateMemberSchema = {
  params: z.object({
    id: objectIdSchema,
    memberId: objectIdSchema
  }),
  body: z
    .object({
      role: z.enum(Object.values(COMPANY_ROLES)).optional(),
      permissions: z.array(z.enum(Object.values(PERMISSIONS))).optional(),
      status: z.enum(Object.values(MEMBERSHIP_STATUS)).optional()
    })
    .strict()
    .refine((data) => Object.keys(data).length > 0, {
      message: 'At least one field must be provided for update'
    })
};

export const removeMemberSchema = {
  params: z.object({
    id: objectIdSchema,
    memberId: objectIdSchema
  })
};
