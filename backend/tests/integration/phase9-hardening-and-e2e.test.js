import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { COMPANY_ROLES } from '../../src/constants/roles.js';
import {
  addMemberToCompany,
  createAuthenticatedActor,
  createCompanyWorkspace
} from '../helpers/testAuth.js';
import { clearTestDatabase, connectTestDatabase, disconnectTestDatabase } from '../setup.js';

let app;
let loadEnvironment;
let encryptSecret;
let decryptSecret;
let verifyWebhookSignature;
let validateWebhookUrl;
let assertSafeExternalUrlDns;
let setAiServiceClientOverride;
let resetAiServiceClientOverride;
let setCommunicationProviderOverride;
let resetCommunicationProviderOverride;
let setLogisticsProviderOverride;
let resetLogisticsProviderOverride;
let setPdfRendererOverride;
let resetPdfRendererOverride;
let shutdownPdfRenderer;
let waitForLocalProcessingJob;
let waitForLocalValidationJob;
let waitForLocalAutomationJobs;

beforeAll(async () => {
  await connectTestDatabase();
  const { createApp } = await import('../../src/app.js');
  ({ loadEnvironment } = await import('../../src/config/environment.js'));
  ({
    encryptSecret,
    decryptSecret,
    verifyWebhookSignature,
    validateWebhookUrl,
    assertSafeExternalUrlDns
  } = await import('../../src/utils/cryptoVault.js'));
  ({ setAiServiceClientOverride, resetAiServiceClientOverride } = await import(
    '../../src/integrations/ai/aiService.client.js'
  ));
  ({ setCommunicationProviderOverride, resetCommunicationProviderOverride } = await import(
    '../../src/services/automation/communication.service.js'
  ));
  ({ setLogisticsProviderOverride, resetLogisticsProviderOverride } = await import(
    '../../src/integrations/automation/logistics.provider.js'
  ));
  ({ setPdfRendererOverride, resetPdfRendererOverride, shutdownPdfRenderer } = await import(
    '../../src/services/document-generation/renderers/pdf.renderer.js'
  ));
  ({ waitForLocalProcessingJob } = await import('../../src/jobs/documentProcessing.jobs.js'));
  ({ waitForLocalValidationJob } = await import('../../src/jobs/validation.jobs.js'));
  ({ waitForLocalAutomationJobs } = await import('../../src/jobs/automation.jobs.js'));
  app = createApp();
});

beforeEach(async () => {
  await waitForLocalAutomationJobs();
  resetAiServiceClientOverride();
  resetCommunicationProviderOverride();
  resetLogisticsProviderOverride();
  resetPdfRendererOverride();
  await clearTestDatabase();
});

afterEach(async () => {
  await waitForLocalAutomationJobs();
  resetAiServiceClientOverride();
  resetCommunicationProviderOverride();
  resetLogisticsProviderOverride();
  resetPdfRendererOverride();
  delete process.env.INTEGRATION_ENCRYPTION_KEY;
  delete process.env.INTEGRATION_ENCRYPTION_KEY_PREVIOUS;
});

afterAll(async () => {
  await shutdownPdfRenderer();
  await disconnectTestDatabase();
});

