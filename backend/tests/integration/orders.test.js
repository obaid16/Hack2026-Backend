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

describe('Module 6 – Order Management & PO Comparison API', () => {
  it('compares PO against linked quotation, detects discrepancies without mutating quotation, and confirms order', async () => {
    const owner = await createAuthenticatedActor(app, { name: 'Owner O', email: 'ownero@test.com' });
    const docExec = await createAuthenticatedActor(app, { name: 'DocExec O', email: 'doco@test.com' });
    const { company } = await createCompanyWorkspace(app, owner.accessToken);
    await addMemberToCompany(
      app,
      owner.accessToken,
      company._id,
      docExec.user.email,
      COMPANY_ROLES.DOCUMENTATION_EXECUTIVE
    );

    const buyerRes = await request(app)
      .post('/api/v1/buyers')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({ buyerName: 'Atlas Distributors', country: 'UK' });
    const buyerId = buyerRes.body.data.buyer._id;

    // Create, approve, send, accept quotation
    const qtRes = await request(app)
      .post('/api/v1/quotations')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({
        buyerId,
        validUntil: new Date(Date.now() + 86400000 * 10).toISOString(),
        currency: 'USD',
        incoterm: 'FOB',
        lineItems: [{ productName: 'Brass Fitting', quantity: 500, unitPrice: 4.5 }]
      });
    const quotationId = qtRes.body.data.quotation._id;

    await request(app)
      .post(`/api/v1/quotations/${quotationId}/approve`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({});
    await request(app)
      .patch(`/api/v1/quotations/${quotationId}`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({ status: 'SENT' });
    await request(app)
      .patch(`/api/v1/quotations/${quotationId}`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({ status: 'ACCEPTED' });

    const convertRes = await request(app)
      .post(`/api/v1/quotations/${quotationId}/convert-to-order`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({ purchaseOrderNumber: 'PO-UK-100' });
    const orderId = convertRes.body.data.order._id;

    // Compare conflicting PO against accepted quotation
    const compareRes = await request(app)
      .post(`/api/v1/orders/${orderId}/compare-po`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({
        purchaseOrderNumber: 'PO-UK-100',
        currency: 'EUR',
        incoterm: 'CIF',
        lineItems: [{ productName: 'Brass Fitting', quantity: 600, unitPrice: 4.0 }]
      });

    expect(compareRes.status).toBe(200);
    const { comparisonResult, order } = compareRes.body.data;
    expect(comparisonResult.matched).toBe(false);
    expect(comparisonResult.discrepancies.length).toBeGreaterThanOrEqual(4);
    expect(order.orderStatus).toBe('NEEDS_CLARIFICATION');
    // Order's original quotation line items remain intact
    expect(order.totalAmount).toBe(2250);

    // Documentation Executive lacks ORDERS_VIEW_FINANCIAL -> financials redacted
    const docReadOrder = await request(app)
      .get(`/api/v1/orders/${orderId}`)
      .set('Authorization', `Bearer ${docExec.accessToken}`)
      .set('x-company-id', company._id);
    expect(docReadOrder.status).toBe(200);
    expect(docReadOrder.body.data.order.financialsRedacted).toBe(true);
    expect(docReadOrder.body.data.order.totalAmount).toBeUndefined();

    // Invalid status transition via PATCH to CONFIRMED directly is rejected
    const badPatchConfirm = await request(app)
      .patch(`/api/v1/orders/${orderId}`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({ orderStatus: 'CONFIRMED' });
    expect(badPatchConfirm.status).toBe(422);

    // Confirm via authorized endpoint
    const confirmRes = await request(app)
      .post(`/api/v1/orders/${orderId}/confirm`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({ note: 'Buyer accepted revised PO terms' });
    expect(confirmRes.status).toBe(200);
    expect(confirmRes.body.data.order.orderStatus).toBe('CONFIRMED');
    expect(confirmRes.body.data.order.confirmedDate).toBeTruthy();

    // Invalid transition CONFIRMED -> COMPLETED directly is rejected
    const invalidComplete = await request(app)
      .patch(`/api/v1/orders/${orderId}`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', company._id)
      .send({ orderStatus: 'COMPLETED' });
    expect(invalidComplete.status).toBe(422);
  });
});
