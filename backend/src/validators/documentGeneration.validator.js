import { z } from 'zod';
import {
  GENERATED_DOCUMENT_TYPES,
  GENERATION_SOURCE_ENTITIES,
  GENERATION_STATUS
} from '../constants/documentGeneration.js';
import { objectIdSchema, paginationQuerySchema } from './common.validator.js';

const partyOverrideSchema = z
  .object({
    name: z.string().trim().max(200).optional(),
    address: z.string().trim().max(500).optional(),
    country: z.string().trim().max(100).optional(),
    taxId: z.string().trim().max(80).optional(),
    iecCode: z.string().trim().max(80).optional(),
    email: z.string().trim().max(254).optional(),
    phone: z.string().trim().max(40).optional()
  })
  .strict();

const manualLineItemOverrideSchema = z
  .object({
    productId: objectIdSchema.nullable().optional(),
    productName: z.string().trim().min(1).max(200),
    sku: z.string().trim().max(64).optional(),
    description: z.string().trim().max(1000).optional(),
    hsCode: z.string().trim().max(20).optional(),
    countryOfOrigin: z.string().trim().max(100).optional(),
    unitOfMeasurement: z.string().trim().min(1).max(30).optional(),
    quantity: z.number().positive(),
    unitPrice: z.number().min(0).optional(),
    discountType: z.enum(['NONE', 'FIXED', 'PERCENTAGE']).optional(),
    discountValue: z.number().min(0).optional(),
    packageCount: z.number().int().min(0).nullable().optional(),
    packageType: z.string().trim().max(100).optional(),
    netWeight: z.number().min(0).nullable().optional(),
    grossWeight: z.number().min(0).nullable().optional(),
    dimensions: z.string().trim().max(120).optional()
  })
  .strict();

const manualOverridesSchema = z
  .object({
    documentDate: z.string().trim().max(40).optional(),
    validityDate: z.string().trim().max(40).nullable().optional(),
    notifyParty: z.string().trim().max(300).optional(),
    declarationText: z.string().trim().max(1000).optional(),
    issuingAuthorityPlaceholder: z.string().trim().max(500).optional(),
    notes: z.string().trim().max(2000).optional(),
    exporter: partyOverrideSchema.optional(),
    buyer: partyOverrideSchema.optional(),
    consignee: partyOverrideSchema.optional(),
    references: z
      .object({
        quotationNumber: z.string().trim().max(60).nullable().optional(),
        orderNumber: z.string().trim().max(60).nullable().optional(),
        purchaseOrderNumber: z.string().trim().max(80).nullable().optional(),
        shipmentNumber: z.string().trim().max(60).nullable().optional(),
        invoiceReference: z.string().trim().max(80).nullable().optional()
      })
      .strict()
      .optional(),
    tradeTerms: z
      .object({
        currency: z.string().trim().length(3).toUpperCase().optional(),
        incoterm: z.string().trim().max(10).toUpperCase().optional(),
        paymentTerms: z.string().trim().max(250).optional(),
        deliveryTerms: z.string().trim().max(500).optional()
      })
      .strict()
      .optional(),
    logistics: z
      .object({
        originCountry: z.string().trim().max(100).optional(),
        destinationCountry: z.string().trim().max(100).optional(),
        originPort: z.string().trim().max(120).optional(),
        destinationPort: z.string().trim().max(120).optional(),
        transportMode: z.string().trim().max(40).optional(),
        carrierName: z.string().trim().max(160).optional(),
        bookingReference: z.string().trim().max(100).optional(),
        containerNumber: z.string().trim().max(60).optional(),
        packageDetails: z
          .object({
            totalPackages: z.number().int().min(0).nullable().optional(),
            packageType: z.string().trim().max(100).optional(),
            totalNetWeight: z.number().min(0).nullable().optional(),
            totalGrossWeight: z.number().min(0).nullable().optional(),
            weightUnit: z.string().trim().max(10).optional(),
            marksAndNumbers: z.string().trim().max(400).optional()
          })
          .strict()
          .optional()
      })
      .strict()
      .optional(),
    discount: z
      .object({
        type: z.enum(['NONE', 'FIXED', 'PERCENTAGE']),
        value: z.number().min(0)
      })
      .strict()
      .optional(),
    chargesBreakdown: z
      .object({
        freightCharge: z.number().min(0).optional(),
        insuranceCharge: z.number().min(0).optional(),
        otherCharges: z
          .array(
            z
              .object({
                label: z.string().trim().min(1).max(120),
                amount: z.number().min(0)
              })
              .strict()
          )
          .optional()
      })
      .strict()
      .optional(),
    tax: z
      .object({
        rate: z.number().min(0).max(100).optional(),
        amount: z.number().min(0).optional()
      })
      .strict()
      .optional(),
    lineItems: z.array(manualLineItemOverrideSchema).min(1).optional()
  })
  .strict();

