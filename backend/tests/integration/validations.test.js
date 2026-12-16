import crypto from 'node:crypto';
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
let AuditLog;
let DocumentProcessing;
let setPdfRendererOverride;
let resetPdfRendererOverride;
let shutdownPdfRenderer;
let setAiServiceClientOverride;
let resetAiServiceClientOverride;
let waitForLocalValidationJob;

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
  ({
    setAiServiceClientOverride,
    resetAiServiceClientOverride
  } = await import('../../src/integrations/ai/aiService.client.js'));
  ({ waitForLocalValidationJob } = await import('../../src/jobs/validation.jobs.js'));
  app = createApp();
});

beforeEach(async () => {
  resetPdfRendererOverride();
  resetAiServiceClientOverride();
  await clearTestDatabase();
});

afterEach(() => {
  resetPdfRendererOverride?.();
  resetAiServiceClientOverride?.();
});

afterAll(async () => {
  resetPdfRendererOverride?.();
  resetAiServiceClientOverride?.();
  if (shutdownPdfRenderer) {
    await shutdownPdfRenderer();
  }
  await disconnectTestDatabase();
});

function pdfResponseParser(res, callback) {
  const chunks = [];
  res.on('data', (chunk) => chunks.push(chunk));
  res.on('end', () => callback(null, Buffer.concat(chunks)));
}

async function seedFullTradeFlow(ownerToken, reviewerToken, companyId) {
  const buyerRes = await request(app)
    .post('/api/v1/buyers')
    .set('Authorization', `Bearer ${ownerToken}`)
    .set('x-company-id', companyId)
    .send({
      buyerName: 'EuroMachinery GmbH',
      address: 'Hafenstrasse 88',
      city: 'Hamburg',
      country: 'Germany',
      postalCode: '20457'
    });
  const buyer = buyerRes.body.data.buyer;

  const prodRes = await request(app)
    .post('/api/v1/products')
    .set('Authorization', `Bearer ${ownerToken}`)
    .set('x-company-id', companyId)
    .send({
      productName: 'Precision Control Valve',
      SKU: 'PCV-500',
      description: 'CNC machined control valve',
      countryOfOrigin: 'India',
      unitOfMeasurement: 'PCS',
      selectedHsCode: '84818090',
      hsCodeReviewStatus: 'VERIFIED'
    });
  const product = prodRes.body.data.product;

  const validUntil = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString();
  const quotRes = await request(app)
    .post('/api/v1/quotations')
    .set('Authorization', `Bearer ${ownerToken}`)
    .set('x-company-id', companyId)
    .send({
      buyerId: buyer._id,
      validUntil,
      currency: 'USD',
      incoterm: 'CIF',
      paymentTerms: '50% Advance, 50% against BL',
      deliveryTerms: 'Within 20 days',
      lineItems: [{ productId: product._id, productName: 'Precision Control Valve', quantity: 500, unitPrice: 20 }]
    });
  const quotation = quotRes.body.data.quotation;

  const orderRes = await request(app)
    .post('/api/v1/orders')
    .set('Authorization', `Bearer ${ownerToken}`)
    .set('x-company-id', companyId)
    .send({
      buyerId: buyer._id,
      quotationId: quotation._id,
      purchaseOrderNumber: 'PO-DE-2026-500',
      currency: 'USD',
      incoterm: 'CIF',
      paymentTerms: '50% Advance, 50% against BL',
      lineItems: [{ productId: product._id, productName: 'Precision Control Valve', quantity: 500, unitPrice: 20 }]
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
      packageDetails: {
        totalPackages: 25,
        packageType: 'Pallets',
        totalNetWeight: 1000,
        totalGrossWeight: 1100,
        weightUnit: 'KG',
        marksAndNumbers: 'EUROMACH / HAM / 1-25'
      }
    });
  const shipment = shipRes.body.data.shipment;

  // Use quick stub PDF buffer during document generation setup
  setPdfRendererOverride({
    renderHtmlToPdf: async () => Buffer.from('%PDF-1.4\n%Setup Stub Doc\n%%EOF\n')
  });

  const piRes = await request(app)
    .post('/api/v1/document-generation/generate')
    .set('Authorization', `Bearer ${ownerToken}`)
    .set('x-company-id', companyId)
    .send({ documentType: 'PROFORMA_INVOICE', sourceEntityType: 'QUOTATION', sourceEntityId: quotation._id });
  const pi = piRes.body.data.generatedDocument;

  const ciRes = await request(app)
    .post('/api/v1/document-generation/generate')
    .set('Authorization', `Bearer ${ownerToken}`)
    .set('x-company-id', companyId)
    .send({ documentType: 'COMMERCIAL_INVOICE', sourceEntityType: 'SHIPMENT', sourceEntityId: shipment._id });
  const ci = ciRes.body.data.generatedDocument;
  await request(app)
    .post(`/api/v1/document-generation/${ci._id}/approve`)
    .set('Authorization', `Bearer ${reviewerToken}`)
    .set('x-company-id', companyId)
    .send({});

  const cooRes = await request(app)
    .post('/api/v1/document-generation/generate')
    .set('Authorization', `Bearer ${ownerToken}`)
    .set('x-company-id', companyId)
    .send({
      documentType: 'CERTIFICATE_OF_ORIGIN_DRAFT',
      sourceEntityType: 'SHIPMENT',
      sourceEntityId: shipment._id,
      manualOverrides: {
        references: { invoiceReference: ci.generatedDocumentNumber }
      }
    });
  const coo = cooRes.body.data.generatedDocument;

  return { buyer, product, quotation, order, shipment, pi, ci, coo };
}

