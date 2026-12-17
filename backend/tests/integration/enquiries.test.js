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

describe('Module 4 – Enquiry Management API', () => {
  it('creates multi-product enquiry, enforces valid status transitions, and converts to quotation preserving history', async () => {
    const owner = await createAuthenticatedActor(app, { name: 'Owner E', email: 'ownere@test.com' });
    const operator = await createAuthenticatedActor(app, { name: 'Operator E', email: 'ope@test.com' });
    const { company } = await createCompanyWorkspace(app, owner.accessToken);
    await addMemberToCompany(
      app,
      owner.accessToken,
      company._id,
      operator.user.email,
      COMPANY_ROLES.EXPORTER_OPERATOR
    );

    const buyerRes = await request(app)
      .post('/api/v1/buyers')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({ buyerName: 'Pacific Foods Inc', country: 'USA' });
    const buyerId = buyerRes.body.data.buyer._id;

    const prodRes = await request(app)
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({ productName: 'Basmati Rice 1121', SKU: 'BR-1121', unitOfMeasurement: 'MT' });
    const productId = prodRes.body.data.product._id;

    const createRes = await request(app)
      .post('/api/v1/enquiries')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({
        buyerId,
        destinationCountry: 'USA',
        destinationPort: 'Los Angeles',
        currency: 'USD',
        requestedIncoterm: 'CIF',
        assignedTo: operator.user._id,
        products: [
          { productId, productName: 'Basmati Rice 1121', requestedQuantity: 20, targetPrice: 1200 },
          { productName: 'Organic Cardamom', requestedQuantity: 5, unitOfMeasurement: 'KG', targetPrice: 35 }
        ]
      });

    expect(createRes.status).toBe(201);
    const enquiry = createRes.body.data.enquiry;
    expect(enquiry.enquiryNumber).toMatch(/^ENQ-\d{4}-\d{5}$/);
    expect(enquiry.products).toHaveLength(2);
    expect(enquiry.requestedQuantity).toBe(25);

    // Invalid status transition NEW -> CONVERTED_TO_ORDER blocked
    const invalidTrans = await request(app)
      .patch(`/api/v1/enquiries/${enquiry._id}`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({ status: 'CONVERTED_TO_ORDER' });
    expect(invalidTrans.status).toBe(422);

    // Valid transition NEW -> READY_FOR_QUOTATION
    const readyRes = await request(app)
      .patch(`/api/v1/enquiries/${enquiry._id}`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({ status: 'READY_FOR_QUOTATION' });
    expect(readyRes.status).toBe(200);

    // Convert enquiry to quotation
    const convertRes = await request(app)
      .post(`/api/v1/enquiries/${enquiry._id}/convert-to-quotation`)
      .set('Authorization', `Bearer ${operator.accessToken}`)
      .set('x-company-id', company._id)
      .send({
        paymentTerms: '50% Advance, 50% Against BL'
      });

    expect(convertRes.status).toBe(201);
    expect(convertRes.body.data.enquiry.status).toBe('QUOTATION_CREATED');
    expect(convertRes.body.data.enquiry.history.length).toBeGreaterThanOrEqual(3);
    expect(convertRes.body.data.quotation.quotationNumber).toMatch(/^QT-\d{4}-\d{5}$/);
    expect(convertRes.body.data.quotation.totalAmount).toBe(24175);

    // Reject conversion when enquiry is REJECTED
    const rejEnqRes = await request(app)
      .post('/api/v1/enquiries')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({
        buyerId,
        destinationCountry: 'USA',
        products: [{ productName: 'Black Pepper', requestedQuantity: 10 }]
      });
    const rejEnqId = rejEnqRes.body.data.enquiry._id;

    await request(app)
      .patch(`/api/v1/enquiries/${rejEnqId}`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({ status: 'REJECTED' });

    const invalidConvert = await request(app)
      .post(`/api/v1/enquiries/${rejEnqId}/convert-to-quotation`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({});
    expect(invalidConvert.status).toBe(422);
    expect(invalidConvert.body.error.code).toBe('ENQUIRY_NOT_CONVERTIBLE');
  });
});
