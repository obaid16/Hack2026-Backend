import crypto from 'node:crypto';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { COMPANY_ROLES } from '../../src/constants/roles.js';
import { calculateDocumentFinancials } from '../../src/utils/money.js';
import {
  addMemberToCompany,
  createAuthenticatedActor,
  createCompanyWorkspace
} from '../helpers/testAuth.js';
import { clearTestDatabase, connectTestDatabase, disconnectTestDatabase } from '../setup.js';

let app;
let AuditLog;
let DocumentProcessing;
let setPdfRendererOverride;
let resetPdfRendererOverride;
let shutdownPdfRenderer;

beforeAll(async () => {
  await connectTestDatabase();
  const { createApp } = await import('../../src/app.js');
  ({ AuditLog } = await import('../../src/models/AuditLog.js'));
  ({ DocumentProcessing } = await import('../../src/models/DocumentProcessing.js'));
  ({
    setPdfRendererOverride,
    resetPdfRendererOverride,
    shutdownPdfRenderer
  } = await import('../../src/services/document-generation/renderers/pdf.renderer.js'));
  app = createApp();
});

beforeEach(async () => {
  resetPdfRendererOverride();
  await clearTestDatabase();
});

afterEach(() => {
  resetPdfRendererOverride?.();
});

afterAll(async () => {
  resetPdfRendererOverride?.();
  if (shutdownPdfRenderer) {
    await shutdownPdfRenderer();
  }
  await disconnectTestDatabase();
});

