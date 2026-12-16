import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { COMPANY_ROLES, PLATFORM_ROLES } from '../../src/constants/roles.js';
import { clearTestDatabase, connectTestDatabase, disconnectTestDatabase } from '../setup.js';

let app;
let User;

beforeAll(async () => {
  await connectTestDatabase();
  const { createApp } = await import('../../src/app.js');
  ({ User } = await import('../../src/models/User.js'));
  app = createApp();
});

beforeEach(async () => {
  await clearTestDatabase();
});

afterAll(async () => {
  await disconnectTestDatabase();
});

async function registerAndLogin(userData) {
  await request(app).post('/api/v1/auth/register').send(userData);
  const loginRes = await request(app).post('/api/v1/auth/login').send({
    email: userData.email,
    password: userData.password
  });
  return {
    user: loginRes.body.data.user,
    accessToken: loginRes.body.data.tokens.accessToken
  };
}

const sampleCompanyPayload = {
  companyName: 'Apex Marine Exports',
  country: 'India',
  companyAddress: {
    line1: '45 Harbour Road',
    city: 'Chennai',
    state: 'Tamil Nadu',
    postalCode: '600001',
    country: 'India'
  },
  businessIdentifiers: {
    iecCode: 'IEC12345678'
  }
};

describe('Company Creation, Tenant Isolation & RBAC API', () => {
  it('creates company with creator as COMPANY_OWNER and enforces tenant isolation', async () => {
    const owner = await registerAndLogin({
      name: 'Owner One',
      email: 'owner@apex.com',
      password: 'Password123'
    });

    const outsider = await registerAndLogin({
      name: 'Outsider User',
      email: 'outsider@rival.com',
      password: 'Password123'
    });

    const createRes = await request(app)
      .post('/api/v1/companies')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send(sampleCompanyPayload);

    expect(createRes.status).toBe(201);
    expect(createRes.body.data.company.companyName).toBe(sampleCompanyPayload.companyName);
    expect(createRes.body.data.membership.role).toBe(COMPANY_ROLES.COMPANY_OWNER);

    const companyId = createRes.body.data.company._id;

    // Owner can read company
    const ownerRead = await request(app)
      .get(`/api/v1/companies/${companyId}`)
      .set('Authorization', `Bearer ${owner.accessToken}`);
    expect(ownerRead.status).toBe(200);

    // Outsider cannot read another company's data
    const outsiderRead = await request(app)
      .get(`/api/v1/companies/${companyId}`)
      .set('Authorization', `Bearer ${outsider.accessToken}`);
    expect(outsiderRead.status).toBe(403);
    expect(outsiderRead.body.error.code).toBe('TENANT_ACCESS_DENIED');
  });

  it('enforces role permissions across company members and protects the last owner', async () => {
    const owner = await registerAndLogin({
      name: 'Owner User',
      email: 'owner@exports.com',
      password: 'Password123'
    });

    const operator = await registerAndLogin({
      name: 'Operator User',
      email: 'operator@exports.com',
      password: 'Password123'
    });

    const createRes = await request(app)
      .post('/api/v1/companies')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send(sampleCompanyPayload);
    const companyId = createRes.body.data.company._id;
    const ownerMembershipId = createRes.body.data.membership._id;

    // Owner adds operator as EXPORTER_OPERATOR
    const addRes = await request(app)
      .post(`/api/v1/companies/${companyId}/members`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({
        email: operator.user.email,
        role: COMPANY_ROLES.EXPORTER_OPERATOR
      });
    expect(addRes.status).toBe(201);
    const operatorMembershipId = addRes.body.data.member._id;

    // Operator can read company and list members
    const opRead = await request(app)
      .get(`/api/v1/companies/${companyId}`)
      .set('Authorization', `Bearer ${operator.accessToken}`);
    expect(opRead.status).toBe(200);

    const opMembers = await request(app)
      .get(`/api/v1/companies/${companyId}/members`)
      .set('Authorization', `Bearer ${operator.accessToken}`);
    expect(opMembers.status).toBe(200);
    expect(opMembers.body.data.members).toHaveLength(2);

    // Operator CANNOT update company details or read audit logs
    const opUpdate = await request(app)
      .patch(`/api/v1/companies/${companyId}`)
      .set('Authorization', `Bearer ${operator.accessToken}`)
      .send({ companyName: 'Hijacked Name' });
    expect(opUpdate.status).toBe(403);
    expect(opUpdate.body.error.code).toBe('INSUFFICIENT_PERMISSIONS');

    const opAudit = await request(app)
      .get('/api/v1/audit-logs')
      .set('Authorization', `Bearer ${operator.accessToken}`)
      .set('x-company-id', companyId);
    expect(opAudit.status).toBe(403);

    // Owner CAN read company-scoped audit logs
    const ownerAudit = await request(app)
      .get('/api/v1/audit-logs')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-company-id', companyId);
    expect(ownerAudit.status).toBe(200);
    expect(ownerAudit.body.data.logs.length).toBeGreaterThanOrEqual(2);

    // Cannot demote or remove last active Company Owner
    const demoteOwnerRes = await request(app)
      .patch(`/api/v1/companies/${companyId}/members/${ownerMembershipId}`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ role: COMPANY_ROLES.COMPANY_ADMIN });
    expect(demoteOwnerRes.status).toBe(400);
    expect(demoteOwnerRes.body.error.code).toBe('LAST_OWNER_PROTECTED');

    // Owner can remove operator
    const removeOpRes = await request(app)
      .delete(`/api/v1/companies/${companyId}/members/${operatorMembershipId}`)
      .set('Authorization', `Bearer ${owner.accessToken}`);
    expect(removeOpRes.status).toBe(200);
  });

  it('allows Platform Super Admin to manage user account status and invalidates sessions', async () => {
    const regularUser = await registerAndLogin({
      name: 'Regular User',
      email: 'regular@exports.com',
      password: 'Password123'
    });

    const superAdmin = await registerAndLogin({
      name: 'Super Admin',
      email: 'super@exportmate.ai',
      password: 'Password123'
    });

    // Promote superAdmin directly in DB (never possible via API)
    await User.updateOne(
      { _id: superAdmin.user._id },
      { platformRole: PLATFORM_ROLES.PLATFORM_SUPER_ADMIN }
    );

    // Regular user cannot change account status
    const forbiddenStatus = await request(app)
      .patch(`/api/v1/users/${regularUser.user._id}/status`)
      .set('Authorization', `Bearer ${regularUser.accessToken}`)
      .send({ status: 'SUSPENDED' });
    expect(forbiddenStatus.status).toBe(403);

    // Super Admin suspends regular user
    const suspendRes = await request(app)
      .patch(`/api/v1/users/${regularUser.user._id}/status`)
      .set('Authorization', `Bearer ${superAdmin.accessToken}`)
      .send({ status: 'SUSPENDED', reason: 'Policy violation' });
    expect(suspendRes.status).toBe(200);
    expect(suspendRes.body.data.user.status).toBe('SUSPENDED');

    // Suspended user's existing token is immediately rejected
    const meAfterSuspend = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${regularUser.accessToken}`);
    expect(meAfterSuspend.status).toBe(401);
  });
});
