import { z } from 'zod';
import { ENQUIRY_STATUS } from '../constants/statuses.js';
import { objectIdSchema, paginationQuerySchema } from './common.validator.js';

const enquiryProductSchema = z
  .object({
    productId: objectIdSchema.nullable().optional(),
    productName: z.string().trim().min(1).max(200),
    sku: z.string().trim().max(64).toUpperCase().optional(),
    requestedQuantity: z.number().positive('requestedQuantity must be greater than zero'),
    unitOfMeasurement: z.string().trim().min(1).max(30).toUpperCase().optional(),
    targetPrice: z.number().min(0).nullable().optional(),
    specifications: z.string().trim().max(1000).optional()
  })
  .strict();

const attachmentSchema = z
  .object({
    name: z.string().trim().min(1).max(255),
    url: z.string().trim().max(500).optional(),
    fileKey: z.string().trim().max(500).optional(),
    mimeType: z.string().trim().max(120).optional()
  })
  .strict();

export const createEnquirySchema = {
  body: z
    .object({
      enquiryNumber: z.string().trim().max(40).toUpperCase().optional(),
      buyerId: objectIdSchema,
      enquirySource: z.string().trim().max(80).optional(),
      enquiryDate: z.coerce.date().optional(),
      requiredDeliveryDate: z.coerce.date().nullable().optional(),
      destinationCountry: z.string().trim().min(2).max(100),
      destinationPort: z.string().trim().max(120).optional(),
      currency: z.string().trim().length(3).toUpperCase().optional(),
      products: z.array(enquiryProductSchema).min(1, 'At least one product is required'),
      requestedQuantity: z.number().min(0).optional(),
      unitOfMeasurement: z.string().trim().min(1).max(30).toUpperCase().optional(),
      targetPrice: z.number().min(0).nullable().optional(),
      requestedIncoterm: z.string().trim().max(10).toUpperCase().optional(),
      paymentTerms: z.string().trim().max(200).optional(),
      attachments: z.array(attachmentSchema).optional(),
      description: z.string().trim().max(3000).optional(),
      assignedTo: objectIdSchema.nullable().optional(),
      priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']).optional(),
      followUpDate: z.coerce.date().nullable().optional(),
      notes: z.string().trim().max(2000).optional()
    })
    .strict()
};

export const enquiryIdParamSchema = {
  params: z.object({ id: objectIdSchema })
};

export const listEnquiriesSchema = {
  query: paginationQuerySchema.extend({
    search: z.string().trim().max(120).optional(),
    status: z.enum(Object.values(ENQUIRY_STATUS)).optional(),
    priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']).optional(),
    buyerId: objectIdSchema.optional(),
    assignedTo: objectIdSchema.optional(),
    destinationCountry: z.string().trim().max(100).optional()
  })
};

export const updateEnquirySchema = {
  params: z.object({ id: objectIdSchema }),
  body: z
    .object({
      buyerId: objectIdSchema.optional(),
      enquirySource: z.string().trim().max(80).optional(),
      requiredDeliveryDate: z.coerce.date().nullable().optional(),
      destinationCountry: z.string().trim().min(2).max(100).optional(),
      destinationPort: z.string().trim().max(120).optional(),
      currency: z.string().trim().length(3).toUpperCase().optional(),
      products: z.array(enquiryProductSchema).min(1).optional(),
      requestedQuantity: z.number().min(0).optional(),
      unitOfMeasurement: z.string().trim().min(1).max(30).toUpperCase().optional(),
      targetPrice: z.number().min(0).nullable().optional(),
      requestedIncoterm: z.string().trim().max(10).toUpperCase().optional(),
      paymentTerms: z.string().trim().max(200).optional(),
      attachments: z.array(attachmentSchema).optional(),
      description: z.string().trim().max(3000).optional(),
      assignedTo: objectIdSchema.nullable().optional(),
      priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']).optional(),
      status: z.enum(Object.values(ENQUIRY_STATUS)).optional(),
      followUpDate: z.coerce.date().nullable().optional(),
      notes: z.string().trim().max(2000).optional()
    })
    .strict()
    .refine((data) => Object.keys(data).length > 0, {
      message: 'At least one field must be provided for update'
    })
};

export const convertEnquiryToQuotationSchema = {
  params: z.object({ id: objectIdSchema }),
  body: z
    .object({
      validUntil: z.coerce.date().optional(),
      currency: z.string().trim().length(3).toUpperCase().optional(),
      incoterm: z.string().trim().max(10).toUpperCase().optional(),
      paymentTerms: z.string().trim().max(250).optional(),
      deliveryTerms: z.string().trim().max(500).optional(),
      shippingTerms: z.string().trim().max(500).optional(),
      notes: z.string().trim().max(2000).optional(),
      lineItems: z
        .array(
          z
            .object({
              productId: objectIdSchema.nullable().optional(),
              productName: z.string().trim().min(1).max(200),
              sku: z.string().trim().max(64).toUpperCase().optional(),
              description: z.string().trim().max(1000).optional(),
              hsCode: z.string().trim().max(20).optional(),
              unitOfMeasurement: z.string().trim().min(1).max(30).toUpperCase().optional(),
              quantity: z.number().positive(),
              unitPrice: z.number().min(0),
              discountType: z.enum(['NONE', 'FIXED', 'PERCENTAGE']).optional(),
              discountValue: z.number().min(0).optional()
            })
            .strict()
        )
        .optional(),
      discount: z
        .object({
          type: z.enum(['NONE', 'FIXED', 'PERCENTAGE']).default('NONE'),
          value: z.number().min(0).default(0)
        })
        .strict()
        .optional(),
      additionalCharges: z
        .array(
          z
            .object({
              label: z.string().trim().min(1).max(120),
              amount: z.number().min(0)
            })
            .strict()
        )
        .optional(),
      tax: z
        .object({
          rate: z.number().min(0).max(100).optional(),
          amount: z.number().min(0).optional()
        })
        .strict()
        .optional()
    })
    .strict()
    .optional()
    .default({})
};
