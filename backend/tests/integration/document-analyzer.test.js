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
let setAiServiceClientOverride;
let resetAiServiceClientOverride;

async function uploadDoc(token, companyId, { fileName, category, title }) {
  const pdfBytes = Buffer.from(`%PDF-1.4\n% ${title || fileName}\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n`);
  const intent = await request(app)
    .post('/api/v1/documents/upload-intent')
    .set('Authorization', `Bearer ${token}`)
    .set('x-company-id', companyId)
    .send({
      originalFileName: fileName,
      mimeType: 'application/pdf',
      fileSize: pdfBytes.length,
      category,
      documentTitle: title,
      entityType: 'COMPANY',
      entityId: companyId,
      allowDuplicate: true
    });
  expect(intent.status).toBe(201);
  const doc = intent.body.data.document;
  const putRes = await request(app)
    .put(intent.body.data.upload.uploadPath)
    .set('Content-Type', 'application/pdf')
    .send(pdfBytes);
  expect(putRes.status).toBe(200);
  const completeRes = await request(app)
    .post(`/api/v1/documents/${doc._id}/complete-upload`)
    .set('Authorization', `Bearer ${token}`)
    .set('x-company-id', companyId)
    .send({ allowDuplicate: true });
  expect(completeRes.status).toBe(200);
  return completeRes.body.data.document;
}