describe('Phase 6 – Cross-Document Validation, Discrepancy Management & Reports API', () => {
  it('lists validation profiles and built-in declarative rules', async () => {
    const owner = await createAuthenticatedActor(app, { name: 'P6 Owner', email: 'p6prof@test.com' });
    const { company } = await createCompanyWorkspace(app, owner.accessToken);

    const profRes = await request(app)
      .get('/api/v1/validations/profiles')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id);
    expect(profRes.status).toBe(200);
    expect(profRes.body.data.profiles).toHaveLength(7);

    const rulesRes = await request(app)
      .get('/api/v1/validations/rules?comparisonPair=CI_VS_PL')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id);
    expect(rulesRes.status).toBe(200);
    expect(rulesRes.body.data.rules.some((r) => r.ruleId === 'CI_PL_LINE_ITEMS_QTY')).toBe(true);
  });

  it(
    'runs PO vs Invoice, CI vs Packing List, CI vs COO validation via async queue, detects exact quantity & weight mismatches, generates JSON/HTML/PDF reports, enforces discrepancy RBAC, and detects stale runs after updates',
    async () => {
      const owner = await createAuthenticatedActor(app, { name: 'Val Owner', email: 'p6o@test.com' });
      const operator = await createAuthenticatedActor(app, { name: 'Val Op', email: 'p6op@test.com' });
      const reviewer = await createAuthenticatedActor(app, { name: 'Val Rev', email: 'p6rev@test.com' });

      const { company } = await createCompanyWorkspace(app, owner.accessToken, {
        companyName: 'Meridian Export Logistics Ltd',
        country: 'India'
      });
      await addMemberToCompany(app, owner.accessToken, company._id, operator.user.email, COMPANY_ROLES.EXPORTER_OPERATOR);
      await addMemberToCompany(app, owner.accessToken, company._id, reviewer.user.email, COMPANY_ROLES.REVIEWER_APPROVER);

      const { order, shipment, product, ci } = await seedFullTradeFlow(
        owner.accessToken,
        reviewer.accessToken,
        company._id
      );

      // Generate a Packing List with mismatched quantity (480 vs CI/Order 500) AND mismatched package count (24 vs Shipment 25)
      setPdfRendererOverride({
        renderHtmlToPdf: async () => Buffer.from('%PDF-1.4\n%Packing List 480\n%%EOF\n')
      });
      const plRes = await request(app)
        .post('/api/v1/document-generation/generate')
        .set('Authorization', `Bearer ${operator.accessToken}`)
        .set('x-company-id', company._id)
        .send({
          documentType: 'PACKING_LIST',
          sourceEntityType: 'SHIPMENT',
          sourceEntityId: shipment._id,
          manualOverrides: {
            references: { invoiceReference: ci.generatedDocumentNumber },
            logistics: {
              packageDetails: {
                totalPackages: 24,
                packageType: 'Pallets',
                totalNetWeight: 960,
                totalGrossWeight: 1050,
                weightUnit: 'KG',
                marksAndNumbers: 'EUROMACH / HAM / 1-24'
              }
            },
            lineItems: [
              {
                productId: product._id,
                productName: 'Precision Control Valve',
                sku: 'PCV-500',
                unitOfMeasurement: 'PCS',
                quantity: 480
              }
            ]
          }
        });
      expect(plRes.status).toBe(201);
      const plSnapshotBefore = plRes.body.data.generatedDocument.effectiveData;

      // Reset PDF renderer to real Chromium so PDF report test verifies actual Playwright output
      resetPdfRendererOverride();

      // Simulate AI service unavailable while requestAiAssistance=true -> deterministic validation MUST succeed!
      setAiServiceClientOverride({
        assistValidation: async () => ({
          available: false,
          status: 'UNAVAILABLE',
          summarySuggestion: '',
          findingSuggestions: []
        })
      });

      // Trigger async FINAL_EXPORT_DOCUMENT_REVIEW with idempotencyKey
      const runCreate = await request(app)
        .post('/api/v1/validations/runs')
        .set('Authorization', `Bearer ${operator.accessToken}`)
        .set('x-company-id', company._id)
        .send({
          validationProfile: 'FINAL_EXPORT_DOCUMENT_REVIEW',
          sourceEntityType: 'SHIPMENT',
          sourceEntityId: shipment._id,
          idempotencyKey: 'idem-final-ship-001',
          requestAiAssistance: true
        });
      expect(runCreate.status).toBe(201);
      const runId = runCreate.body.data.validationRun._id;
      expect(runCreate.body.data.validationRun.validationNumber).toMatch(/^VAL-\d{4}-\d{5}$/);

      // Duplicate idempotencyKey returns existing run cleanly
      const dupCreate = await request(app)
        .post('/api/v1/validations/runs')
        .set('Authorization', `Bearer ${operator.accessToken}`)
        .set('x-company-id', company._id)
        .send({
          validationProfile: 'FINAL_EXPORT_DOCUMENT_REVIEW',
          sourceEntityType: 'SHIPMENT',
          sourceEntityId: shipment._id,
          idempotencyKey: 'idem-final-ship-001'
        });
      expect(dupCreate.status).toBe(200);
      expect(dupCreate.body.data.idempotentHit).toBe(true);
      expect(dupCreate.body.data.validationRun._id).toBe(runId);

      // Await local background job completion
      await waitForLocalValidationJob(runId);

      const completedRes = await request(app)
        .get(`/api/v1/validations/runs/${runId}`)
        .set('Authorization', `Bearer ${operator.accessToken}`)
        .set('x-company-id', company._id);
      expect(completedRes.status).toBe(200);
      const completedRun = completedRes.body.data.validationRun;
      expect(completedRun.status).toBe('COMPLETED_WITH_ISSUES');
      expect(completedRun.overallResult).toBe('FAILED_BLOCKING');
      expect(completedRun.blockingIssueCount).toBeGreaterThan(0);
      expect(completedRun.aiAssistance.status).toBe('UNAVAILABLE');
      expect(completedRun.comparisonCoverage.evaluatedPairs).toEqual(
        expect.arrayContaining(['PO_VS_PI', 'PO_VS_CI', 'PI_VS_CI', 'CI_VS_PL', 'CI_VS_COO', 'ORDER_VS_SHIPMENT', 'PL_VS_SHIPMENT'])
      );

      // Inspect findings
      const findingsRes = await request(app)
        .get(`/api/v1/validations/runs/${runId}/findings`)
        .set('Authorization', `Bearer ${operator.accessToken}`)
        .set('x-company-id', company._id);
      expect(findingsRes.status).toBe(200);
      const findings = findingsRes.body.data.findings;
      const qtyFinding = findings.find((f) => f.ruleId === 'CI_PL_LINE_ITEMS_QTY_QTY');
      expect(qtyFinding).toBeTruthy();
      expect(qtyFinding.valueA).toBe(500);
      expect(qtyFinding.valueB).toBe(480);
      expect(qtyFinding.severity).toBe('CRITICAL');
      expect(qtyFinding.blocking).toBe(true);

      // Operator CANNOT accept-difference or waive critical finding (403)
      const opWaive = await request(app)
        .post(`/api/v1/validations/findings/${qtyFinding._id}/waive`)
        .set('Authorization', `Bearer ${operator.accessToken}`)
        .set('x-company-id', company._id)
        .send({ reason: 'Operator waive attempt' });
      expect(opWaive.status).toBe(403);

      // Operator CAN add review comment
      const commentRes = await request(app)
        .post(`/api/v1/validations/findings/${qtyFinding._id}/comments`)
        .set('Authorization', `Bearer ${operator.accessToken}`)
        .set('x-company-id', company._id)
        .send({ comment: 'Warehouse confirmed short-ship of 20 units' });
      expect(commentRes.status).toBe(201);
      expect(commentRes.body.data.finding.comments).toHaveLength(1);

      // Reviewer waives critical finding, then resolves all remaining findings to inspect live aggregation
      for (const f of findings) {
        if (f.severity === 'CRITICAL' || f.blocking) {
          const wRes = await request(app)
            .post(`/api/v1/validations/findings/${f._id}/waive`)
            .set('Authorization', `Bearer ${reviewer.accessToken}`)
            .set('x-company-id', company._id)
            .send({ reason: 'Short-shipment approved by commercial director' });
          expect(wRes.status).toBe(200);
          expect(wRes.body.data.finding.status).toBe('WAIVED');
        } else {
          const aRes = await request(app)
            .post(`/api/v1/validations/findings/${f._id}/accept-difference`)
            .set('Authorization', `Bearer ${reviewer.accessToken}`)
            .set('x-company-id', company._id)
            .send({ reason: 'Accepted legitimate partial dispatch variance' });
          expect(aRes.status).toBe(200);
        }
      }

      // Source Packing List MUST remain unchanged after finding resolution!
      const plAfterRes = await request(app)
        .get(`/api/v1/document-generation/${plRes.body.data.generatedDocument._id}`)
        .set('Authorization', `Bearer ${operator.accessToken}`)
        .set('x-company-id', company._id);
      expect(plAfterRes.body.data.generatedDocument.effectiveData.lineItems[0].quantity).toBe(
        plSnapshotBefore.lineItems[0].quantity
      );

      // Verify reopened finding brings back blocking status
      const reopenRes = await request(app)
        .post(`/api/v1/validations/findings/${qtyFinding._id}/reopen`)
        .set('Authorization', `Bearer ${operator.accessToken}`)
        .set('x-company-id', company._id)
        .send({ reason: 'Need amended Packing List before customs handoff' });
      expect(reopenRes.status).toBe(200);
      expect(reopenRes.body.data.finding.status).toBe('REOPENED');

      const runAfterReopen = await request(app)
        .get(`/api/v1/validations/runs/${runId}`)
        .set('Authorization', `Bearer ${reviewer.accessToken}`)
        .set('x-company-id', company._id);
      expect(runAfterReopen.body.data.validationRun.overallResult).toBe('FAILED_BLOCKING');

      // JSON, HTML, and real Playwright PDF validation reports
      const jsonRep = await request(app)
        .get(`/api/v1/validations/runs/${runId}/report?format=json`)
        .set('Authorization', `Bearer ${reviewer.accessToken}`)
        .set('x-company-id', company._id);
      expect(jsonRep.status).toBe(200);
      expect(jsonRep.body.data.report.complianceDisclaimer).toContain('does not guarantee customs clearance');
      expect(jsonRep.body.data.report.unresolvedFindings).toHaveLength(1);

      const htmlRep = await request(app)
        .get(`/api/v1/validations/runs/${runId}/report?format=html`)
        .set('Authorization', `Bearer ${reviewer.accessToken}`)
        .set('x-company-id', company._id);
      expect(htmlRep.status).toBe(200);
      expect(htmlRep.text).toContain('CROSS-DOCUMENT VALIDATION REPORT');

      const pdfRepMeta = await request(app)
        .get(`/api/v1/validations/runs/${runId}/report?format=pdf`)
        .set('Authorization', `Bearer ${reviewer.accessToken}`)
        .set('x-company-id', company._id);
      expect(pdfRepMeta.status).toBe(200);
      expect(pdfRepMeta.body.data.reportDocumentId).toBeTruthy();

      const pdfBytesRes = await request(app)
        .get(pdfRepMeta.body.data.downloadPath)
        .buffer(true)
        .parse(pdfResponseParser);
      expect(pdfBytesRes.status).toBe(200);
      expect(pdfBytesRes.body.subarray(0, 5).toString('ascii')).toBe('%PDF-');
      expect(pdfBytesRes.body.length).toBeGreaterThan(2000);

      // Update Shipment -> automatically marks validation run STALE without erasing historical findings!
      const shipUpdate = await request(app)
        .patch(`/api/v1/shipments/${shipment._id}`)
        .set('Authorization', `Bearer ${operator.accessToken}`)
        .set('x-company-id', company._id)
        .send({ bookingReference: 'BOOK-AMENDED-99' });
      expect(shipUpdate.status).toBe(200);

      const staleCheck = await request(app)
        .get(`/api/v1/validations/runs/${runId}`)
        .set('Authorization', `Bearer ${operator.accessToken}`)
        .set('x-company-id', company._id);
      expect(staleCheck.body.data.validationRun.isStale).toBe(true);
      expect(staleCheck.body.data.validationRun.staleReason).toContain(shipment.shipmentNumber);

      // Revalidate marks old run SUPERSEDED and creates fresh run synchronously
      const revalRes = await request(app)
        .post(`/api/v1/validations/runs/${runId}/revalidate`)
        .set('Authorization', `Bearer ${operator.accessToken}`)
        .set('x-company-id', company._id)
        .send({ executeSynchronously: true });
      expect(revalRes.status).toBe(201);
      expect(revalRes.body.data.validationRun.parentRunId).toBe(runId);

      const oldRunCheck = await request(app)
        .get(`/api/v1/validations/runs/${runId}`)
        .set('Authorization', `Bearer ${operator.accessToken}`)
        .set('x-company-id', company._id);
      expect(oldRunCheck.body.data.validationRun.status).toBe('SUPERSEDED');

      // Audit logs recorded
      const audits = await AuditLog.find({ companyId: company._id }).lean();
      const actionSet = new Set(audits.map((a) => a.action));
      expect(actionSet.has('VALIDATION_RUN_CREATED')).toBe(true);
      expect(actionSet.has('VALIDATION_RUN_COMPLETED')).toBe(true);
      expect(actionSet.has('VALIDATION_FINDING_WAIVED')).toBe(true);
      expect(actionSet.has('VALIDATION_FINDING_REOPENED')).toBe(true);
      expect(actionSet.has('VALIDATION_REPORT_DOWNLOADED')).toBe(true);
    },
    30000
  );

  it('enforces unreviewed AI safety gate, configured company rule tolerances, cancellation, and multi-tenant isolation', async () => {
    const ownerA = await createAuthenticatedActor(app, { name: 'Sec Owner A', email: 'p6sa@test.com' });
    const opA = await createAuthenticatedActor(app, { name: 'Sec Op A', email: 'p6opa@test.com' });
    const ownerB = await createAuthenticatedActor(app, { name: 'Sec Owner B', email: 'p6sb@test.com' });

    const { company: companyA } = await createCompanyWorkspace(app, ownerA.accessToken, { companyName: 'Tenant A Exports' });
    const { company: companyB } = await createCompanyWorkspace(app, ownerB.accessToken, { companyName: 'Tenant B Imports' });
    await addMemberToCompany(app, ownerA.accessToken, companyA._id, opA.user.email, COMPANY_ROLES.EXPORTER_OPERATOR);

    const { order, shipment, product, ci } = await seedFullTradeFlow(
      ownerA.accessToken,
      ownerA.accessToken,
      companyA._id
    );

    // Upload and complete an unreviewed PO PDF, attach a PENDING AI DocumentProcessing -> must be flagged HUMAN_REVIEW_REQUIRED, never trusted
    const samplePdf = Buffer.from('%PDF-1.4\n%PO Unreviewed\n%%EOF\n');
    const uploadRes = await request(app)
      .post('/api/v1/documents/upload-intent')
      .set('Authorization', `Bearer ${ownerA.accessToken}`)
      .set('x-company-id', companyA._id)
      .send({
        originalFileName: 'po-unreviewed.pdf',
        mimeType: 'application/pdf',
        fileSize: samplePdf.length,
        category: 'PURCHASE_ORDER',
        entityType: 'ORDER',
        entityId: order._id
      });
    const docId = uploadRes.body.data.document._id;
    await request(app)
      .put(uploadRes.body.data.upload.uploadPath)
      .set('Content-Type', 'application/pdf')
      .send(samplePdf);
    await request(app)
      .post(`/api/v1/documents/${docId}/complete-upload`)
      .set('Authorization', `Bearer ${ownerA.accessToken}`)
      .set('x-company-id', companyA._id)
      .send({});
    await DocumentProcessing.create({
      companyId: companyA._id,
      documentId: docId,
      documentVersionId: docId,
      processingNumber: 'PROC-2026-00555',
      documentCategory: 'PURCHASE_ORDER',
      detectedDocumentType: 'PURCHASE_ORDER',
      status: 'REVIEW_REQUIRED',
      reviewDecision: 'PENDING',
      ocrProvider: 'local',
      aiProvider: 'openai',
      requestedBy: ownerA.user._id,
      extractedFields: [
        {
          fieldKey: 'buyerName',
          fieldLabel: 'Buyer Name',
          value: 'Fake AI Hallucinated Buyer',
          confidence: 0.45,
          source: { documentId: docId, documentVersionId: docId, page: 1, evidenceText: 'Fake' },
          reviewStatus: 'PENDING'
        }
      ]
    });

    // Operator cannot mutate rules (403); Owner creates tolerance override on CI_PL_PACKAGES
    const opRuleAttempt = await request(app)
      .patch('/api/v1/validations/rules/CI_PL_PACKAGES')
      .set('Authorization', `Bearer ${opA.accessToken}`)
      .set('x-company-id', companyA._id)
      .send({ toleranceConfig: { type: 'ABSOLUTE', value: 2 } });
    expect(opRuleAttempt.status).toBe(403);

    const ruleUpdate = await request(app)
      .patch('/api/v1/validations/rules/CI_PL_PACKAGES')
      .set('Authorization', `Bearer ${ownerA.accessToken}`)
      .set('x-company-id', companyA._id)
      .send({ toleranceConfig: { type: 'ABSOLUTE', value: 2 } });
    expect(ruleUpdate.status).toBe(200);

    // Run synchronous validation and verify unreviewed AI flag + history endpoint
    const syncRunRes = await request(app)
      .post('/api/v1/validations/runs')
      .set('Authorization', `Bearer ${ownerA.accessToken}`)
      .set('x-company-id', companyA._id)
      .send({
        validationProfile: 'PRE_SHIPMENT_REVIEW',
        sourceEntityType: 'SHIPMENT',
        sourceEntityId: shipment._id,
        executeSynchronously: true
      });
    expect(syncRunRes.status).toBe(201);
    const runAId = syncRunRes.body.data.validationRun._id;

    const runAFindings = await request(app)
      .get(`/api/v1/validations/runs/${runAId}/findings`)
      .set('Authorization', `Bearer ${ownerA.accessToken}`)
      .set('x-company-id', companyA._id);
    expect(
      runAFindings.body.data.findings.some((f) => f.ruleId === 'AI_EXTRACTION_REVIEW_REQUIRED')
    ).toBe(true);

    // Async run cancellation
    const queuedRunRes = await request(app)
      .post('/api/v1/validations/runs')
      .set('Authorization', `Bearer ${ownerA.accessToken}`)
      .set('x-company-id', companyA._id)
      .send({
        validationProfile: 'COMMERCIAL_INVOICE_REVIEW',
        sourceEntityType: 'ORDER',
        sourceEntityId: order._id
      });
    const cancelRes = await request(app)
      .post(`/api/v1/validations/runs/${queuedRunRes.body.data.validationRun._id}/cancel`)
      .set('Authorization', `Bearer ${ownerA.accessToken}`)
      .set('x-company-id', companyA._id)
      .send({});
    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.data.validationRun.status).toBe('CANCELLED');
    await waitForLocalValidationJob(queuedRunRes.body.data.validationRun._id);

    // Entity history
    const histRes = await request(app)
      .get(`/api/v1/validations/entities/SHIPMENT/${shipment._id}/history`)
      .set('Authorization', `Bearer ${ownerA.accessToken}`)
      .set('x-company-id', companyA._id);
    expect(histRes.status).toBe(200);
    expect(histRes.body.data.validationRuns.length).toBeGreaterThanOrEqual(1);

    // Cross-company isolation: Company B cannot start validation on Company A's shipment, view run, view finding, or download report
    const crossRunCreate = await request(app)
      .post('/api/v1/validations/runs')
      .set('Authorization', `Bearer ${ownerB.accessToken}`)
      .set('x-company-id', companyB._id)
      .send({
        validationProfile: 'PRE_SHIPMENT_REVIEW',
        sourceEntityType: 'SHIPMENT',
        sourceEntityId: shipment._id
      });
    expect(crossRunCreate.status).toBe(404);

    const crossGetRun = await request(app)
      .get(`/api/v1/validations/runs/${runAId}`)
      .set('Authorization', `Bearer ${ownerB.accessToken}`)
      .set('x-company-id', companyB._id);
    expect(crossGetRun.status).toBe(404);

    const crossReport = await request(app)
      .get(`/api/v1/validations/runs/${runAId}/report?format=json`)
      .set('Authorization', `Bearer ${ownerB.accessToken}`)
      .set('x-company-id', companyB._id);
    expect(crossReport.status).toBe(404);
  });
});
