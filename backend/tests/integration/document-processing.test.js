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
let setAiServiceClientOverride;
let resetAiServiceClientOverride;
let waitForLocalProcessingJob;

const SAMPLE_PDF = Buffer.from('%PDF-1.4\n% Sample Purchase Order\n%%EOF\n');

async function uploadSamplePoDocument(ownerToken, companyId, buyerId) {
  const intentRes = await request(app)
    .post('/api/v1/documents/upload-intent')
    .set('Authorization', `Bearer ${ownerToken}`)
    .set('x-company-id', companyId)
    .send({
      originalFileName: 'buyer-po.pdf',
      mimeType: 'application/pdf',
      fileSize: SAMPLE_PDF.length,
      category: 'PURCHASE_ORDER',
      entityType: 'BUYER',
      entityId: buyerId
    });
  const doc = intentRes.body.data.document;

  await request(app)
    .put(intentRes.body.data.upload.uploadPath)
    .set('Content-Type', 'application/pdf')
    .send(SAMPLE_PDF);

  await request(app)
    .post(`/api/v1/documents/${doc._id}/complete-upload`)
    .set('Authorization', `Bearer ${ownerToken}`)
    .set('x-company-id', companyId)
    .send({});

  return doc;
}

function buildMockAiResponse(payload) {
  return {
    processingId: payload.processingId,
    documentId: payload.documentId,
    documentVersionId: payload.documentVersionId,
    detectedDocumentType: 'PURCHASE_ORDER',
    ocrProvider: 'local',
    aiProvider: 'openai',
    ocrSummary: {
      pageCount: 1,
      tableCount: 0,
      textLength: 140,
      textSha256: 'abc123',
      providerMetadata: { mode: 'digital_pdf_text' }
    },
    extractedFields: [
      {
        fieldKey: 'poNumber',
        fieldLabel: 'Purchase Order Number',
        section: 'header',
        lineItemIndex: null,
        value: 'PO-2026-4401',
        confidence: 0.96,
        source: {
          documentId: payload.documentId,
          documentVersionId: payload.documentVersionId,
          page: 1,
          evidenceText: 'PO Number: PO-2026-4401'
        },
        reviewStatus: 'PENDING'
      },
      {
        fieldKey: 'buyerName',
        fieldLabel: 'Buyer Name',
        section: 'parties',
        lineItemIndex: null,
        value: 'AI Extracted Buyer Name',
        confidence: 0.72,
        source: {
          documentId: payload.documentId,
          documentVersionId: payload.documentVersionId,
          page: 1,
          evidenceText: 'Buyer: AI Extracted Buyer Name'
        },
        reviewStatus: 'PENDING'
      }
    ],
    rawAiOutput: {
      detectedDocumentType: 'PURCHASE_ORDER',
      fields: [
        { fieldKey: 'poNumber', value: 'PO-2026-4401', confidence: 0.96, page: 1 },
        { fieldKey: 'buyerName', value: 'AI Extracted Buyer Name', confidence: 0.72, page: 1 }
      ]
    },
    confidenceSummary: {
      totalFields: 2,
      nonNullFields: 2,
      average: 0.84,
      min: 0.72,
      lowConfidenceCount: 1
    },
    missingFields: [
      { fieldKey: 'currency', fieldLabel: 'Currency', severity: 'WARNING', reason: 'Missing currency' }
    ],
    ambiguousFields: [],
    lowConfidenceFields: [{ fieldKey: 'buyerName', confidence: 0.72, page: 1 }],
    warnings: ['Low confidence on buyerName'],
    validationErrors: [],
    usage: {
      provider: 'openai',
      model: 'gpt-4o-mini',
      ocrProvider: 'local',
      inputTokens: 450,
      outputTokens: 130,
      pagesProcessed: 1,
      processingDurationMs: 210,
      estimatedCost: null,
      currency: null,
      costKnown: false
    }
  };
}

beforeAll(async () => {
  await connectTestDatabase();
  const { createApp } = await import('../../src/app.js');
  ({ setAiServiceClientOverride, resetAiServiceClientOverride } = await import(
    '../../src/integrations/ai/aiService.client.js'
  ));
  ({ waitForLocalProcessingJob } = await import(
    '../../src/jobs/documentProcessing.jobs.js'
  ));
  app = createApp();
});

beforeEach(async () => {
  await clearTestDatabase();
});

afterEach(() => {
  resetAiServiceClientOverride();
});

afterAll(async () => {
  await disconnectTestDatabase();
});