describe('Phase 5 – Intelligent Document Analyzer API, RBAC, Isolation & Human Review', () => {
  beforeAll(async () => {
    await connectTestDatabase();
    const { createApp } = await import('../../src/app.js');
    ({ AuditLog } = await import('../../src/models/AuditLog.js'));
    ({ DocumentProcessing } = await import('../../src/models/DocumentProcessing.js'));
    ({ setAiServiceClientOverride, resetAiServiceClientOverride } = await import(
      '../../src/integrations/ai/aiService.client.js'
    ));
    app = createApp();
  });

  beforeEach(async () => {
    resetAiServiceClientOverride();
    await clearTestDatabase();
  });

  afterEach(() => {
    resetAiServiceClientOverride();
  });

  afterAll(async () => {
    await disconnectTestDatabase();
  });

  it('runs cross-document analysis, rejects unauthorized/cross-company/unsupported docs, falls back deterministically, and requires human approval before saving corrections', async () => {
    const ownerA = await createAuthenticatedActor(app, { name: 'Anl Owner A', email: 'anla@test.com' });
    const opA = await createAuthenticatedActor(app, { name: 'Anl Op A', email: 'anlopa@test.com' });
    const revA = await createAuthenticatedActor(app, { name: 'Anl Rev A', email: 'anlreva@test.com' });
    const ownerB = await createAuthenticatedActor(app, { name: 'Anl Owner B', email: 'anlb@test.com' });

    const { company: companyA } = await createCompanyWorkspace(app, ownerA.accessToken, { companyName: 'Analyzer Co A' });
    await addMemberToCompany(app, ownerA.accessToken, companyA._id, opA.user.email, COMPANY_ROLES.EXPORTER_OPERATOR);
    await addMemberToCompany(app, ownerA.accessToken, companyA._id, revA.user.email, COMPANY_ROLES.REVIEWER_APPROVER);
    const { company: companyB } = await createCompanyWorkspace(app, ownerB.accessToken, { companyName: 'Analyzer Co B' });

    const docPO = await uploadDoc(opA.accessToken, companyA._id, {
      fileName: 'po.pdf',
      category: 'PURCHASE_ORDER',
      title: 'Buyer PO'
    });
    const docCI = await uploadDoc(opA.accessToken, companyA._id, {
      fileName: 'ci.pdf',
      category: 'COMMERCIAL_INVOICE',
      title: 'Commercial Invoice'
    });

    // Seed an unapproved DocumentProcessing record on docCI so accepting a correction updates reviewed value without touching originalValue
    const procCI = await DocumentProcessing.create({
      companyId: companyA._id,
      documentId: docCI._id,
      documentVersionId: docCI.currentVersionId || docCI._id,
      processingNumber: 'PRC-2026-99001',
      documentCategory: 'COMMERCIAL_INVOICE',
      detectedDocumentType: 'COMMERCIAL_INVOICE',
      status: 'REVIEW_REQUIRED',
      requestedBy: opA.user._id,
      extractedFields: [
        {
          fieldKey: 'quantity',
          fieldLabel: 'Quantity',
          section: 'lineItem',
          originalValue: 80,
          value: 80,
          confidence: 0.91,
          source: { documentId: docCI._id, documentVersionId: docCI.currentVersionId || docCI._id, page: 1 }
        }
      ]
    });

    // Unauthenticated blocked
    const unauth = await request(app).post('/api/v1/intelligence/documents/analyze').send({ documentIds: [docPO._id] });
    expect(unauth.status).toBe(401);

    // Reviewer cannot trigger AI analysis (lacks ai:process)
    const revTrigger = await request(app)
      .post('/api/v1/intelligence/documents/analyze')
      .set('Authorization', `Bearer ${revA.accessToken}`)
      .set('x-company-id', companyA._id)
      .send({ documentIds: [docPO._id] });
    expect(revTrigger.status).toBe(403);

    // Cross-company document rejected
    const crossAnalyze = await request(app)
      .post('/api/v1/intelligence/documents/analyze')
      .set('Authorization', `Bearer ${ownerB.accessToken}`)
      .set('x-company-id', companyB._id)
      .send({ documentIds: [docPO._id] });
    expect(crossAnalyze.status).toBe(404);

    // Invalid document MIME rejected cleanly
    const docxBytes = Buffer.from('PK\x03\x04-dummy-docx-archive-bytes');
    const docxIntent = await request(app)
      .post('/api/v1/documents/upload-intent')
      .set('Authorization', `Bearer ${opA.accessToken}`)
      .set('x-company-id', companyA._id)
      .send({
        originalFileName: 'notes.docx',
        mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        fileSize: docxBytes.length,
        category: 'OTHER',
        entityType: 'COMPANY',
        entityId: companyA._id
      });
    // DOCX is allowed in Phase 3 upload but unsupported by AI Document Analyzer
    if (docxIntent.status === 201) {
      const docxId = docxIntent.body.data.document._id;
      await request(app).put(docxIntent.body.data.upload.uploadPath).set('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document').send(docxBytes);
      const compDocx = await request(app).post(`/api/v1/documents/${docxId}/complete-upload`).set('Authorization', `Bearer ${opA.accessToken}`).set('x-company-id', companyA._id).send({});
      expect(compDocx.status).toBe(200);
      const badTypeRes = await request(app)
        .post('/api/v1/intelligence/documents/analyze')
        .set('Authorization', `Bearer ${opA.accessToken}`)
        .set('x-company-id', companyA._id)
        .send({ documentIds: [docxId] });
      expect(badTypeRes.status).toBe(422);
      expect(badTypeRes.body.error.code).toBe('UNSUPPORTED_DOCUMENT_TYPE');
    }

    // 1. Successful mocked AI cross-document analysis
    setAiServiceClientOverride({
      analyzeDocuments: async ({ documents }) => ({
        available: true,
        status: 'AVAILABLE',
        data: {
          documentIds: documents.map((d) => d.documentId),
          documentTypes: { [docPO._id]: 'PURCHASE_ORDER', [docCI._id]: 'COMMERCIAL_INVOICE' },
          extractedFields: [
            { documentId: String(docPO._id), documentLabel: 'Buyer PO', fieldKey: 'quantity', value: 100, confidence: 0.96 },
            { documentId: String(docCI._id), documentLabel: 'Commercial Invoice', fieldKey: 'quantity', value: 80, confidence: 0.68 }
          ],
          missingFields: [{ documentId: String(docCI._id), documentLabel: 'Commercial Invoice', field: 'hsCode', severity: 'HIGH', reason: 'Missing HS Code' }],
          inconsistencies: [
            {
              affectedDocumentId: String(docCI._id),
              affectedDocument: 'Commercial Invoice',
              field: 'quantity',
              observedValue: 80,
              expectedOrComparisonValue: 100,
              severity: 'CRITICAL',
              reason: 'Quantity mismatch (80 vs PO 100)',
              recommendedAction: 'Align quantity to 100',
              isLegitimateVariation: false
            }
          ],
          severity: 'CRITICAL',
          explanation: 'Detected quantity mismatch and missing HS code.',
          recommendedCorrection: [
            {
              documentId: String(docCI._id),
              affectedDocument: 'Commercial Invoice',
              fieldKey: 'quantity',
              currentValue: 80,
              suggestedValue: 100,
              reason: 'Matches Buyer PO quantity',
              requiresHumanReview: true
            }
          ],
          crossDocumentComparison: [
            {
              field: 'quantity',
              fieldLabel: 'Quantity',
              status: 'MISMATCH',
              values: [
                { documentId: String(docPO._id), documentLabel: 'Buyer PO', value: 100 },
                { documentId: String(docCI._id), documentLabel: 'Commercial Invoice', value: 80 }
              ]
            }
          ],
          confidence: 0.82,
          citations: [{ kind: 'ANALYZED_DOCUMENT', label: 'Buyer PO', id: String(docPO._id) }],
          provider: 'openai',
          model: 'gpt-4o-mini',
          usage: { provider: 'openai', model: 'gpt-4o-mini', inputTokens: 150, outputTokens: 50, totalTokens: 200 },
          fallbackUsed: false
        }
      })
    });

    const analyzeRes = await request(app)
      .post('/api/v1/intelligence/documents/analyze')
      .set('Authorization', `Bearer ${opA.accessToken}`)
      .set('x-company-id', companyA._id)
      .send({ documentIds: [docPO._id, docCI._id] });

    expect(analyzeRes.status).toBe(201);
    const report = analyzeRes.body.data;
    expect(report.analysisId).toBeTruthy();
    expect(report.severity).toBe('CRITICAL');
    expect(report.provider).toBe('openai');
    expect(report.fallbackUsed).toBe(false);
    expect(report.recommendedCorrection).toHaveLength(1);
    expect(report.recommendedCorrection[0].reviewStatus).toBe('PENDING');

    // Original DocumentProcessing value MUST still be 80 until human approves
    const untouchedProc = await DocumentProcessing.findById(procCI._id).lean();
    expect(untouchedProc.extractedFields[0].value).toBe(80);
    expect(untouchedProc.extractedFields[0].originalValue).toBe(80);

    // Operator cannot accept correction (requires ai:approve)
    const corrId = report.recommendedCorrection[0]._id;
    const opDecide = await request(app)
      .post(`/api/v1/intelligence/documents/analyses/${report.analysisId}/corrections/${corrId}/decision`)
      .set('Authorization', `Bearer ${opA.accessToken}`)
      .set('x-company-id', companyA._id)
      .send({ decision: 'ACCEPTED' });
    expect(opDecide.status).toBe(403);

    // Reviewer explicitly accepts correction -> updates editable processing value while preserving originalValue
    const revDecide = await request(app)
      .post(`/api/v1/intelligence/documents/analyses/${report.analysisId}/corrections/${corrId}/decision`)
      .set('Authorization', `Bearer ${revA.accessToken}`)
      .set('x-company-id', companyA._id)
      .send({ decision: 'ACCEPTED', note: 'Confirmed against PO' });
    expect(revDecide.status).toBe(200);
    expect(revDecide.body.data.correction.reviewStatus).toBe('ACCEPTED');
    expect(revDecide.body.data.appliedToProcessing).toBe(true);

    const updatedProc = await DocumentProcessing.findById(procCI._id).lean();
    expect(updatedProc.extractedFields[0].value).toBe(100);
    expect(updatedProc.extractedFields[0].originalValue).toBe(80);

    // Company B cannot view Company A's analysis
    const crossGet = await request(app)
      .get(`/api/v1/intelligence/documents/analyses/${report.analysisId}`)
      .set('Authorization', `Bearer ${ownerB.accessToken}`)
      .set('x-company-id', companyB._id);
    expect(crossGet.status).toBe(404);

    // 2. Fallback when AI service is unavailable
    setAiServiceClientOverride({
      analyzeDocuments: async () => ({ available: false, status: 'AI_SERVICE_UNAVAILABLE', data: null })
    });
    const fallbackRes = await request(app)
      .post('/api/v1/intelligence/documents/analyze')
      .set('Authorization', `Bearer ${opA.accessToken}`)
      .set('x-company-id', companyA._id)
      .send({ documentIds: [docPO._id, docCI._id] });
    expect(fallbackRes.status).toBe(201);
    expect(fallbackRes.body.data.fallbackUsed).toBe(true);
    expect(fallbackRes.body.data.provider).toBe('deterministic_node_fallback');

    const audit = await AuditLog.findOne({ companyId: companyA._id, action: 'DOCUMENT_ANALYSIS_CREATED' }).lean();
    expect(audit).toBeTruthy();
  });
});
