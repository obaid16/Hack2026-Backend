import request from 'supertest';
import { COMPANY_ROLES } from '../../src/constants/roles.js';

export async function createAuthenticatedActor(app, { name, email, password = 'Password123' }) {
  await request(app).post('/api/v1/auth/register').send({ name, email, password });
  const loginRes = await request(app).post('/api/v1/auth/login').send({ email, password });
  return {
    user: loginRes.body.data.user,
    accessToken: loginRes.body.data.tokens.accessToken
  };
}

export async function createCompanyWorkspace(app, accessToken, overrides = {}) {
  const payload = {
    companyName: overrides.companyName || 'Global Trade Exports Ltd',
    country: overrides.country || 'India',
    companyAddress: {
      line1: '100 Port Avenue',
      city: 'Mumbai',
      state: 'Maharashtra',
      postalCode: '400001',
      country: overrides.country || 'India'
    },
    settings: {
      defaultCurrency: 'USD',
      defaultIncoterm: 'FOB',
      ...overrides.settings
    }
  };

  const res = await request(app)
    .post('/api/v1/companies')
    .set('Authorization', `Bearer ${accessToken}`)
    .send(payload);

  return {
    company: res.body.data.company,
    membership: res.body.data.membership
  };
}

export async function addMemberToCompany(
  app,
  ownerToken,
  companyId,
  memberEmail,
  role = COMPANY_ROLES.EXPORTER_OPERATOR
) {
  const res = await request(app)
    .post(`/api/v1/companies/${companyId}/members`)
    .set('Authorization', `Bearer ${ownerToken}`)
    .send({ email: memberEmail, role });
  return res.body.data.member;
}