describe('Phase 4 – AI Document Processing, Review, Retries & Isolation API', () => {
  it('runs async processing, records usage & audit logs, supports human review while preserving raw AI output and business records', async () => {
    const owner = await createAuthenticatedActor(app, { name: 'AI Owner', email: 'aiowner@test.com' });
    const operator = await createAuthenticatedActor(app, { name: 'AI Op', email: 'aiop@test.com' });
    const reviewer = await createAuthenticatedActor(app, { name: 'AI Rev', email: 'airev@test.com' });
    const { company } = await createCompanyWorkspace(app, owner.accessToken);

    await addMemberToCompany(app, owner.accessToken, company._id, operator.user.email, COMPANY_ROLES.EXPORTER_OPERATOR);
    await addMemberToCompany(app, owner.accessToken, company._id, reviewer.user.email, COMPANY_ROLES.REVIEWER_APPROVER);

    const buyerRes = await request(app)
      .post('/api/v1/buyers')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({ buyerName: 'Original Verified Buyer', country: 'Germany' });
    const buyerId = buyerRes.body.data.buyer._id;

    const doc = await uploadSamplePoDocument(owner.accessToken, company._id, buyerId);

    setAiServiceClientOverride({
      async processDocument(payload) {
        return buildMockAiResponse(payload);
      }
    });

    // Reviewer cannot trigger processing (lacks ai:process)
    const revTrigger = await request(app)
      .post(`/api/v1/document-processing/documents/${doc._id}/process`)
      .set('Authorization', `Bearer ${reviewer.accessToken}`)
      .set('x-company-id', company._id)
      .send({});
    expect(revTrigger.status).toBe(403);

    // Operator triggers async processing with idempotencyKey -> returns 202
    const procRes = await request(app)
      .post(`/api/v1/document-processing/documents/${doc._id}/process`)
      .set('Authorization', `Bearer ${operator.accessToken}`)
      .set('x-company-id', company._id)
      .send({ idempotencyKey: 'idem-po-1' });
    expect(procRes.status).toBe(202);
    const processingId = procRes.body.data.processing._id;
    expect(procRes.body.data.processing.processingNumber).toMatch(/^PRC-\d{4}-\d{5}$/);

    // Duplicate idempotencyKey returns existing processing job without creating a duplicate
    const dupProcRes = await request(app)
      .post(`/api/v1/document-processing/documents/${doc._id}/process`)
      .set('Authorization', `Bearer ${operator.accessToken}`)
      .set('x-company-id', company._id)
      .send({ idempotencyKey: 'idem-po-1' });
    expect(dupProcRes.status).toBe(202);
    expect(dupProcRes.body.data.deduplicated).toBe(true);
    expect(dupProcRes.body.data.processing._id).toBe(processingId);

    // Wait for async job completion
    await waitForLocalProcessingJob(processingId);

    const resultRes = await request(app)
      .get(`/api/v1/document-processing/processings/${processingId}/result`)
      .set('Authorization', `Bearer ${reviewer.accessToken}`)
      .set('x-company-id', company._id);
    expect(resultRes.status).toBe(200);
    const { processing, usage } = resultRes.body.data;
    expect(processing.status).toBe('REVIEW_REQUIRED');
    expect(processing.detectedDocumentType).toBe('PURCHASE_ORDER');
    expect(processing.extractedFields).toHaveLength(2);
    expect(usage.inputTokens).toBe(450);
    expect(usage.outputTokens).toBe(130);
    expect(usage.costKnown).toBe(false);

    const poField = processing.extractedFields.find((f) => f.fieldKey === 'poNumber');
    const buyerField = processing.extractedFields.find((f) => f.fieldKey === 'buyerName');

    // Review payload
    const reviewView = await request(app)
      .get(`/api/v1/document-processing/processings/${processingId}/review`)
      .set('Authorization', `Bearer ${reviewer.accessToken}`)
      .set('x-company-id', company._id);
    expect(reviewView.status).toBe(200);

    // Edit buyerName field; originalValue and rawAiOutput must remain unchanged
    const editRes = await request(app)
      .patch(`/api/v1/document-processing/processings/${processingId}/fields/${buyerField._id}`)
      .set('Authorization', `Bearer ${reviewer.accessToken}`)
      .set('x-company-id', company._id)
      .send({ value: 'Corrected Rhine Buyer GmbH', reviewComment: 'Verified against header' });
    expect(editRes.status).toBe(200);
    expect(editRes.body.data.field.value).toBe('Corrected Rhine Buyer GmbH');
    expect(editRes.body.data.field.originalValue).toBe('AI Extracted Buyer Name');
    expect(editRes.body.data.field.reviewStatus).toBe('EDITED');

    // Approve & reject field endpoints
    const approveFieldRes = await request(app)
      .post(`/api/v1/document-processing/processings/${processingId}/fields/${poField._id}/approve`)
      .set('Authorization', `Bearer ${reviewer.accessToken}`)
      .set('x-company-id', company._id)
      .send({});
    expect(approveFieldRes.status).toBe(200);
    expect(approveFieldRes.body.data.field.reviewStatus).toBe('ACCEPTED');

    // Operator CANNOT approve overall extraction (lacks ai:approve)
    const opApproveAll = await request(app)
      .post(`/api/v1/document-processing/processings/${processingId}/approve`)
      .set('Authorization', `Bearer ${operator.accessToken}`)
      .set('x-company-id', company._id)
      .send({});
    expect(opApproveAll.status).toBe(403);

    // Reviewer approves complete extraction
    const revApproveAll = await request(app)
      .post(`/api/v1/document-processing/processings/${processingId}/approve`)
      .set('Authorization', `Bearer ${reviewer.accessToken}`)
      .set('x-company-id', company._id)
      .send({ comment: 'All fields verified' });
    expect(revApproveAll.status).toBe(200);
    expect(revApproveAll.body.data.processing.status).toBe('COMPLETED');
    expect(revApproveAll.body.data.processing.reviewDecision).toBe('APPROVED');
    expect(revApproveAll.body.data.processing.rawAiOutput.fields[1].value).toBe('AI Extracted Buyer Name');

    // Buyer business record MUST NOT have been overwritten by AI extraction
    const buyerCheck = await request(app)
      .get(`/api/v1/buyers/${buyerId}`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id);
    expect(buyerCheck.body.data.buyer.buyerName).toBe('Original Verified Buyer');

    // Audit logs recorded
    const auditRes = await request(app)
      .get('/api/v1/audit-logs')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id);
    const actions = auditRes.body.data.logs.map((l) => l.action);
    expect(actions).toContain('DOCUMENT_PROCESSING_QUEUED');
    expect(actions).toContain('DOCUMENT_PROCESSING_COMPLETED');
    expect(actions).toContain('EXTRACTION_APPROVED');
  });

  it('handles AI service unavailability gracefully, supports non-destructive retries, and blocks cross-company access', async () => {
    const ownerA = await createAuthenticatedActor(app, { name: 'Owner A4', email: 'a4@test.com' });
    const ownerB = await createAuthenticatedActor(app, { name: 'Owner B4', email: 'b4@test.com' });
    const { company: compA } = await createCompanyWorkspace(app, ownerA.accessToken);
    const { company: compB } = await createCompanyWorkspace(app, ownerB.accessToken);

    const buyerRes = await request(app)
      .post('/api/v1/buyers')
      .set('Authorization', `Bearer ${ownerA.accessToken}`)
      .set('x-company-id', compA._id)
      .send({ buyerName: 'Test Buyer A', country: 'USA' });
    const doc = await uploadSamplePoDocument(ownerA.accessToken, compA._id, buyerRes.body.data.buyer._id);

    // Point real HTTP AI client to an unreachable port (or leave AI_SERVICE_URL unconfigured)
    const { ApiError } = await import('../../src/utils/ApiError.js');
    setAiServiceClientOverride({
      async processDocument() {
        throw new ApiError(503, 'AI microservice is unavailable', 'AI_SERVICE_UNAVAILABLE');
      }
    });

    const failTrigger = await request(app)
      .post(`/api/v1/document-processing/documents/${doc._id}/process`)
      .set('Authorization', `Bearer ${ownerA.accessToken}`)
      .set('x-company-id', compA._id)
      .send({});
    expect(failTrigger.status).toBe(202);
    const failedProcId = failTrigger.body.data.processing._id;
    await waitForLocalProcessingJob(failedProcId);

    const failedState = await request(app)
      .get(`/api/v1/document-processing/processings/${failedProcId}`)
      .set('Authorization', `Bearer ${ownerA.accessToken}`)
      .set('x-company-id', compA._id);
    expect(failedState.status).toBe(200);
    expect(failedState.body.data.processing.status).toBe('FAILED');
    expect(failedState.body.data.processing.errorCode).toBe('AI_SERVICE_UNAVAILABLE');

    // Node.js backend remains fully operational
    const healthRes = await request(app).get('/api/v1/health');
    expect(healthRes.status).toBe(200);

    // Cross-company access to processing record blocked
    const crossProc = await request(app)
      .get(`/api/v1/document-processing/processings/${failedProcId}`)
      .set('Authorization', `Bearer ${ownerB.accessToken}`)
      .set('x-company-id', compB._id);
    expect(crossProc.status).toBe(404);

    // Restore working AI client and retry -> creates new linked record without overwriting failed record
    setAiServiceClientOverride({
      async processDocument(payload) {
        return buildMockAiResponse(payload);
      }
    });

    const retryRes = await request(app)
      .post(`/api/v1/document-processing/processings/${failedProcId}/retry`)
      .set('Authorization', `Bearer ${ownerA.accessToken}`)
      .set('x-company-id', compA._id);
    expect(retryRes.status).toBe(202);
    const retryProcId = retryRes.body.data.processing._id;
    expect(retryProcId).not.toBe(failedProcId);
    expect(retryRes.body.data.processing.parentProcessingId).toBe(failedProcId);
    expect(retryRes.body.data.processing.retryCount).toBe(1);

    await waitForLocalProcessingJob(retryProcId);

    // List processings shows both failed original and succeeded retry
    const listRes = await request(app)
      .get(`/api/v1/document-processing/documents/${doc._id}/processings`)
      .set('Authorization', `Bearer ${ownerA.accessToken}`)
      .set('x-company-id', compA._id);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data.processings).toHaveLength(2);
  });
});
