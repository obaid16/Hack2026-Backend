import crypto from 'node:crypto';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  createAuthenticatedActor,
  createCompanyWorkspace
} from '../helpers/testAuth.js';
import { clearTestDatabase, connectTestDatabase, disconnectTestDatabase } from '../setup.js';

let app;
let setStorageProvider;
let resetStorageProvider;
let malwareScannerService;

const SAMPLE_PDF_BYTES = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n');
const SAMPLE_PDF_V2_BYTES = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n%%EOF\n');

beforeAll(async () => {
  await connectTestDatabase();
  const { createApp } = await import('../../src/app.js');
  ({ setStorageProvider, resetStorageProvider } = await import(
    '../../src/services/storage/storage.factory.js'
  ));
  ({ malwareScannerService } = await import(
    '../../src/services/security/malwareScanner.service.js'
  ));
  app = createApp();
});

beforeEach(async () => {
  await clearTestDatabase();
});

afterEach(() => {
  resetStorageProvider();
  malwareScannerService.resetProvider();
});

afterAll(async () => {
  await disconnectTestDatabase();
});

describe('Module – Document Management, Lifecycle & Integration API', () => {
  it('completes upload-intent -> signed upload -> verification -> download -> lifecycle -> entity linking & audit logs', async () => {
    const owner = await createAuthenticatedActor(app, {
      name: 'Doc Owner',
      email: 'docowner@test.com'
    });
    const { company } = await createCompanyWorkspace(app, owner.accessToken);

    const buyerRes = await request(app)
      .post('/api/v1/buyers')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({ buyerName: 'Rhine Imports', country: 'Germany' });
    const buyerId = buyerRes.body.data.buyer._id;

    const orderRes = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({
        buyerId,
        currency: 'USD',
        lineItems: [{ productName: 'Industrial Pump', quantity: 5, unitPrice: 1000 }]
      });
    const orderId = orderRes.body.data.order._id;

    // 1. Create upload intent for a regulatory document (verifies official draft warning)
    const intentRes = await request(app)
      .post('/api/v1/documents/upload-intent')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({
        originalFileName: 'COO-Draft-2026.pdf',
        mimeType: 'application/pdf',
        fileSize: SAMPLE_PDF_BYTES.length,
        category: 'CERTIFICATE_OF_ORIGIN',
        documentTitle: 'Certificate of Origin Draft',
        entityType: 'ORDER',
        entityId: orderId,
        tags: ['customs', 'eu']
      });

    expect(intentRes.status).toBe(201);
    const { document, upload } = intentRes.body.data;
    expect(document.status).toBe('UPLOAD_PENDING');
    expect(document.documentNumber).toMatch(/^DOC-\d{4}-\d{5}$/);
    expect(document.storageKey).toBeUndefined();
    expect(document.regulatoryNotice).toContain('not officially certified');
    expect(upload.uploadPath).toContain('/api/v1/documents/storage/upload');

    // 2. Calling complete-upload BEFORE uploading file must fail with STORAGE_OBJECT_MISSING
    const prematureComplete = await request(app)
      .post(`/api/v1/documents/${document._id}/complete-upload`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({});
    expect(prematureComplete.status).toBe(422);
    expect(prematureComplete.body.error.code).toBe('STORAGE_OBJECT_MISSING');

    // 3. Upload file bytes to the signed uploadPath
    const putUploadRes = await request(app)
      .put(upload.uploadPath)
      .set('Content-Type', 'application/pdf')
      .send(SAMPLE_PDF_BYTES);
    expect(putUploadRes.status).toBe(200);

    // 4. Complete upload and verify SHA-256 checksum & honest malware scan status
    const expectedSha = crypto.createHash('sha256').update(SAMPLE_PDF_BYTES).digest('hex');
    const completeRes = await request(app)
      .post(`/api/v1/documents/${document._id}/complete-upload`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({});

    expect(completeRes.status).toBe(200);
    const completedDoc = completeRes.body.data.document;
    expect(completedDoc.status).toBe('AVAILABLE');
    expect(completedDoc.checksumSHA256).toBe(expectedSha);
    expect(completedDoc.malwareScan.status).toBe('UNAVAILABLE');

    // 5. Duplicate checksum on same entity is rejected
    const dupIntentRes = await request(app)
      .post('/api/v1/documents/upload-intent')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({
        originalFileName: 'COO-Copy.pdf',
        mimeType: 'application/pdf',
        fileSize: SAMPLE_PDF_BYTES.length,
        category: 'CERTIFICATE_OF_ORIGIN',
        entityType: 'ORDER',
        entityId: orderId,
        expectedChecksumSHA256: expectedSha
      });
    expect(dupIntentRes.status).toBe(409);
    expect(dupIntentRes.body.error.code).toBe('DUPLICATE_DOCUMENT_CHECKSUM');

    // 6. Generate short-lived download URL and retrieve binary content
    const dlUrlRes = await request(app)
      .get(`/api/v1/documents/${document._id}/download-url`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id);
    expect(dlUrlRes.status).toBe(200);
    expect(dlUrlRes.body.data.downloadPath).toContain('/api/v1/documents/storage/download');

    const binaryRes = await request(app).get(dlUrlRes.body.data.downloadPath);
    expect(binaryRes.status).toBe(200);
    expect(binaryRes.headers['x-content-type-options']).toBe('nosniff');
    expect(Buffer.compare(binaryRes.body, SAMPLE_PDF_BYTES)).toBe(0);

    // 7. Link and query by secondary entity (BUYER)
    const linkRes = await request(app)
      .post(`/api/v1/documents/${document._id}/link`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({ entityType: 'BUYER', entityId: buyerId });
    expect(linkRes.status).toBe(200);
    expect(linkRes.body.data.document.relatedEntities).toHaveLength(1);

    const byBuyerRes = await request(app)
      .get(`/api/v1/documents/entity/BUYER/${buyerId}`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id);
    expect(byBuyerRes.status).toBe(200);
    expect(byBuyerRes.body.data.documents).toHaveLength(1);

    // Unlink secondary entity
    const unlinkRes = await request(app)
      .delete(`/api/v1/documents/${document._id}/link`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({ entityType: 'BUYER', entityId: buyerId });
    expect(unlinkRes.status).toBe(200);
    expect(unlinkRes.body.data.document.relatedEntities).toHaveLength(0);

    // 8. List with filtering & pagination
    const listRes = await request(app)
      .get('/api/v1/documents?category=CERTIFICATE_OF_ORIGIN&tag=customs&page=1&limit=10')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data.documents).toHaveLength(1);
    expect(listRes.body.meta.total).toBe(1);

    // 9. Lifecycle: approve -> invalid reject after approve -> archive -> soft delete
    const approveRes = await request(app)
      .post(`/api/v1/documents/${document._id}/approve`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({ comment: 'Draft checked' });
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.data.document.status).toBe('APPROVED');

    const badRejectAfterApprove = await request(app)
      .post(`/api/v1/documents/${document._id}/reject`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({ reason: 'Cannot reject approved' });
    expect(badRejectAfterApprove.status).toBe(422);

    const archiveRes = await request(app)
      .post(`/api/v1/documents/${document._id}/archive`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({ reason: 'Shipment closed' });
    expect(archiveRes.status).toBe(200);
    expect(archiveRes.body.data.document.status).toBe('ARCHIVED');

    // Activities & Audit logs
    const actRes = await request(app)
      .get(`/api/v1/documents/${document._id}/activities`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id);
    expect(actRes.status).toBe(200);
    expect(actRes.body.data.auditLogs.length).toBeGreaterThanOrEqual(5);

    const delRes = await request(app)
      .delete(`/api/v1/documents/${document._id}`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id);
    expect(delRes.status).toBe(200);

    const afterDel = await request(app)
      .get(`/api/v1/documents/${document._id}`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id);
    expect(afterDel.status).toBe(404);
  });

  it('supports authenticated multipart upload, reject lifecycle, and handles storage provider failures gracefully', async () => {
    const owner = await createAuthenticatedActor(app, {
      name: 'Multipart Owner',
      email: 'multi@test.com'
    });
    const { company } = await createCompanyWorkspace(app, owner.accessToken);

    const buyerRes = await request(app)
      .post('/api/v1/buyers')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({ buyerName: 'Tokyo Traders', country: 'Japan' });
    const buyerId = buyerRes.body.data.buyer._id;

    const intentRes = await request(app)
      .post('/api/v1/documents/upload-intent')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({
        originalFileName: 'KYC-Form.pdf',
        mimeType: 'application/pdf',
        fileSize: SAMPLE_PDF_V2_BYTES.length,
        category: 'BUYER_DOCUMENT',
        entityType: 'BUYER',
        entityId: buyerId
      });
    const docId = intentRes.body.data.document._id;

    const multiRes = await request(app)
      .put(`/api/v1/documents/${docId}/upload-content`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .attach('file', SAMPLE_PDF_V2_BYTES, {
        filename: 'KYC-Form.pdf',
        contentType: 'application/pdf'
      });
    expect(multiRes.status).toBe(200);

    // Simulate storage provider failure during complete-upload
    setStorageProvider({
      name: 'local',
      bucket: 'failing-bucket',
      async headObject() {
        throw new Error('Storage backend timeout');
      }
    });

    const failComplete = await request(app)
      .post(`/api/v1/documents/${docId}/complete-upload`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({});
    expect(failComplete.status).toBe(500);

    // Restore working provider and complete cleanly
    resetStorageProvider();
    const okComplete = await request(app)
      .post(`/api/v1/documents/${docId}/complete-upload`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({});
    expect(okComplete.status).toBe(200);
    expect(okComplete.body.data.document.status).toBe('AVAILABLE');

    // Reject lifecycle
    const rejRes = await request(app)
      .post(`/api/v1/documents/${docId}/reject`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({ reason: 'Signature page missing' });
    expect(rejRes.status).toBe(200);
    expect(rejRes.body.data.document.status).toBe('REJECTED');
  });
});
