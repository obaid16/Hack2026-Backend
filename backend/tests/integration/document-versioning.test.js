import crypto from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  createAuthenticatedActor,
  createCompanyWorkspace
} from '../helpers/testAuth.js';
import { clearTestDatabase, connectTestDatabase, disconnectTestDatabase } from '../setup.js';

let app;

const PDF_V1 = Buffer.from('%PDF-1.4\n% Version 1\n%%EOF\n');
const PDF_V2 = Buffer.from('%PDF-1.4\n% Version 2 updated content\n%%EOF\n');

beforeAll(async () => {
  await connectTestDatabase();
  const { createApp } = await import('../../src/app.js');
  app = createApp();
});

beforeEach(async () => {
  await clearTestDatabase();
});

afterAll(async () => {
  await disconnectTestDatabase();
});

describe('Module – Document Versioning & Concurrency API', () => {
  it('preserves immutable previous versions, updates latest flags, and allows downloading specific versions', async () => {
    const owner = await createAuthenticatedActor(app, { name: 'Ver Owner', email: 'ver@test.com' });
    const { company } = await createCompanyWorkspace(app, owner.accessToken);

    const buyerRes = await request(app)
      .post('/api/v1/buyers')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({ buyerName: 'Ver Buyer', country: 'Canada' });
    const buyerId = buyerRes.body.data.buyer._id;

    // Upload v1
    const v1Intent = await request(app)
      .post('/api/v1/documents/upload-intent')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({
        originalFileName: 'invoice-v1.pdf',
        mimeType: 'application/pdf',
        fileSize: PDF_V1.length,
        category: 'COMMERCIAL_INVOICE',
        entityType: 'BUYER',
        entityId: buyerId
      });
    const docId = v1Intent.body.data.document._id;

    await request(app)
      .put(v1Intent.body.data.upload.uploadPath)
      .set('Content-Type', 'application/pdf')
      .send(PDF_V1);

    await request(app)
      .post(`/api/v1/documents/${docId}/complete-upload`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({});

    // Create v2
    const v2Intent = await request(app)
      .post(`/api/v1/documents/${docId}/new-version`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({
        originalFileName: 'invoice-v2.pdf',
        mimeType: 'application/pdf',
        fileSize: PDF_V2.length,
        changeDescription: 'Updated HS code and unit price'
      });
    expect(v2Intent.status).toBe(201);
    expect(v2Intent.body.data.version.versionNumber).toBe(2);

    await request(app)
      .put(v2Intent.body.data.upload.uploadPath)
      .set('Content-Type', 'application/pdf')
      .send(PDF_V2);

    const v2Complete = await request(app)
      .post(`/api/v1/documents/${docId}/complete-upload`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({ versionNumber: 2, allowDuplicate: true });
    expect(v2Complete.status).toBe(200);
    expect(v2Complete.body.data.document.versionNumber).toBe(2);

    // Check version history (only v2 is isLatestVersion=true)
    const versionsRes = await request(app)
      .get(`/api/v1/documents/${docId}/versions`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id);
    expect(versionsRes.status).toBe(200);
    const versions = versionsRes.body.data.versions;
    expect(versions).toHaveLength(2);

    const v2Record = versions.find((v) => v.versionNumber === 2);
    const v1Record = versions.find((v) => v.versionNumber === 1);
    expect(v2Record.isLatestVersion).toBe(true);
    expect(v1Record.isLatestVersion).toBe(false);
    expect(v1Record.checksumSHA256).toBe(crypto.createHash('sha256').update(PDF_V1).digest('hex'));
    expect(v2Record.checksumSHA256).toBe(crypto.createHash('sha256').update(PDF_V2).digest('hex'));

    // Download v1 and v2 separately and verify previous file was not overwritten
    const dlV1 = await request(app)
      .get(`/api/v1/documents/${docId}/download-url?version=1`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id);
    const dlV2 = await request(app)
      .get(`/api/v1/documents/${docId}/download-url?version=2`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id);

    const binV1 = await request(app).get(dlV1.body.data.downloadPath);
    const binV2 = await request(app).get(dlV2.body.data.downloadPath);
    expect(Buffer.compare(binV1.body, PDF_V1)).toBe(0);
    expect(Buffer.compare(binV2.body, PDF_V2)).toBe(0);
  });

  it('allocates distinct sequential version numbers under concurrent new-version requests', async () => {
    const owner = await createAuthenticatedActor(app, { name: 'Conc Owner', email: 'conc@test.com' });
    const { company } = await createCompanyWorkspace(app, owner.accessToken);

    const buyerRes = await request(app)
      .post('/api/v1/buyers')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({ buyerName: 'Conc Buyer', country: 'UAE' });
    const buyerId = buyerRes.body.data.buyer._id;

    const v1Intent = await request(app)
      .post('/api/v1/documents/upload-intent')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({
        originalFileName: 'doc-v1.pdf',
        mimeType: 'application/pdf',
        fileSize: PDF_V1.length,
        category: 'OTHER',
        entityType: 'BUYER',
        entityId: buyerId
      });
    const docId = v1Intent.body.data.document._id;

    const concurrentVersions = await Promise.all([
      request(app)
        .post(`/api/v1/documents/${docId}/new-version`)
        .set('Authorization', `Bearer ${owner.accessToken}`)
        .set('x-company-id', company._id)
        .send({ originalFileName: 'doc-a.pdf', mimeType: 'application/pdf', fileSize: 100 }),
      request(app)
        .post(`/api/v1/documents/${docId}/new-version`)
        .set('Authorization', `Bearer ${owner.accessToken}`)
        .set('x-company-id', company._id)
        .send({ originalFileName: 'doc-b.pdf', mimeType: 'application/pdf', fileSize: 100 }),
      request(app)
        .post(`/api/v1/documents/${docId}/new-version`)
        .set('Authorization', `Bearer ${owner.accessToken}`)
        .set('x-company-id', company._id)
        .send({ originalFileName: 'doc-c.pdf', mimeType: 'application/pdf', fileSize: 100 })
    ]);

    expect(concurrentVersions.every((r) => r.status === 201)).toBe(true);
    const numbers = concurrentVersions.map((r) => r.body.data.version.versionNumber).sort((a, b) => a - b);
    expect(numbers).toEqual([2, 3, 4]);
  });
});
