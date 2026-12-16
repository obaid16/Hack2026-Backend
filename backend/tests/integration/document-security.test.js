import mongoose from 'mongoose';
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
let malwareScannerService;

const SAMPLE_PDF_BYTES = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n');
const FAKE_PDF_EXE_BYTES = Buffer.from('MZ\x90\x00\x03\x00\x00\x00fake-executable-payload');

beforeAll(async () => {
  await connectTestDatabase();
  const { createApp } = await import('../../src/app.js');
  ({ malwareScannerService } = await import(
    '../../src/services/security/malwareScanner.service.js'
  ));
  app = createApp();
});

beforeEach(async () => {
  await clearTestDatabase();
});

afterEach(() => {
  malwareScannerService.resetProvider();
});

afterAll(async () => {
  await disconnectTestDatabase();
});

describe('Module – Document Security, RBAC & Tenant Isolation API', () => {
  it('blocks unauthenticated requests, disallowed extensions/MIME/sizes, path traversal, and storageKey injection', async () => {
    const owner = await createAuthenticatedActor(app, { name: 'Sec Owner', email: 'sec@test.com' });
    const { company } = await createCompanyWorkspace(app, owner.accessToken);

    const buyerRes = await request(app)
      .post('/api/v1/buyers')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({ buyerName: 'Sec Buyer', country: 'France' });
    const buyerId = buyerRes.body.data.buyer._id;

    // Unauthenticated access
    const unauthRes = await request(app).get('/api/v1/documents').set('x-company-id', company._id);
    expect(unauthRes.status).toBe(401);

    // Disallowed executable extension
    const exeRes = await request(app)
      .post('/api/v1/documents/upload-intent')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({
        originalFileName: 'payload.exe',
        mimeType: 'application/x-msdownload',
        fileSize: 1024,
        category: 'OTHER',
        entityType: 'BUYER',
        entityId: buyerId
      });
    expect(exeRes.status).toBe(422);
    expect(exeRes.body.error.code).toBe('UNSUPPORTED_FILE_EXTENSION');

    // Invalid MIME type for .pdf
    const badMimeRes = await request(app)
      .post('/api/v1/documents/upload-intent')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({
        originalFileName: 'invoice.pdf',
        mimeType: 'text/html',
        fileSize: 1024,
        category: 'COMMERCIAL_INVOICE',
        entityType: 'BUYER',
        entityId: buyerId
      });
    expect(badMimeRes.status).toBe(422);
    expect(badMimeRes.body.error.code).toBe('UNSUPPORTED_MIME_TYPE');

    // Path traversal attempt in filename
    const traversalRes = await request(app)
      .post('/api/v1/documents/upload-intent')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({
        originalFileName: '../../etc/passwd.pdf',
        mimeType: 'application/pdf',
        fileSize: 1024,
        category: 'OTHER',
        entityType: 'BUYER',
        entityId: buyerId
      });
    expect(traversalRes.status).toBe(422);
    expect(traversalRes.body.error.code).toBe('INVALID_FILENAME_PATH_TRAVERSAL');

    // Oversized file (> MAX_DOCUMENT_SIZE_MB = 5 MB in test env)
    const oversizedRes = await request(app)
      .post('/api/v1/documents/upload-intent')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({
        originalFileName: 'huge.pdf',
        mimeType: 'application/pdf',
        fileSize: 10 * 1024 * 1024,
        category: 'OTHER',
        entityType: 'BUYER',
        entityId: buyerId
      });
    expect(oversizedRes.status).toBe(422);
    expect(oversizedRes.body.error.code).toBe('FILE_TOO_LARGE');

    // Client-supplied storageKey rejected by strict Zod schema
    const keyInjectRes = await request(app)
      .post('/api/v1/documents/upload-intent')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({
        originalFileName: 'valid.pdf',
        mimeType: 'application/pdf',
        fileSize: 1024,
        category: 'OTHER',
        entityType: 'BUYER',
        entityId: buyerId,
        storageKey: 'companies/hacked/key.pdf'
      });
    expect(keyInjectRes.status).toBe(422);

    // Missing entity reference
    const missingEntityRes = await request(app)
      .post('/api/v1/documents/upload-intent')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({
        originalFileName: 'valid.pdf',
        mimeType: 'application/pdf',
        fileSize: 1024,
        category: 'OTHER',
        entityType: 'BUYER',
        entityId: new mongoose.Types.ObjectId().toString()
      });
    expect(missingEntityRes.status).toBe(422);
    expect(missingEntityRes.body.error.code).toBe('INVALID_ENTITY_REFERENCE');

    // Disguised executable uploaded with .pdf extension is blocked on completion
    const disguisedIntent = await request(app)
      .post('/api/v1/documents/upload-intent')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({
        originalFileName: 'disguised.pdf',
        mimeType: 'application/pdf',
        fileSize: FAKE_PDF_EXE_BYTES.length,
        category: 'OTHER',
        entityType: 'BUYER',
        entityId: buyerId
      });
    expect(disguisedIntent.status).toBe(201);

    await request(app)
      .put(disguisedIntent.body.data.upload.uploadPath)
      .set('Content-Type', 'application/pdf')
      .send(FAKE_PDF_EXE_BYTES);

    const completeBadSig = await request(app)
      .post(`/api/v1/documents/${disguisedIntent.body.data.document._id}/complete-upload`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({});
    expect(completeBadSig.status).toBe(422);
    expect(completeBadSig.body.error.code).toBe('DANGEROUS_FILE_SIGNATURE');

    // Quarantines document when configured malware scanner detects infection
    malwareScannerService.setProvider({
      name: 'test-av',
      isConfigured: () => true,
      async scanBuffer() {
        return {
          status: 'INFECTED',
          provider: 'test-av',
          scannedAt: new Date(),
          details: 'Test signature detected'
        };
      }
    });

    const infectedIntent = await request(app)
      .post('/api/v1/documents/upload-intent')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({
        originalFileName: 'infected.pdf',
        mimeType: 'application/pdf',
        fileSize: SAMPLE_PDF_BYTES.length,
        category: 'OTHER',
        entityType: 'BUYER',
        entityId: buyerId
      });

    await request(app)
      .put(infectedIntent.body.data.upload.uploadPath)
      .set('Content-Type', 'application/pdf')
      .send(SAMPLE_PDF_BYTES);

    const completeInfected = await request(app)
      .post(`/api/v1/documents/${infectedIntent.body.data.document._id}/complete-upload`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({});
    expect(completeInfected.status).toBe(422);
    expect(completeInfected.body.error.code).toBe('DOCUMENT_QUARANTINED');

    // Quarantined document cannot generate a download URL
    const dlQuarantined = await request(app)
      .get(`/api/v1/documents/${infectedIntent.body.data.document._id}/download-url`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id);
    expect(dlQuarantined.status).toBe(422);
  });

  it('prevents cross-company document access, cross-company entity links, and enforces role RBAC', async () => {
    const ownerA = await createAuthenticatedActor(app, { name: 'Owner A', email: 'doca@test.com' });
    const ownerB = await createAuthenticatedActor(app, { name: 'Owner B', email: 'docb@test.com' });
    const reviewerA = await createAuthenticatedActor(app, { name: 'Reviewer A', email: 'revdoc@test.com' });
    const operatorA = await createAuthenticatedActor(app, { name: 'Operator A', email: 'opdoc@test.com' });

    const { company: compA } = await createCompanyWorkspace(app, ownerA.accessToken, { companyName: 'Comp A' });
    const { company: compB } = await createCompanyWorkspace(app, ownerB.accessToken, { companyName: 'Comp B' });

    await addMemberToCompany(app, ownerA.accessToken, compA._id, reviewerA.user.email, COMPANY_ROLES.REVIEWER_APPROVER);
    await addMemberToCompany(app, ownerA.accessToken, compA._id, operatorA.user.email, COMPANY_ROLES.EXPORTER_OPERATOR);

    const buyerA = await request(app)
      .post('/api/v1/buyers')
      .set('Authorization', `Bearer ${ownerA.accessToken}`)
      .set('x-company-id', compA._id)
      .send({ buyerName: 'Buyer A', country: 'USA' });

    // Company B cannot upload a document referencing Company A's buyer
    const crossEntityUpload = await request(app)
      .post('/api/v1/documents/upload-intent')
      .set('Authorization', `Bearer ${ownerB.accessToken}`)
      .set('x-company-id', compB._id)
      .send({
        originalFileName: 'hijack.pdf',
        mimeType: 'application/pdf',
        fileSize: SAMPLE_PDF_BYTES.length,
        category: 'BUYER_DOCUMENT',
        entityType: 'BUYER',
        entityId: buyerA.body.data.buyer._id
      });
    expect(crossEntityUpload.status).toBe(422);
    expect(crossEntityUpload.body.error.code).toBe('INVALID_ENTITY_REFERENCE');

    // Operator A uploads a valid document in Company A
    const intentRes = await request(app)
      .post('/api/v1/documents/upload-intent')
      .set('Authorization', `Bearer ${operatorA.accessToken}`)
      .set('x-company-id', compA._id)
      .send({
        originalFileName: 'packing.pdf',
        mimeType: 'application/pdf',
        fileSize: SAMPLE_PDF_BYTES.length,
        category: 'PACKING_LIST',
        entityType: 'BUYER',
        entityId: buyerA.body.data.buyer._id
      });
    const docId = intentRes.body.data.document._id;

    await request(app)
      .put(intentRes.body.data.upload.uploadPath)
      .set('Content-Type', 'application/pdf')
      .send(SAMPLE_PDF_BYTES);

    await request(app)
      .post(`/api/v1/documents/${docId}/complete-upload`)
      .set('Authorization', `Bearer ${operatorA.accessToken}`)
      .set('x-company-id', compA._id)
      .send({});

    // Company B user cannot access by guessing docId (either with Comp A header or Comp B header)
    const crossHeaderGet = await request(app)
      .get(`/api/v1/documents/${docId}`)
      .set('Authorization', `Bearer ${ownerB.accessToken}`)
      .set('x-company-id', compA._id);
    expect(crossHeaderGet.status).toBe(403);

    const crossCompanyDl = await request(app)
      .get(`/api/v1/documents/${docId}/download-url`)
      .set('Authorization', `Bearer ${ownerB.accessToken}`)
      .set('x-company-id', compB._id);
    expect(crossCompanyDl.status).toBe(404);

    // Reviewer cannot upload or delete
    const revUpload = await request(app)
      .post('/api/v1/documents/upload-intent')
      .set('Authorization', `Bearer ${reviewerA.accessToken}`)
      .set('x-company-id', compA._id)
      .send({
        originalFileName: 'rev.pdf',
        mimeType: 'application/pdf',
        fileSize: 500,
        category: 'OTHER',
        entityType: 'BUYER',
        entityId: buyerA.body.data.buyer._id
      });
    expect(revUpload.status).toBe(403);

    // Operator cannot approve or delete
    const opApprove = await request(app)
      .post(`/api/v1/documents/${docId}/approve`)
      .set('Authorization', `Bearer ${operatorA.accessToken}`)
      .set('x-company-id', compA._id)
      .send({});
    expect(opApprove.status).toBe(403);

    const opDelete = await request(app)
      .delete(`/api/v1/documents/${docId}`)
      .set('Authorization', `Bearer ${operatorA.accessToken}`)
      .set('x-company-id', compA._id);
    expect(opDelete.status).toBe(403);

    // Reviewer CAN approve
    const revApprove = await request(app)
      .post(`/api/v1/documents/${docId}/approve`)
      .set('Authorization', `Bearer ${reviewerA.accessToken}`)
      .set('x-company-id', compA._id)
      .send({ comment: 'Looks good' });
    expect(revApprove.status).toBe(200);
  });
});