function sha256Hex(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

function pdfResponseParser(res, callback) {
  const chunks = [];
  res.on('data', (chunk) => chunks.push(chunk));
  res.on('end', () => callback(null, Buffer.concat(chunks)));
}

async function seedTradeWorkspace(ownerToken, companyId) {
  const buyerRes = await request(app)
    .post('/api/v1/buyers')
    .set('Authorization', `Bearer ${ownerToken}`)
    .set('x-company-id', companyId)
    .send({
      buyerName: 'EuroMachinery GmbH',
      email: 'procurement@euromachinery.de',
      phone: '+49-40-5550199',
      address: 'Hafenstrasse 88',
      city: 'Hamburg',
      country: 'Germany',
      postalCode: '20457',
      taxIdentificationNumber: 'DE123456789'
    });
  const buyer = buyerRes.body.data.buyer;

  const verifiedProdRes = await request(app)
    .post('/api/v1/products')
    .set('Authorization', `Bearer ${ownerToken}`)
    .set('x-company-id', companyId)
    .send({
      productName: 'Precision Brass Valve',
      SKU: 'VLV-BRS-01',
      description: 'CNC machined brass control valve',
      countryOfOrigin: 'India',
      unitOfMeasurement: 'PCS',
      hsCodeCandidates: [{ code: '84818090', confidence: 0.91 }],
      selectedHsCode: '84818090',
      hsCodeReviewStatus: 'VERIFIED'
    });
  const verifiedProduct = verifiedProdRes.body.data.product;

  const unverifiedProdRes = await request(app)
    .post('/api/v1/products')
    .set('Authorization', `Bearer ${ownerToken}`)
    .set('x-company-id', companyId)
    .send({
      productName: 'Stainless Flange Assembly',
      SKU: 'FLG-SS-02',
      description: 'High-pressure stainless steel flange',
      countryOfOrigin: 'India',
      unitOfMeasurement: 'PCS',
      hsCodeCandidates: [{ code: '73072100', confidence: 0.88 }]
    });
  const unverifiedProduct = unverifiedProdRes.body.data.product;

  const validUntil = new Date(Date.now() + 15 * 24 * 60 * 60 * 1000).toISOString();
  const quotRes = await request(app)
    .post('/api/v1/quotations')
    .set('Authorization', `Bearer ${ownerToken}`)
    .set('x-company-id', companyId)
    .send({
      buyerId: buyer._id,
      validUntil,
      currency: 'USD',
      incoterm: 'CIF',
      paymentTerms: '50% Advance, 50% against BL copy',
      deliveryTerms: 'Within 21 days of PO receipt',
      lineItems: [
        {
          productId: verifiedProduct._id,
          productName: 'Precision Brass Valve',
          quantity: 10,
          unitPrice: 12.34,
          discountType: 'FIXED',
          discountValue: 3.4
        },
        {
          productId: unverifiedProduct._id,
          productName: 'Stainless Flange Assembly',
          quantity: 5,
          unitPrice: 20.11
        }
      ],
      discount: { type: 'PERCENTAGE', value: 10 },
      additionalCharges: [{ label: 'Port Handling', amount: 25 }],
      tax: { rate: 5 }
    });
  const quotation = quotRes.body.data.quotation;

  const orderRes = await request(app)
    .post('/api/v1/orders')
    .set('Authorization', `Bearer ${ownerToken}`)
    .set('x-company-id', companyId)
    .send({
      buyerId: buyer._id,
      quotationId: quotation._id,
      purchaseOrderNumber: 'PO-DE-2026-901',
      currency: 'USD',
      incoterm: 'CIF',
      paymentTerms: '50% Advance, 50% against BL copy',
      deliveryTerms: 'CIF Hamburg Port',
      lineItems: [
        {
          productId: verifiedProduct._id,
          productName: 'Precision Brass Valve',
          quantity: 10,
          unitPrice: 12.34,
          discountType: 'FIXED',
          discountValue: 3.4
        },
        {
          productId: unverifiedProduct._id,
          productName: 'Stainless Flange Assembly',
          quantity: 5,
          unitPrice: 20.11
        }
      ],
      discount: { type: 'PERCENTAGE', value: 10 },
      additionalCharges: [{ label: 'Freight & Handling', amount: 150 }],
      tax: { rate: 5 }
    });
  const order = orderRes.body.data.order;

  await request(app)
    .post(`/api/v1/orders/${order._id}/confirm`)
    .set('Authorization', `Bearer ${ownerToken}`)
    .set('x-company-id', companyId)
    .send({});

  const shipRes = await request(app)
    .post('/api/v1/shipments')
    .set('Authorization', `Bearer ${ownerToken}`)
    .set('x-company-id', companyId)
    .send({
      orderId: order._id,
      originCountry: 'India',
      destinationCountry: 'Germany',
      originPort: 'Nhava Sheva',
      destinationPort: 'Hamburg',
      transportMode: 'SEA',
      carrierName: 'Hapag-Lloyd',
      bookingReference: 'HL-BOOK-8821',
      packageDetails: {
        totalPackages: 12,
        packageType: 'Wooden Crates',
        totalNetWeight: 480.5,
        totalGrossWeight: 540.25,
        weightUnit: 'KG',
        marksAndNumbers: 'EUROMACH / HAMBURG / 1-12'
      }
    });
  const shipment = shipRes.body.data.shipment;

  return { buyer, verifiedProduct, unverifiedProduct, quotation, order, shipment };
}

describe('Phase 5 – Intelligent Document Generation & PDF Engine', () => {
  it('lists supported and planned document types', async () => {
    const owner = await createAuthenticatedActor(app, {
      name: 'Types Owner',
      email: 'p5types@test.com'
    });
    const { company } = await createCompanyWorkspace(app, owner.accessToken);

    const res = await request(app)
      .get('/api/v1/document-generation/supported-types')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id);

    expect(res.status).toBe(200);
    expect(res.body.data.activeTypes.map((t) => t.type)).toEqual([
      'PROFORMA_INVOICE',
      'COMMERCIAL_INVOICE',
      'PACKING_LIST',
      'CERTIFICATE_OF_ORIGIN_DRAFT'
    ]);
    expect(res.body.data.plannedTypes.map((t) => t.type)).toEqual(
      expect.arrayContaining([
        'SHIPPING_INSTRUCTION',
        'SALES_CONTRACT',
        'PURCHASE_ORDER',
        'INSPECTION_CERTIFICATE',
        'INSURANCE_CERTIFICATE'
      ])
    );
  });

  it(
    'generates real A4 PDFs for Proforma Invoice, Commercial Invoice, Packing List, and COO Draft, stores them in Phase 3 private storage, enforces HS code verification rules, and supports multi-page output',
    async () => {
      const owner = await createAuthenticatedActor(app, {
        name: 'Gen Owner',
        email: 'p5owner@test.com'
      });
      const { company } = await createCompanyWorkspace(app, owner.accessToken, {
        companyName: 'Bharat Precision Exports Pvt Ltd',
        country: 'India'
      });
      const { quotation, order, shipment } = await seedTradeWorkspace(
        owner.accessToken,
        company._id
      );

      // 1. Proforma Invoice from Quotation (with decimal charges + branding)
      const piRes = await request(app)
        .post('/api/v1/document-generation/generate')
        .set('Authorization', `Bearer ${owner.accessToken}`)
        .set('x-company-id', company._id)
        .send({
          documentType: 'PROFORMA_INVOICE',
          sourceEntityType: 'QUOTATION',
          sourceEntityId: quotation._id,
          branding: {
            primaryColor: '#1E3A8A',
            contactEmail: 'exports@bharatprecision.in',
            footerText: 'Subject to Mumbai jurisdiction'
          }
        });

      expect(piRes.status).toBe(201);
      const piDoc = piRes.body.data.generatedDocument;
      expect(piDoc.generatedDocumentNumber).toMatch(/^PI-\d{4}-\d{5}$/);
      expect(piDoc.status).toBe('GENERATED');
      expect(piDoc.generationVersion).toBe(1);
      expect(piDoc.renderedFileDocumentId).toBeTruthy();

      const expectedPiMath = calculateDocumentFinancials({
        lineItems: [
          {
            productName: 'Precision Brass Valve',
            quantity: 10,
            unitPrice: 12.34,
            discountType: 'FIXED',
            discountValue: 3.4
          },
          { productName: 'Stainless Flange Assembly', quantity: 5, unitPrice: 20.11 }
        ],
        discount: { type: 'PERCENTAGE', value: 10 },
        additionalCharges: [{ label: 'Port Handling', amount: 25 }],
        tax: { rate: 5 }
      });
      expect(piDoc.financialSnapshot.subtotal).toBe(expectedPiMath.subtotal);
      expect(piDoc.financialSnapshot.grandTotal).toBe(expectedPiMath.totalAmount);

      // Download Proforma PDF via signed download URL and check magic header + Phase 3 SHA-256
      const piDlMeta = await request(app)
        .get(`/api/v1/document-generation/${piDoc._id}/download-url`)
        .set('Authorization', `Bearer ${owner.accessToken}`)
        .set('x-company-id', company._id);
      expect(piDlMeta.status).toBe(200);
      expect(piDlMeta.body.data.downloadPath).toContain('/api/v1/documents/storage/download');

      const piPdfHttp = await request(app)
        .get(piDlMeta.body.data.downloadPath)
        .buffer(true)
        .parse(pdfResponseParser);
      expect(piPdfHttp.status).toBe(200);
      expect(piPdfHttp.headers['content-type']).toContain('application/pdf');
      expect(piPdfHttp.body.subarray(0, 5).toString('ascii')).toBe('%PDF-');
      expect(piPdfHttp.body.length).toBeGreaterThan(2000);

      // Verify SHA-256 matches linked Phase 3 Document record
      const phase3DocRes = await request(app)
        .get(`/api/v1/documents/${piDoc.renderedFileDocumentId}`)
        .set('Authorization', `Bearer ${owner.accessToken}`)
        .set('x-company-id', company._id);
      expect(phase3DocRes.status).toBe(200);
      expect(phase3DocRes.body.data.document.checksumSHA256).toBe(sha256Hex(piPdfHttp.body));
      expect(phase3DocRes.body.data.document.category).toBe('PROFORMA_INVOICE');

      // 2. Commercial Invoice from Shipment — verifies HS code rule (only VERIFIED included)
      const ciRes = await request(app)
        .post('/api/v1/document-generation/generate')
        .set('Authorization', `Bearer ${owner.accessToken}`)
        .set('x-company-id', company._id)
        .send({
          documentType: 'COMMERCIAL_INVOICE',
          sourceEntityType: 'SHIPMENT',
          sourceEntityId: shipment._id,
          manualOverrides: {
            chargesBreakdown: {
              freightCharge: 120.55,
              insuranceCharge: 29.45,
              otherCharges: [{ label: 'Export Packing', amount: 15.25 }]
            },
            tax: { rate: 5 }
          }
        });

      expect(ciRes.status).toBe(201);
      const ciDoc = ciRes.body.data.generatedDocument;
      expect(ciDoc.generatedDocumentNumber).toMatch(/^CI-\d{4}-\d{5}$/);
      expect(ciDoc.effectiveData.lineItems[0].hsCode).toBe('84818090');
      expect(ciDoc.effectiveData.lineItems[1].hsCode).toBe('');
      expect(ciDoc.warnings.some((w) => w.includes('unverified HS code'))).toBe(true);
      expect(ciDoc.financialSnapshot.freightCharge).toBe(120.55);
      expect(ciDoc.financialSnapshot.insuranceCharge).toBe(29.45);
      expect(ciDoc.financialSnapshot.additionalChargesTotal).toBe(165.25);

      // 3. Packing List from Shipment
      const plRes = await request(app)
        .post('/api/v1/document-generation/generate')
        .set('Authorization', `Bearer ${owner.accessToken}`)
        .set('x-company-id', company._id)
        .send({
          documentType: 'PACKING_LIST',
          sourceEntityType: 'SHIPMENT',
          sourceEntityId: shipment._id,
          manualOverrides: {
            references: { invoiceReference: ciDoc.generatedDocumentNumber }
          }
        });
      expect(plRes.status).toBe(201);
      const plDoc = plRes.body.data.generatedDocument;
      expect(plDoc.generatedDocumentNumber).toMatch(/^PL-\d{4}-\d{5}$/);
      expect(plDoc.effectiveData.logistics.packageDetails.totalGrossWeight).toBe(540.25);

      // 4. Certificate of Origin Draft + Multi-page line items
      const manyLines = Array.from({ length: 34 }, (_, idx) => ({
        productName: `Export Component Item #${idx + 1} - Precision Industrial Subassembly`,
        sku: `SKU-${1000 + idx}`,
        description: 'Machined industrial alloy component for hydraulic distribution',
        hsCode: '84818090',
        countryOfOrigin: 'India',
        unitOfMeasurement: 'PCS',
        quantity: 10 + idx,
        unitPrice: 15.5
      }));

      const cooRes = await request(app)
        .post('/api/v1/document-generation/generate')
        .set('Authorization', `Bearer ${owner.accessToken}`)
        .set('x-company-id', company._id)
        .send({
          documentType: 'CERTIFICATE_OF_ORIGIN_DRAFT',
          sourceEntityType: 'ORDER',
          sourceEntityId: order._id,
          manualOverrides: {
            logistics: {
              originCountry: 'India',
              destinationCountry: 'Germany'
            },
            lineItems: manyLines
          }
        });

      expect(cooRes.status).toBe(201);
      const cooDoc = cooRes.body.data.generatedDocument;
      expect(cooDoc.generatedDocumentNumber).toMatch(/^COO-\d{4}-\d{5}$/);

      const cooPreviewRes = await request(app)
        .get(`/api/v1/document-generation/${cooDoc._id}/preview`)
        .set('Authorization', `Bearer ${owner.accessToken}`)
        .set('x-company-id', company._id);
      expect(cooPreviewRes.status).toBe(200);
      expect(cooPreviewRes.body.data.htmlPreview).toContain(
        'DRAFT — NOT AN OFFICIALLY CERTIFIED CERTIFICATE OF ORIGIN'
      );

      const cooDlMeta = await request(app)
        .get(`/api/v1/document-generation/${cooDoc._id}/download-url`)
        .set('Authorization', `Bearer ${owner.accessToken}`)
        .set('x-company-id', company._id);
      const cooPdfHttp = await request(app)
        .get(cooDlMeta.body.data.downloadPath)
        .buffer(true)
        .parse(pdfResponseParser);
      expect(cooPdfHttp.status).toBe(200);
      expect(cooPdfHttp.body.subarray(0, 5).toString('ascii')).toBe('%PDF-');
      // Chromium PDF /Count N on the Pages dictionary or multiple /Type /Page objects
      const pdfAscii = cooPdfHttp.body.toString('latin1');
      const countMatch = pdfAscii.match(/\/Type\s*\/Pages[^>]*\/Count\s+(\d+)/);
      const pageCount = countMatch ? Number(countMatch[1]) : 1;
      expect(pageCount).toBeGreaterThan(1);
    },
    35000
  );

  it(
    'blocks unapproved AI extractions and maps only APPROVED human-reviewed fields from DocumentProcessing',
    async () => {
      const owner = await createAuthenticatedActor(app, {
        name: 'AI Gate Owner',
        email: 'p5ai@test.com'
      });
      const { company } = await createCompanyWorkspace(app, owner.accessToken, {
        companyName: 'Verified Exports Inc',
        country: 'India'
      });

      const docStubRes = await request(app)
        .post('/api/v1/documents/upload-intent')
        .set('Authorization', `Bearer ${owner.accessToken}`)
        .set('x-company-id', company._id)
        .send({
          originalFileName: 'po-scan.pdf',
          mimeType: 'application/pdf',
          fileSize: 50,
          category: 'PURCHASE_ORDER',
          entityType: 'COMPANY',
          entityId: company._id
        });
      const docId = docStubRes.body.data.document._id;

      // Create PENDING DocumentProcessing record directly
      const pendingProc = await DocumentProcessing.create({
        companyId: company._id,
        documentId: docId,
        documentVersionId: docId,
        processingNumber: 'PROC-2026-00001',
        documentCategory: 'PURCHASE_ORDER',
        detectedDocumentType: 'PURCHASE_ORDER',
        status: 'REVIEW_REQUIRED',
        reviewDecision: 'PENDING',
        ocrProvider: 'local',
        aiProvider: 'openai',
        requestedBy: owner.user._id,
        extractedFields: [
          {
            fieldKey: 'buyerName',
            fieldLabel: 'Buyer Name',
            value: 'Unreviewed AI Guess Corp',
            confidence: 0.65,
            source: { documentId: docId, documentVersionId: docId, page: 1, evidenceText: 'Guess' },
            reviewStatus: 'PENDING'
          }
        ]
      });

      const blockedPreview = await request(app)
        .post('/api/v1/document-generation/preview')
        .set('Authorization', `Bearer ${owner.accessToken}`)
        .set('x-company-id', company._id)
        .send({
          documentType: 'COMMERCIAL_INVOICE',
          sourceEntityType: 'DOCUMENT_PROCESSING',
          sourceEntityId: pendingProc._id
        });

      expect(blockedPreview.status).toBe(422);
      expect(blockedPreview.body.error.code).toBe('EXTRACTION_NOT_APPROVED');

      // Approve extraction with mix of ACCEPTED, EDITED, and REJECTED fields
      const approvedProc = await DocumentProcessing.create({
        companyId: company._id,
        documentId: docId,
        documentVersionId: docId,
        processingNumber: 'PROC-2026-00002',
        documentCategory: 'PURCHASE_ORDER',
        detectedDocumentType: 'PURCHASE_ORDER',
        status: 'COMPLETED',
        reviewDecision: 'APPROVED',
        reviewedBy: owner.user._id,
        reviewedAt: new Date(),
        ocrProvider: 'local',
        aiProvider: 'openai',
        requestedBy: owner.user._id,
        extractedFields: [
          {
            fieldKey: 'buyerName',
            fieldLabel: 'Buyer Name',
            value: 'Approved Nordic Buyer AB',
            confidence: 0.92,
            source: { documentId: docId, documentVersionId: docId, page: 1, evidenceText: 'Buyer' },
            reviewStatus: 'EDITED'
          },
          {
            fieldKey: 'buyerAddress',
            fieldLabel: 'Buyer Address',
            value: 'Rejected Hallucinated Street',
            confidence: 0.4,
            source: { documentId: docId, documentVersionId: docId, page: 1, evidenceText: 'Noise' },
            reviewStatus: 'REJECTED'
          },
          {
            fieldKey: 'currency',
            fieldLabel: 'Currency',
            value: 'EUR',
            confidence: 0.99,
            source: { documentId: docId, documentVersionId: docId, page: 1, evidenceText: 'EUR' },
            reviewStatus: 'ACCEPTED'
          },
          {
            fieldKey: 'incoterm',
            fieldLabel: 'Incoterm',
            value: 'FOB',
            confidence: 0.95,
            source: { documentId: docId, documentVersionId: docId, page: 1, evidenceText: 'FOB' },
            reviewStatus: 'ACCEPTED'
          },
          {
            fieldKey: 'poNumber',
            fieldLabel: 'PO Number',
            value: 'PO-SE-2026-77',
            confidence: 0.98,
            source: { documentId: docId, documentVersionId: docId, page: 1, evidenceText: 'PO-SE' },
            reviewStatus: 'ACCEPTED'
          },
          {
            fieldKey: 'lineItems[0].productName',
            fieldLabel: 'Product Name',
            lineItemIndex: 0,
            value: 'Industrial Copper Busbar',
            confidence: 0.97,
            source: { documentId: docId, documentVersionId: docId, page: 1, evidenceText: 'Busbar' },
            reviewStatus: 'ACCEPTED'
          },
          {
            fieldKey: 'lineItems[0].quantity',
            fieldLabel: 'Item Quantity',
            lineItemIndex: 0,
            value: 50,
            confidence: 0.97,
            source: { documentId: docId, documentVersionId: docId, page: 1, evidenceText: '50' },
            reviewStatus: 'ACCEPTED'
          },
          {
            fieldKey: 'lineItems[0].unitPrice',
            fieldLabel: 'Item Unit Price',
            lineItemIndex: 0,
            value: 40,
            confidence: 0.97,
            source: { documentId: docId, documentVersionId: docId, page: 1, evidenceText: '40' },
            reviewStatus: 'ACCEPTED'
          }
        ]
      });

      const okPreview = await request(app)
        .post('/api/v1/document-generation/preview')
        .set('Authorization', `Bearer ${owner.accessToken}`)
        .set('x-company-id', company._id)
        .send({
          documentType: 'COMMERCIAL_INVOICE',
          sourceEntityType: 'DOCUMENT_PROCESSING',
          sourceEntityId: approvedProc._id
        });

      expect(okPreview.status).toBe(200);
      expect(okPreview.body.data.effectiveData.buyer.name).toBe('Approved Nordic Buyer AB');
      expect(okPreview.body.data.effectiveData.buyer.address).toBe('');
      expect(okPreview.body.data.effectiveData.references.purchaseOrderNumber).toBe('PO-SE-2026-77');
      expect(okPreview.body.data.financialSnapshot.grandTotal).toBe(2000);
      expect(okPreview.body.data.canGenerate).toBe(false);
      expect(
        okPreview.body.data.validationReport.missingFields.some((f) => f.fieldKey === 'buyer')
      ).toBe(true);

      const completedPreview = await request(app)
        .post('/api/v1/document-generation/preview')
        .set('Authorization', `Bearer ${owner.accessToken}`)
        .set('x-company-id', company._id)
        .send({
          documentType: 'COMMERCIAL_INVOICE',
          sourceEntityType: 'DOCUMENT_PROCESSING',
          sourceEntityId: approvedProc._id,
          manualOverrides: {
            buyer: { address: 'Kungsgatan 12, 111 43 Stockholm, Sweden' }
          }
        });
      expect(completedPreview.status).toBe(200);
      expect(completedPreview.body.data.canGenerate).toBe(true);
    }
  );

  it(
    'handles pre-generation validation, incomplete draft PATCH editing with deterministic recalculation, approval immutability, and regeneration versioning',
    async () => {
      const owner = await createAuthenticatedActor(app, {
        name: 'Lifecycle Owner',
        email: 'p5life@test.com'
      });
      const reviewer = await createAuthenticatedActor(app, {
        name: 'Lifecycle Reviewer',
        email: 'p5rev@test.com'
      });
      const operator = await createAuthenticatedActor(app, {
        name: 'Lifecycle Operator',
        email: 'p5op@test.com'
      });

      const { company } = await createCompanyWorkspace(app, owner.accessToken);
      await addMemberToCompany(
        app,
        owner.accessToken,
        company._id,
        reviewer.user.email,
        COMPANY_ROLES.REVIEWER_APPROVER
      );
      await addMemberToCompany(
        app,
        owner.accessToken,
        company._id,
        operator.user.email,
        COMPANY_ROLES.EXPORTER_OPERATOR
      );

      // Create an APPROVED DocumentProcessing record lacking buyer.address and weights
      const docStubRes = await request(app)
        .post('/api/v1/documents/upload-intent')
        .set('Authorization', `Bearer ${operator.accessToken}`)
        .set('x-company-id', company._id)
        .send({
          originalFileName: 'order-extract.pdf',
          mimeType: 'application/pdf',
          fileSize: 50,
          category: 'PURCHASE_ORDER',
          entityType: 'COMPANY',
          entityId: company._id
        });
      const stubDocId = docStubRes.body.data.document._id;

      const missingProc = await DocumentProcessing.create({
        companyId: company._id,
        documentId: stubDocId,
        documentVersionId: stubDocId,
        processingNumber: 'PROC-2026-00099',
        documentCategory: 'PURCHASE_ORDER',
        detectedDocumentType: 'PURCHASE_ORDER',
        status: 'COMPLETED',
        reviewDecision: 'APPROVED',
        reviewedBy: reviewer.user._id,
        reviewedAt: new Date(),
        ocrProvider: 'local',
        aiProvider: 'openai',
        requestedBy: operator.user._id,
        extractedFields: [
          {
            fieldKey: 'buyerName',
            fieldLabel: 'Buyer Name',
            value: 'Missing Info Buyer Ltd',
            confidence: 0.95,
            source: { documentId: stubDocId, documentVersionId: stubDocId, page: 1, evidenceText: 'Buyer' },
            reviewStatus: 'ACCEPTED'
          },
          {
            fieldKey: 'currency',
            fieldLabel: 'Currency',
            value: 'USD',
            confidence: 0.99,
            source: { documentId: stubDocId, documentVersionId: stubDocId, page: 1, evidenceText: 'USD' },
            reviewStatus: 'ACCEPTED'
          },
          {
            fieldKey: 'lineItems[0].productName',
            fieldLabel: 'Product Name',
            lineItemIndex: 0,
            value: 'Heavy Bearing',
            confidence: 0.95,
            source: { documentId: stubDocId, documentVersionId: stubDocId, page: 1, evidenceText: 'Bearing' },
            reviewStatus: 'ACCEPTED'
          },
          {
            fieldKey: 'lineItems[0].quantity',
            fieldLabel: 'Quantity',
            lineItemIndex: 0,
            value: 20,
            confidence: 0.95,
            source: { documentId: stubDocId, documentVersionId: stubDocId, page: 1, evidenceText: '20' },
            reviewStatus: 'ACCEPTED'
          },
          {
            fieldKey: 'lineItems[0].unitPrice',
            fieldLabel: 'Unit Price',
            lineItemIndex: 0,
            value: 15,
            confidence: 0.95,
            source: { documentId: stubDocId, documentVersionId: stubDocId, page: 1, evidenceText: '15' },
            reviewStatus: 'ACCEPTED'
          }
        ]
      });

      // Commercial Invoice lacks buyer.address -> fails validation unless saveIncompleteDraft
      const failGen = await request(app)
        .post('/api/v1/document-generation/generate')
        .set('Authorization', `Bearer ${operator.accessToken}`)
        .set('x-company-id', company._id)
        .send({
          documentType: 'COMMERCIAL_INVOICE',
          sourceEntityType: 'DOCUMENT_PROCESSING',
          sourceEntityId: missingProc._id
        });
      expect(failGen.status).toBe(422);
      expect(failGen.body.error.code).toBe('PRE_GENERATION_VALIDATION_FAILED');

      const draftRes = await request(app)
        .post('/api/v1/document-generation/generate')
        .set('Authorization', `Bearer ${operator.accessToken}`)
        .set('x-company-id', company._id)
        .send({
          documentType: 'COMMERCIAL_INVOICE',
          sourceEntityType: 'DOCUMENT_PROCESSING',
          sourceEntityId: missingProc._id,
          saveIncompleteDraft: true
        });
      expect(draftRes.status).toBe(201);
      const draftDoc = draftRes.body.data.generatedDocument;
      expect(draftDoc.status).toBe('NEEDS_INFORMATION');
      expect(draftDoc.renderedFileDocumentId).toBeNull();

      // PATCH fills missing buyer address + freight charge -> recalculates & promotes to GENERATED
      setPdfRendererOverride({
        renderHtmlToPdf: async () => Buffer.from('%PDF-1.4\n%Mock V1 PDF\n%%EOF\n')
      });

      const patchRes = await request(app)
        .patch(`/api/v1/document-generation/${draftDoc._id}`)
        .set('Authorization', `Bearer ${operator.accessToken}`)
        .set('x-company-id', company._id)
        .send({
          manualOverrides: {
            buyer: { address: '450 Harbour Quay, Vancouver, BC, Canada' },
            chargesBreakdown: { freightCharge: 55 }
          }
        });
      expect(patchRes.status).toBe(200);
      expect(patchRes.body.data.generatedDocument.status).toBe('GENERATED');
      expect(patchRes.body.data.generatedDocument.financialSnapshot.grandTotal).toBe(355);
      expect(patchRes.body.data.generatedDocument.renderedFileDocumentId).toBeTruthy();

      // Operator cannot approve (403); Reviewer can approve (200)
      const opApprove = await request(app)
        .post(`/api/v1/document-generation/${draftDoc._id}/approve`)
        .set('Authorization', `Bearer ${operator.accessToken}`)
        .set('x-company-id', company._id)
        .send({ comment: 'Attempting unauthorized approval' });
      expect(opApprove.status).toBe(403);

      const revApprove = await request(app)
        .post(`/api/v1/document-generation/${draftDoc._id}/approve`)
        .set('Authorization', `Bearer ${reviewer.accessToken}`)
        .set('x-company-id', company._id)
        .send({ comment: 'Verified against warehouse tally' });
      expect(revApprove.status).toBe(200);
      expect(revApprove.body.data.generatedDocument.status).toBe('APPROVED');

      // Approved document is immutable on PATCH
      const mutateApproved = await request(app)
        .patch(`/api/v1/document-generation/${draftDoc._id}`)
        .set('Authorization', `Bearer ${operator.accessToken}`)
        .set('x-company-id', company._id)
        .send({ title: 'Silent Edit Attempt' });
      expect(mutateApproved.status).toBe(422);
      expect(mutateApproved.body.error.code).toBe('GENERATED_DOCUMENT_IMMUTABLE');

      // Regenerate creates v2 and supersedes v1 without losing v1 PDF
      setPdfRendererOverride({
        renderHtmlToPdf: async () => Buffer.from('%PDF-1.4\n%Mock V2 PDF\n%%EOF\n')
      });
      const regenRes = await request(app)
        .post(`/api/v1/document-generation/${draftDoc._id}/regenerate`)
        .set('Authorization', `Bearer ${operator.accessToken}`)
        .set('x-company-id', company._id)
        .send({
          title: 'Revised Packing List v2',
          manualOverrides: {
            logistics: {
              packageDetails: {
                totalPackages: 5,
                packageType: 'Pallets',
                totalNetWeight: 210,
                totalGrossWeight: 245,
                weightUnit: 'KG'
              }
            }
          }
        });
      expect(regenRes.status).toBe(201);
      const v2Doc = regenRes.body.data.generatedDocument;
      expect(v2Doc.generatedDocumentNumber).toBe(draftDoc.generatedDocumentNumber);
      expect(v2Doc.generationVersion).toBe(2);
      expect(v2Doc.status).toBe('GENERATED');

      const versionsRes = await request(app)
        .get(`/api/v1/document-generation/${v2Doc._id}/versions`)
        .set('Authorization', `Bearer ${reviewer.accessToken}`)
        .set('x-company-id', company._id);
      expect(versionsRes.status).toBe(200);
      expect(versionsRes.body.data.versions).toHaveLength(2);
      const v1Summary = versionsRes.body.data.versions.find((v) => v.generationVersion === 1);
      expect(v1Summary.status).toBe('SUPERSEDED');
      expect(v1Summary.renderedFileDocumentId).toBeTruthy();

      // Reviewer rejects v2, then archives v2
      const rejectRes = await request(app)
        .post(`/api/v1/document-generation/${v2Doc._id}/reject`)
        .set('Authorization', `Bearer ${reviewer.accessToken}`)
        .set('x-company-id', company._id)
        .send({ reason: 'Gross weight mismatch with carrier receipt' });
      expect(rejectRes.status).toBe(200);
      expect(rejectRes.body.data.generatedDocument.status).toBe('REJECTED');

      const archiveRes = await request(app)
        .post(`/api/v1/document-generation/${v2Doc._id}/archive`)
        .set('Authorization', `Bearer ${reviewer.accessToken}`)
        .set('x-company-id', company._id)
        .send({ reason: 'Superseded operationally' });
      expect(archiveRes.status).toBe(200);
      expect(archiveRes.body.data.generatedDocument.status).toBe('ARCHIVED');
    }
  );

  it('enforces cross-company isolation and records FAILED generation cleanly on PDF renderer errors', async () => {
    const ownerA = await createAuthenticatedActor(app, {
      name: 'Tenant A',
      email: 'p5ta@test.com'
    });
    const ownerB = await createAuthenticatedActor(app, {
      name: 'Tenant B',
      email: 'p5tb@test.com'
    });
    const { company: companyA } = await createCompanyWorkspace(app, ownerA.accessToken, {
      companyName: 'Company A Exports'
    });
    const { company: companyB } = await createCompanyWorkspace(app, ownerB.accessToken, {
      companyName: 'Company B Exports'
    });

    const tradeA = await seedTradeWorkspace(ownerA.accessToken, companyA._id);

    // Company B cannot generate a document using Company A's Order
    const crossGenRes = await request(app)
      .post('/api/v1/document-generation/generate')
      .set('Authorization', `Bearer ${ownerB.accessToken}`)
      .set('x-company-id', companyB._id)
      .send({
        documentType: 'COMMERCIAL_INVOICE',
        sourceEntityType: 'ORDER',
        sourceEntityId: tradeA.order._id
      });
    expect(crossGenRes.status).toBe(404);

    // Mock PDF renderer failure -> records FAILED state + audit log
    setPdfRendererOverride({
      renderHtmlToPdf: async () => {
        throw new Error('Simulated Chromium crash during PDF export');
      }
    });

    const failRes = await request(app)
      .post('/api/v1/document-generation/generate')
      .set('Authorization', `Bearer ${ownerA.accessToken}`)
      .set('x-company-id', companyA._id)
      .send({
        documentType: 'COMMERCIAL_INVOICE',
        sourceEntityType: 'ORDER',
        sourceEntityId: tradeA.order._id
      });
    expect(failRes.status).toBe(500);

    const listFailed = await request(app)
      .get('/api/v1/document-generation?status=FAILED')
      .set('Authorization', `Bearer ${ownerA.accessToken}`)
      .set('x-company-id', companyA._id);
    expect(listFailed.status).toBe(200);
    expect(listFailed.body.data.generatedDocuments).toHaveLength(1);
    const failedGenDoc = listFailed.body.data.generatedDocuments[0];
    expect(failedGenDoc.renderedFileDocumentId).toBeNull();

    const failAudit = await AuditLog.findOne({
      companyId: companyA._id,
      action: 'DOCUMENT_GENERATION_FAILED',
      resourceId: String(failedGenDoc._id)
    }).lean();
    expect(failAudit).toBeTruthy();

    // Generate valid doc with mock buffer so Company B cross-company fetch/download can be checked
    setPdfRendererOverride({
      renderHtmlToPdf: async () => Buffer.from('%PDF-1.4\n%Tenant A Only\n%%EOF\n')
    });
    const okRes = await request(app)
      .post('/api/v1/document-generation/generate')
      .set('Authorization', `Bearer ${ownerA.accessToken}`)
      .set('x-company-id', companyA._id)
      .send({
        documentType: 'PROFORMA_INVOICE',
        sourceEntityType: 'QUOTATION',
        sourceEntityId: tradeA.quotation._id
      });
    expect(okRes.status).toBe(201);
    const docAId = okRes.body.data.generatedDocument._id;

    const crossGet = await request(app)
      .get(`/api/v1/document-generation/${docAId}`)
      .set('Authorization', `Bearer ${ownerB.accessToken}`)
      .set('x-company-id', companyB._id);
    expect(crossGet.status).toBe(404);

    const crossDl = await request(app)
      .get(`/api/v1/document-generation/${docAId}/download-url`)
      .set('Authorization', `Bearer ${ownerB.accessToken}`)
      .set('x-company-id', companyB._id);
    expect(crossDl.status).toBe(404);
  });

  it('bounds >500-char PDF renderer errors safely in Mongoose history.note, strips host paths, and maps missing browser or timeouts to 503/504 instead of 422 DB_VALIDATION_ERROR', async () => {
    const owner = await createAuthenticatedActor(app, {
      name: 'PDF Failure Owner',
      email: 'p5failbounds@test.com'
    });
    const { company } = await createCompanyWorkspace(app, owner.accessToken, {
      companyName: 'Resilient PDF Exports Ltd'
    });
    const trade = await seedTradeWorkspace(owner.accessToken, company._id);

    // 1. Browser missing executable > 500 chars -> 503 PDF_RENDERER_UNAVAILABLE (never 422 DB_VALIDATION_ERROR)
    const longMissingExeMsg =
      "browserType.launch: Executable doesn't exist at /opt/render/.cache/ms-playwright/chromium-1140/chrome-linux/chrome " +
      'Please run `npx playwright install` to download new browsers. ' +
      'X'.repeat(650);
    setPdfRendererOverride({
      renderHtmlToPdf: async () => {
        throw new Error(longMissingExeMsg);
      }
    });

    const missingExeRes = await request(app)
      .post('/api/v1/document-generation/generate')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({
        documentType: 'PROFORMA_INVOICE',
        sourceEntityType: 'QUOTATION',
        sourceEntityId: trade.quotation._id
      });
    expect(missingExeRes.status).toBe(503);
    expect(missingExeRes.body.error.code).toBe('PDF_RENDERER_UNAVAILABLE');
    expect(missingExeRes.body.error.message).not.toContain('/opt/render');

    // 2. Browser launch / render timeout -> 504 PDF_RENDER_TIMEOUT
    setPdfRendererOverride({
      renderHtmlToPdf: async () => {
        const timeoutErr = new Error('page.pdf: Timeout 30000ms exceeded waiting for Chromium');
        timeoutErr.name = 'TimeoutError';
        throw timeoutErr;
      }
    });

    const timeoutRes = await request(app)
      .post('/api/v1/document-generation/generate')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({
        documentType: 'COMMERCIAL_INVOICE',
        sourceEntityType: 'SHIPMENT',
        sourceEntityId: trade.shipment._id
      });
    expect(timeoutRes.status).toBe(504);
    expect(timeoutRes.body.error.code).toBe('PDF_RENDER_TIMEOUT');

    // 3. Verify FAILED records were persisted cleanly with bounded history[].note <= 500 chars
    const failedList = await request(app)
      .get('/api/v1/document-generation?status=FAILED')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id);
    expect(failedList.status).toBe(200);
    expect(failedList.body.data.generatedDocuments).toHaveLength(2);
    for (const doc of failedList.body.data.generatedDocuments) {
      const failEntry = doc.history.find((h) => h.action === 'GENERATION_FAILED');
      expect(failEntry).toBeTruthy();
      expect(failEntry.note.length).toBeLessThanOrEqual(500);
      expect(failEntry.note).not.toContain('/opt/render');
    }
  });
});