const brandingSchema = z
  .object({
    primaryColor: z.string().trim().regex(/^#[0-9A-Fa-f]{6}$/).optional(),
    accentColor: z.string().trim().regex(/^#[0-9A-Fa-f]{6}$/).optional(),
    contactEmail: z.string().trim().email().max(254).optional(),
    contactPhone: z.string().trim().max(40).optional(),
    website: z.string().trim().max(255).optional(),
    footerText: z.string().trim().max(300).optional()
  })
  .strict();

export const previewOrGenerateSchema = {
  body: z
    .object({
      documentType: z.enum(Object.values(GENERATED_DOCUMENT_TYPES)),
      sourceEntityType: z.enum(GENERATION_SOURCE_ENTITIES),
      sourceEntityId: objectIdSchema,
      approvedProcessingId: objectIdSchema.nullable().optional(),
      templateId: objectIdSchema.nullable().optional(),
      title: z.string().trim().min(2).max(200).optional(),
      saveIncompleteDraft: z.boolean().optional(),
      manualOverrides: manualOverridesSchema.optional(),
      branding: brandingSchema.optional()
    })
    .strict()
};

export const generatedDocIdParamSchema = {
  params: z.object({ id: objectIdSchema })
};

export const listGeneratedDocsSchema = {
  query: paginationQuerySchema.extend({
    documentType: z.enum(Object.values(GENERATED_DOCUMENT_TYPES)).optional(),
    status: z.enum(Object.values(GENERATION_STATUS)).optional(),
    sourceEntityType: z.enum(GENERATION_SOURCE_ENTITIES).optional(),
    sourceEntityId: objectIdSchema.optional(),
    latestOnly: z.enum(['true', 'false']).optional(),
    search: z.string().trim().max(120).optional()
  })
};

export const updateGeneratedDocSchema = {
  params: z.object({ id: objectIdSchema }),
  body: z
    .object({
      title: z.string().trim().min(2).max(200).optional(),
      manualOverrides: manualOverridesSchema.optional(),
      reRenderPdf: z.boolean().optional()
    })
    .strict()
    .refine((data) => Object.keys(data).length > 0, {
      message: 'At least one update property must be provided'
    })
};

export const regenerateDocSchema = {
  params: z.object({ id: objectIdSchema }),
  body: z
    .object({
      title: z.string().trim().min(2).max(200).optional(),
      templateId: objectIdSchema.nullable().optional(),
      approvedProcessingId: objectIdSchema.nullable().optional(),
      manualOverrides: manualOverridesSchema.optional(),
      branding: brandingSchema.optional()
    })
    .strict()
    .optional()
    .default({})
};

export const approveGeneratedDocSchema = {
  params: z.object({ id: objectIdSchema }),
  body: z
    .object({
      comment: z.string().trim().max(500).optional()
    })
    .strict()
    .optional()
    .default({})
};

export const rejectGeneratedDocSchema = {
  params: z.object({ id: objectIdSchema }),
  body: z
    .object({
      reason: z.string().trim().min(3, 'Rejection reason is required').max(500)
    })
    .strict()
};

export const archiveGeneratedDocSchema = {
  params: z.object({ id: objectIdSchema }),
  body: z
    .object({
      reason: z.string().trim().max(500).optional()
    })
    .strict()
    .optional()
    .default({})
};
