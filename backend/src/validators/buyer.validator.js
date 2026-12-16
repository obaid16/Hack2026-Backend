import { z } from 'zod';
import { RECORD_STATUS } from '../constants/statuses.js';
import { objectIdSchema, paginationQuerySchema } from './common.validator.js';

const phoneSchema = z
  .string()
  .trim()
  .max(40)
  .regex(/^[+0-9()\-\s.]{5,40}$/, 'Invalid phone number format');

const contactPersonSchema = z
  .object({
    name: z.string().trim().max(120).optional(),
    email: z.string().trim().email().max(254).toLowerCase().optional().or(z.literal('')),
    phone: phoneSchema.optional().or(z.literal('')),
    designation: z.string().trim().max(100).optional()
  })
  .strict();

const buyerBodyFields = {
  buyerName: z.string().trim().min(2).max(160),
  companyName: z.string().trim().max(180).optional(),
  email: z.string().trim().email().max(254).toLowerCase().optional().or(z.literal('')),
  phone: phoneSchema.optional().or(z.literal('')),
  alternatePhone: phoneSchema.optional().or(z.literal('')),
  country: z.string().trim().min(2).max(100),
  state: z.string().trim().max(100).optional(),
  city: z.string().trim().max(100).optional(),
  address: z.string().trim().max(400).optional(),
  postalCode: z.string().trim().max(30).optional(),
  website: z.string().trim().url().max(255).optional().or(z.literal('')),
  taxIdentificationNumber: z.string().trim().max(80).optional(),
  businessRegistrationNumber: z.string().trim().max(80).optional(),
  contactPerson: contactPersonSchema.optional(),
  notes: z.string().trim().max(2000).optional(),
  status: z.enum(Object.values(RECORD_STATUS)).optional()
};

export const createBuyerSchema = {
  body: z.object(buyerBodyFields).strict()
};

export const buyerIdParamSchema = {
  params: z.object({
    id: objectIdSchema
  })
};

export const listBuyersSchema = {
  query: paginationQuerySchema.extend({
    search: z.string().trim().max(120).optional(),
    country: z.string().trim().max(100).optional(),
    status: z.enum(Object.values(RECORD_STATUS)).optional()
  })
};

export const updateBuyerSchema = {
  params: z.object({ id: objectIdSchema }),
  body: z
    .object({
      ...buyerBodyFields,
      buyerName: buyerBodyFields.buyerName.optional(),
      country: buyerBodyFields.country.optional()
    })
    .strict()
    .refine((data) => Object.keys(data).length > 0, {
      message: 'At least one field must be provided for update'
    })
};

export const buyerActivitiesSchema = {
  params: z.object({ id: objectIdSchema }),
  query: paginationQuerySchema.extend({
    type: z.enum(['all', 'enquiries', 'quotations', 'orders', 'shipments']).optional()
  })
};