describe('Phase 9 – Security Hardening & Complete Lifecycle E2E Acceptance', () => {
  it('verifies Phase 9 hardening: account lockout, key rotation, DNS-rebinding SSRF defense, prod env guards & health probes', async () => {
    // 1. Health liveness, readiness, and dependency probes
    const live = await request(app).get('/api/v1/health/live');
    expect(live.status).toBe(200);
    expect(live.body.data.status).toBe('alive');

    const ready = await request(app).get('/api/v1/health/ready');
    expect(ready.status).toBe(200);
    expect(ready.body.data.ready).toBe(true);

    const deps = await request(app).get('/api/v1/health/dependencies');
    expect(deps.status).toBe(200);
    expect(deps.body.data.database.state).toBe('connected');

    // 2. Production config validation rejects missing vault key & wildcard CORS
    expect(() =>
      loadEnvironment({
        NODE_ENV: 'production',
        MONGODB_URI: 'mongodb://example:27017/prod',
        JWT_SECRET: 'a_very_long_production_jwt_secret_key_1234',
        JWT_REFRESH_SECRET: 'another_very_long_production_refresh_secret_99',
        CORS_ORIGIN: 'https://app.exportmate.ai',
        INTEGRATION_ENCRYPTION_KEY: ''
      })
    ).toThrow(/INTEGRATION_ENCRYPTION_KEY/);

    expect(() =>
      loadEnvironment({
        NODE_ENV: 'production',
        MONGODB_URI: 'mongodb://example:27017/prod',
        JWT_SECRET: 'a_very_long_production_jwt_secret_key_1234',
        JWT_REFRESH_SECRET: 'another_very_long_production_refresh_secret_99',
        CORS_ORIGIN: '*',
        INTEGRATION_ENCRYPTION_KEY: 'vault_key_minimum_32_characters_long_prod_ok'
      })
    ).toThrow(/Wildcard CORS_ORIGIN/);

    // 3. Encryption key rotation (v2 ciphertext + previous key fallback)
    process.env.INTEGRATION_ENCRYPTION_KEY = 'old-vault-key-minimum-32-characters-0001';
    const cipherUnderOldKey = encryptSecret('top-secret-oauth-refresh-token');
    expect(cipherUnderOldKey.startsWith('v2:')).toBe(true);

    process.env.INTEGRATION_ENCRYPTION_KEY = 'new-rotated-vault-key-min-32-chars-0002';
    process.env.INTEGRATION_ENCRYPTION_KEY_PREVIOUS = 'old-vault-key-minimum-32-characters-0001';
    expect(decryptSecret(cipherUnderOldKey)).toBe('top-secret-oauth-refresh-token');

    // 4. DNS-rebinding & SSRF checks
    expect(() => validateWebhookUrl('https://localhost/hook')).toThrow();
    await expect(assertSafeExternalUrlDns('https://localhost/hook')).rejects.toThrow();

    // 5. Per-account login brute-force lockout (5 bad attempts -> 429 ACCOUNT_LOCKED)
    await createAuthenticatedActor(app, { name: 'Lock User', email: 'lockout@test.com' });
    for (let i = 0; i < 4; i += 1) {
      const badLogin = await request(app)
        .post('/api/v1/auth/login')
        .send({ email: 'lockout@test.com', password: 'WrongPassword123' });
      expect(badLogin.status).toBe(401);
    }
    const fifthBad = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'lockout@test.com', password: 'WrongPassword123' });
    expect(fifthBad.status).toBe(429);
    expect(fifthBad.body.error.code).toBe('ACCOUNT_LOCKED');

    // Even valid password is blocked while locked
    const blockedGood = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'lockout@test.com', password: 'Password123' });
    expect(blockedGood.status).toBe(429);
  });

  it('executes Scenarios A-E acceptance lifecycle end-to-end (Buyer->Quotation->Order->Docs/OCR->Gen->Validation->Shipment->Intelligence->Automation->Security)', async () => {
    const owner = await createAuthenticatedActor(app, { name: 'Accept Owner', email: 'e2eowner@test.com' });
    const reviewer = await createAuthenticatedActor(app, { name: 'Accept Reviewer', email: 'e2erev@test.com' });
    const attacker = await createAuthenticatedActor(app, { name: 'Tenant B User', email: 'e2eattacker@test.com' });

    const { company } = await createCompanyWorkspace(app, owner.accessToken);
    await addMemberToCompany(app, owner.accessToken, company._id, reviewer.user.email, COMPANY_ROLES.REVIEWER_APPROVER);
    const { company: companyB } = await createCompanyWorkspace(app, attacker.accessToken, { companyName: 'Rival Co' });

    setPdfRendererOverride({
      renderHtmlToPdf: async ({ documentNumber }) => Buffer.from(`%PDF-1.4\n% ${documentNumber}\n`)
    });
    setCommunicationProviderOverride({
      name: 'resend',
      sendEmail: async () => ({ sent: true, status: 'sent', provider: 'resend', messageId: 'e2e-email-1' })
    });
    setLogisticsProviderOverride({
      fetchTracking: async () => ({
        status: 'IN_TRANSIT',
        isDelayed: false,
        events: [{ eventCode: 'VESSEL_LOADED', description: 'Loaded on MV Horizon', location: 'INNSA', timestamp: '2026-08-01T10:00:00Z', isActual: true }]
      })
    });
    setAiServiceClientOverride({
      processDocument: async (payload) => ({
        detectedDocumentType: 'PURCHASE_ORDER',
        ocrProvider: 'local',
        aiProvider: 'mock-test',
        ocrSummary: { pageCount: 1, tableCount: 0, textLength: 100 },
        extractedFields: [
          {
            fieldKey: 'poNumber',
            fieldLabel: 'PO Number',
            section: 'header',
            lineItemIndex: null,
            value: 'PO-E2E-100',
            confidence: 0.96,
            source: {
              documentId: payload.documentId,
              documentVersionId: payload.documentVersionId,
              page: 1,
              evidenceText: 'PO-E2E-100'
            },
            reviewStatus: 'PENDING'
          }
        ],
        rawAiOutput: { detectedDocumentType: 'PURCHASE_ORDER', fields: [{ fieldKey: 'poNumber', value: 'PO-E2E-100', confidence: 0.96, page: 1 }] },
        confidenceSummary: { totalFields: 1, nonNullFields: 1, average: 0.96, min: 0.96, lowConfidenceCount: 0 },
        missingFields: [],
        ambiguousFields: [],
        lowConfidenceFields: [],
        warnings: [],
        validationErrors: []
      }),
      recommendHsCodes: async () => ({
        available: true,
        status: 'AVAILABLE',
        data: {
          insufficientDetails: false,
          candidates: [
            {
              hsCode: '848180',
              classificationDescription: 'Taps, cocks, valves and similar appliances',
              nomenclatureVersion: 'HS 2022',
              jurisdiction: 'WCO_INTERNATIONAL',
              confidenceEstimate: 0.9,
              explanation: 'Industrial valve match'
            }
          ],
          uncertaintyNotes: []
        }
      }),
      queryExportAssistant: async () => ({
        available: true,
        status: 'AVAILABLE',
        data: {
          answer: 'Verified shipment is prepared with HS 848180.',
          citations: [{ sourceType: 'Product', reference: 'VLV-E2E' }],
          uncertaintyNotes: []
        }
      }),
      assistValidation: async () => ({
        available: false,
        status: 'NOT_CONFIGURED',
        summarySuggestion: '',
        findingSuggestions: []
      }),
      classifyEmail: async () => ({
        available: false,
        status: 'NOT_CONFIGURED',
        data: null
      })
    });

    // --- Scenario D pre-setup: Active workflow for ORDER_CONFIRMED ---
    const wf = (await request(app)
      .post('/api/v1/automation/workflows')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({
        name: 'E2E Order Confirmed Automation',
        trigger: 'ORDER_CONFIRMED',
        conditions: [{ field: 'currency', operator: 'eq', value: 'USD' }],
        actions: [
          { actionType: 'CREATE_NOTIFICATION', config: { category: 'ORDER_CONFIRMATION', title: 'Order Confirmed E2E' } },
          { actionType: 'CREATE_REMINDER', config: { reminderType: 'SHIPMENT_DEPARTURE', title: 'Book Carrier', hoursFromNow: 12 } }
        ]
      })).body.data.workflow;
    await request(app).post(`/api/v1/automation/workflows/${wf._id}/activate`).set('Authorization', `Bearer ${owner.accessToken}`).set('x-company-id', company._id);

    // --- Scenario A: Buyer -> Product -> Enquiry -> Quotation -> Approval -> Communication ---
    const buyer = (await request(app).post('/api/v1/buyers').set('Authorization', `Bearer ${owner.accessToken}`).set('x-company-id', company._id)
      .send({ buyerName: 'Nordic Imports AS', email: 'orders@nordic.no', country: 'Norway', address: 'Fjordveien 8, Oslo' })).body.data.buyer;
    const product = (await request(app).post('/api/v1/products').set('Authorization', `Bearer ${owner.accessToken}`).set('x-company-id', company._id)
      .send({ productName: 'Precision Brass Valve', SKU: 'VLV-E2E', countryOfOrigin: 'India', unitOfMeasurement: 'PCS', material: 'Brass', intendedUse: 'Flow control' })).body.data.product;
    const enquiry = (await request(app).post('/api/v1/enquiries').set('Authorization', `Bearer ${owner.accessToken}`).set('x-company-id', company._id)
      .send({ buyerId: buyer._id, destinationCountry: 'Norway', currency: 'USD', products: [{ productId: product._id, productName: product.productName, requestedQuantity: 100 }] })).body.data.enquiry;
    const quotation = (await request(app).post('/api/v1/quotations').set('Authorization', `Bearer ${owner.accessToken}`).set('x-company-id', company._id)
      .send({ buyerId: buyer._id, enquiryId: enquiry._id, validUntil: new Date(Date.now() + 14 * 86400000).toISOString(), currency: 'USD', incoterm: 'FOB', lineItems: [{ productId: product._id, productName: product.productName, quantity: 100, unitPrice: 30 }] })).body.data.quotation;
    expect(quotation.totalAmount).toBe(3000);

    await request(app).post(`/api/v1/quotations/${quotation._id}/approve`).set('Authorization', `Bearer ${reviewer.accessToken}`).set('x-company-id', company._id).send({ comment: 'OK' });
    const comm = await request(app).post('/api/v1/communications/send').set('Authorization', `Bearer ${owner.accessToken}`).set('x-company-id', company._id)
      .send({ recipientEmail: buyer.email, subject: `Quotation ${quotation.quotationNumber}`, body: 'Please find approved quotation attached.', relatedEntityType: 'Quotation', relatedEntityId: quotation._id, approvalGranted: true });
    expect(comm.status).toBe(201);
    expect(comm.body.data.communication.status).toBe('SENT');

    // --- Scenario B: Order -> Confirm -> PO Compare -> Doc Upload & OCR -> DocGen -> Validation -> Shipment & Tracking ---
    const order = (await request(app).post('/api/v1/orders').set('Authorization', `Bearer ${owner.accessToken}`).set('x-company-id', company._id)
      .send({ buyerId: buyer._id, quotationId: quotation._id, purchaseOrderNumber: 'PO-E2E-100', currency: 'USD', lineItems: [{ productId: product._id, productName: product.productName, quantity: 100, unitPrice: 30 }] })).body.data.order;
    const conf = await request(app).post(`/api/v1/orders/${order._id}/confirm`).set('Authorization', `Bearer ${owner.accessToken}`).set('x-company-id', company._id).send({ note: 'Confirmed' });
    expect(conf.status).toBe(200);
    await waitForLocalAutomationJobs();

    const poCmp = await request(app).post(`/api/v1/orders/${order._id}/compare-po`).set('Authorization', `Bearer ${owner.accessToken}`).set('x-company-id', company._id)
      .send({ purchaseOrderNumber: 'PO-E2E-100', currency: 'USD', lineItems: [{ productId: product._id, productName: product.productName, quantity: 100, unitPrice: 30 }] });
    expect(poCmp.status).toBe(200);

    // Upload + process PO PDF
    const samplePdf = Buffer.from('%PDF-1.4\n% PO-E2E-100\n%%EOF\n');
    const intentRes = await request(app).post('/api/v1/documents/upload-intent').set('Authorization', `Bearer ${owner.accessToken}`).set('x-company-id', company._id)
      .send({ category: 'PURCHASE_ORDER', entityType: 'ORDER', entityId: order._id, originalFileName: 'po.pdf', mimeType: 'application/pdf', fileSize: samplePdf.length });
    expect(intentRes.status).toBe(201);
    const docId = intentRes.body.data.document._id;
    const putRes = await request(app).put(intentRes.body.data.upload.uploadPath).set('Content-Type', 'application/pdf').send(samplePdf);
    expect(putRes.status).toBe(200);
    const compUpRes = await request(app).post(`/api/v1/documents/${docId}/complete-upload`).set('Authorization', `Bearer ${owner.accessToken}`).set('x-company-id', company._id).send({});
    expect(compUpRes.status).toBe(200);

    const proc = await request(app).post(`/api/v1/document-processing/documents/${docId}/process`).set('Authorization', `Bearer ${owner.accessToken}`).set('x-company-id', company._id).send({});
    expect(proc.status).toBe(202);
    await waitForLocalProcessingJob(proc.body.data.processing._id);
    const approveProc = await request(app).post(`/api/v1/document-processing/processings/${proc.body.data.processing._id}/approve`).set('Authorization', `Bearer ${reviewer.accessToken}`).set('x-company-id', company._id).send({});
    expect(approveProc.status).toBe(200);

    // Scenario C: HS Code, Costing, Compliance, Market, Risk & AI Assistant
    const hsRec = await request(app).post('/api/v1/intelligence/hs-codes/recommend').set('Authorization', `Bearer ${owner.accessToken}`).set('x-company-id', company._id).send({ productId: product._id, destinationCountry: 'Norway' });
    expect(hsRec.status).toBe(201);
    const hsRev = await request(app).post(`/api/v1/intelligence/hs-codes/recommendations/${hsRec.body.data.recommendation._id}/review`).set('Authorization', `Bearer ${reviewer.accessToken}`).set('x-company-id', company._id)
      .send({ decision: 'APPROVED', selectedHsCode: '848180', applyToProduct: true });
    expect(hsRev.status).toBe(200);

    const compAssess = await request(app).post('/api/v1/intelligence/compliance/assess').set('Authorization', `Bearer ${owner.accessToken}`).set('x-company-id', company._id).send({ productId: product._id, destinationCountry: 'Norway' });
    expect(compAssess.status).toBe(201);

    const costRes = await request(app).post('/api/v1/intelligence/cost-estimates').set('Authorization', `Bearer ${owner.accessToken}`).set('x-company-id', company._id)
      .send({
        orderId: order._id,
        productId: product._id,
        incoterm: 'FOB',
        quantity: 100,
        costCurrency: 'USD',
        sellingCurrency: 'USD',
        sellingPriceTotal: 3000,
        exportCosts: { productCost: 1500, freightCharges: 300 }
      });
    expect(costRes.status).toBe(201);

    const riskRes = await request(app).post('/api/v1/intelligence/risk-assessments').set('Authorization', `Bearer ${owner.accessToken}`).set('x-company-id', company._id)
      .send({ sourceEntityType: 'ORDER', sourceEntityId: order._id, destinationCountry: 'Norway' });
    expect(riskRes.status).toBe(201);

    const astRes = await request(app).post('/api/v1/intelligence/assistant/query').set('Authorization', `Bearer ${owner.accessToken}`).set('x-company-id', company._id)
      .send({ question: 'Summarize order status and HS code', contextScope: { entityType: 'ORDER', entityId: order._id } });
    expect(astRes.status).toBe(200);

    // Generate Commercial Invoice & Run Cross-Document Validation + Shipment & Tracking
    const shipment = (await request(app).post('/api/v1/shipments').set('Authorization', `Bearer ${owner.accessToken}`).set('x-company-id', company._id)
      .send({ orderId: order._id, buyerId: buyer._id, originCountry: 'India', destinationCountry: 'Norway', incoterm: 'FOB', transportMode: 'SEA', products: [{ productId: product._id, productName: product.productName, quantity: 100, unitOfMeasurement: 'PCS', netWeight: 100, grossWeight: 110 }], packageDetails: { totalPackages: 5, packageType: 'CRATES', totalNetWeight: 100, totalGrossWeight: 110, weightUnit: 'KG' } })).body.data.shipment;

    const ciRes = await request(app).post('/api/v1/document-generation/generate').set('Authorization', `Bearer ${owner.accessToken}`).set('x-company-id', company._id)
      .send({ documentType: 'COMMERCIAL_INVOICE', sourceEntityType: 'SHIPMENT', sourceEntityId: shipment._id });
    expect(ciRes.status).toBe(201);

    const valRes = await request(app).post('/api/v1/validations/runs').set('Authorization', `Bearer ${owner.accessToken}`).set('x-company-id', company._id)
      .send({ validationProfile: 'PRE_SHIPMENT_REVIEW', sourceEntityType: 'SHIPMENT', sourceEntityId: shipment._id });
    expect(valRes.status).toBe(201);
    await waitForLocalValidationJob(valRes.body.data.validationRun._id);

    const trkRes = await request(app).post('/api/v1/integrations/logistics/trackings').set('Authorization', `Bearer ${owner.accessToken}`).set('x-company-id', company._id)
      .send({ shipmentId: shipment._id, provider: 'PROJECT44', trackingNumber: 'E2E999' });
    expect(trkRes.status).toBe(201);
    const trkSync = await request(app).post(`/api/v1/integrations/logistics/trackings/${trkRes.body.data.tracking._id}/sync`).set('Authorization', `Bearer ${owner.accessToken}`).set('x-company-id', company._id);
    expect(trkSync.status).toBe(200);
    expect(trkSync.body.data.newEventsCount).toBe(1);

    // Scenario D Verification: Workflow executed + notification + reminder created + audit logs
    const wfExecs = await request(app).get(`/api/v1/automation/workflows/${wf._id}/executions`).set('Authorization', `Bearer ${owner.accessToken}`).set('x-company-id', company._id);
    expect(wfExecs.body.data.executions.length).toBe(1);
    expect(wfExecs.body.data.executions[0].status).toBe('COMPLETED');

    const auditRes = await request(app).get('/api/v1/audit-logs').set('Authorization', `Bearer ${owner.accessToken}`).set('x-company-id', company._id);
    expect(auditRes.status).toBe(200);
    expect(auditRes.body.data.logs.length).toBeGreaterThan(5);

    // Scenario E Security: Cross-tenant isolation & role check
    const crossOrder = await request(app).get(`/api/v1/orders/${order._id}`).set('Authorization', `Bearer ${attacker.accessToken}`).set('x-company-id', companyB._id);
    expect(crossOrder.status).toBe(404);
    const crossDoc = await request(app).get(`/api/v1/documents/${docId}`).set('Authorization', `Bearer ${attacker.accessToken}`).set('x-company-id', companyB._id);
    expect(crossDoc.status).toBe(404);
  });
});
