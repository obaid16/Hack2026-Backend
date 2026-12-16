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

const suppliedProductSchema = z
  .object({
    productId: objectIdSchema.nullable().optional(),
    productName: z.string().trim().min(1).max(200),
    sku: z.string().trim().max(64).toUpperCase().optional(),
    leadTimeDays: z.number().int().min(0).nullable().optional(),
    minimumOrderQuantity: z.number().min(0).nullable().optional(),
    notes: z.string().trim().max(400).optional()
  })
  .strict();

const supplierBodyFields = {
  supplierName: z.string().trim().min(2).max(160),
  companyName: z.string().trim().max(180).optional(),
  email: z.string().trim().email().max(254).toLowerCase().optional().or(z.literal('')),
  phone: phoneSchema.optional().or(z.literal('')),
  country: z.string().trim().min(2).max(100),
  state: z.string().trim().max(100).optional(),
  city: z.string().trim().max(100).optional(),
  address: z.string().trim().max(400).optional(),
  postalCode: z.string().trim().max(30).optional(),
  website: z.string().trim().url().max(255).optional().or(z.literal('')),
  contactPerson: contactPersonSchema.optional(),
  supplierCategory: z.string().trim().max(120).optional(),
  suppliedProducts: z.array(suppliedProductSchema).optional(),
  paymentTerms: z.string().trim().max(200).optional(),
  notes: z.string().trim().max(2000).optional(),
  status: z.enum(Object.values(RECORD_STATUS)).optional()
};

export const createSupplierSchema = {
  body: z.object(supplierBodyFields).strict()
};

export const supplierIdParamSchema = {
  params: z.object({ id: objectIdSchema })
};

export const listSuppliersSchema = {
  query: paginationQuerySchema.extend({
    search: z.string().trim().max(120).optional(),
    country: z.string().trim().max(100).optional(),
    supplierCategory: z.string().trim().max(120).optional(),
    status: z.enum(Object.values(RECORD_STATUS)).optional()
  })
};

export const updateSupplierSchema = {
  params: z.object({ id: objectIdSchema }),
  body: z
    .object({
      ...supplierBodyFields,
      supplierName: supplierBodyFields.supplierName.optional(),
      country: supplierBodyFields.country.optional()
    })
    .strict()
    .refine((data) => Object.keys(data).length > 0, {
      message: 'At least one field must be provided for update'
    })
};

export const supplierActivitiesSchema = {
  params: z.object({ id: objectIdSchema }),
  query: paginationQuerySchema
};
