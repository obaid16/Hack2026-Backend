import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { COMPANY_ROLES } from '../../src/constants/roles.js';
import {
  addMemberToCompany,
  createAuthenticatedActor,
  createCompanyWorkspace
} from '../helpers/testAuth.js';
import { clearTestDatabase, connectTestDatabase, disconnectTestDatabase } from '../setup.js';

let app;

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

describe('Module 5 – Quotation Management API', () => {
  it('calculates totals, enforces approval RBAC, creates versions, and converts accepted quotation to order', async () => {
    const owner = await createAuthenticatedActor(app, { name: 'Owner Q', email: 'ownerq@test.com' });
    const operator = await createAuthenticatedActor(app, { name: 'Op Q', email: 'opq@test.com' });
    const reviewer = await createAuthenticatedActor(app, { name: 'Rev Q', email: 'revq@test.com' });
    const { company } = await createCompanyWorkspace(app, owner.accessToken);

    await addMemberToCompany(app, owner.accessToken, company._id, operator.user.email, COMPANY_ROLES.EXPORTER_OPERATOR);
    await addMemberToCompany(app, owner.accessToken, company._id, reviewer.user.email, COMPANY_ROLES.REVIEWER_APPROVER);

    const buyerRes = await request(app)
      .post('/api/v1/buyers')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({ buyerName: 'Alpen Trading AG', country: 'Switzerland' });
    const buyerId = buyerRes.body.data.buyer._id;

    const validUntil = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString();

    const createRes = await request(app)
      .post('/api/v1/quotations')
      .set('Authorization', `Bearer ${operator.accessToken}`)
      .set('x-company-id', company._id)
      .send({
        buyerId,
        validUntil,
        currency: 'EUR',
        incoterm: 'CIF',
        lineItems: [
          { productName: 'Steel Flange', quantity: 100, unitPrice: 25.5 },
          { productName: 'Copper Gasket', quantity: 200, unitPrice: 2.25 }
        ],
        discount: { type: 'PERCENTAGE', value: 10 },
        additionalCharges: [{ label: 'Freight & Insurance', amount: 300 }]
      });

    expect(createRes.status).toBe(201);
    const qtV1 = createRes.body.data.quotation;
    // Subtotal = 2550 + 450 = 3000; 10% discount = 300; + 300 charges = 3000
    expect(qtV1.subtotal).toBe(3000);
    expect(qtV1.discount.amount).toBe(300);
    expect(qtV1.totalAmount).toBe(3000);
    expect(qtV1.version).toBe(1);

    // Operator CANNOT approve quotation
    const opApprove = await request(app)
      .post(`/api/v1/quotations/${qtV1._id}/approve`)
      .set('Authorization', `Bearer ${operator.accessToken}`)
      .set('x-company-id', company._id)
      .send({});
    expect(opApprove.status).toBe(403);

    // Reviewer CAN approve quotation
    const revApprove = await request(app)
      .post(`/api/v1/quotations/${qtV1._id}/approve`)
      .set('Authorization', `Bearer ${reviewer.accessToken}`)
      .set('x-company-id', company._id)
      .send({ comment: 'Pricing verified' });
    expect(revApprove.status).toBe(200);
    expect(revApprove.body.data.quotation.status).toBe('APPROVED');

    // Approved quotation cannot be edited in place
    const immutableEdit = await request(app)
      .patch(`/api/v1/quotations/${qtV1._id}`)
      .set('Authorization', `Bearer ${operator.accessToken}`)
      .set('x-company-id', company._id)
      .send({ incoterm: 'FOB' });
    expect(immutableEdit.status).toBe(422);
    expect(immutableEdit.body.error.code).toBe('QUOTATION_IMMUTABLE');

    // Create version 2
    const v2Res = await request(app)
      .patch(`/api/v1/quotations/${qtV1._id}`)
      .set('Authorization', `Bearer ${operator.accessToken}`)
      .set('x-company-id', company._id)
      .send({ createNewVersion: true, incoterm: 'FOB' });
    expect(v2Res.status).toBe(200);
    const qtV2 = v2Res.body.data.quotation;
    expect(qtV2.version).toBe(2);
    expect(qtV2.quotationNumber).toBe(qtV1.quotationNumber);

    // List versions
    const versionsRes = await request(app)
      .get(`/api/v1/quotations/${qtV2._id}/versions`)
      .set('Authorization', `Bearer ${operator.accessToken}`)
      .set('x-company-id', company._id);
    expect(versionsRes.status).toBe(200);
    expect(versionsRes.body.data.versions).toHaveLength(2);

    // Cannot convert DRAFT v2 to order before approval & acceptance
    const badConvert = await request(app)
      .post(`/api/v1/quotations/${qtV2._id}/convert-to-order`)
      .set('Authorization', `Bearer ${operator.accessToken}`)
      .set('x-company-id', company._id)
      .send({});
    expect(badConvert.status).toBe(422);

    // Approve -> Send -> Accept v2 -> Convert to Order
    await request(app)
      .post(`/api/v1/quotations/${qtV2._id}/approve`)
      .set('Authorization', `Bearer ${reviewer.accessToken}`)
      .set('x-company-id', company._id)
      .send({});

    await request(app)
      .patch(`/api/v1/quotations/${qtV2._id}`)
      .set('Authorization', `Bearer ${operator.accessToken}`)
      .set('x-company-id', company._id)
      .send({ status: 'SENT' });

    await request(app)
      .patch(`/api/v1/quotations/${qtV2._id}`)
      .set('Authorization', `Bearer ${operator.accessToken}`)
      .set('x-company-id', company._id)
      .send({ status: 'ACCEPTED' });

    const convertRes = await request(app)
      .post(`/api/v1/quotations/${qtV2._id}/convert-to-order`)
      .set('Authorization', `Bearer ${operator.accessToken}`)
      .set('x-company-id', company._id)
      .send({ purchaseOrderNumber: 'PO-CH-9081' });

    expect(convertRes.status).toBe(201);
    expect(convertRes.body.data.quotation.status).toBe('CONVERTED_TO_ORDER');
    expect(convertRes.body.data.order.orderNumber).toMatch(/^ORD-\d{4}-\d{5}$/);
    expect(convertRes.body.data.order.purchaseOrderNumber).toBe('PO-CH-9081');
  });

  it('rejects expired or rejected quotations from converting to orders', async () => {
    const owner = await createAuthenticatedActor(app, { name: 'Owner Q2', email: 'ownerq2@test.com' });
    const { company } = await createCompanyWorkspace(app, owner.accessToken);

    const buyerRes = await request(app)
      .post('/api/v1/buyers')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({ buyerName: 'Nordic Buyer', country: 'Norway' });
    const buyerId = buyerRes.body.data.buyer._id;

    const qtRes = await request(app)
      .post('/api/v1/quotations')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({
        buyerId,
        validUntil: new Date(Date.now() + 86400000).toISOString(),
        currency: 'USD',
        lineItems: [{ productName: 'Valve', quantity: 10, unitPrice: 50 }]
      });
    const qtId = qtRes.body.data.quotation._id;

    await request(app)
      .post(`/api/v1/quotations/${qtId}/reject`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({ reason: 'Margin too low' });

    const convertRejected = await request(app)
      .post(`/api/v1/quotations/${qtId}/convert-to-order`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({});
    expect(convertRejected.status).toBe(422);
    expect(convertRejected.body.error.code).toBe('QUOTATION_REJECTED');
  });
});
