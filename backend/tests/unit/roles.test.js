import { describe, expect, it } from 'vitest';
import '../setup.js';
import {
  COMPANY_ROLES,
  getEffectivePermissions,
  PERMISSIONS,
  PLATFORM_ROLES
} from '../../src/constants/roles.js';

describe('Role & Permission Matrix', () => {
  it('grants company owner and admin company update and member management permissions', () => {
    const ownerPerms = getEffectivePermissions(COMPANY_ROLES.COMPANY_OWNER);
    const adminPerms = getEffectivePermissions(COMPANY_ROLES.COMPANY_ADMIN);

    expect(ownerPerms.has(PERMISSIONS.COMPANY_UPDATE)).toBe(true);
    expect(ownerPerms.has(PERMISSIONS.MEMBERS_MANAGE)).toBe(true);
    expect(adminPerms.has(PERMISSIONS.COMPANY_UPDATE)).toBe(true);
    expect(adminPerms.has(PERMISSIONS.MEMBERS_MANAGE)).toBe(true);
  });

  it('restricts reviewer/approver from mutating company settings or managing members', () => {
    const reviewerPerms = getEffectivePermissions(COMPANY_ROLES.REVIEWER_APPROVER);

    expect(reviewerPerms.has(PERMISSIONS.DOCUMENTS_APPROVE)).toBe(true);
    expect(reviewerPerms.has(PERMISSIONS.AUDIT_READ)).toBe(true);
    expect(reviewerPerms.has(PERMISSIONS.COMPANY_UPDATE)).toBe(false);
    expect(reviewerPerms.has(PERMISSIONS.MEMBERS_MANAGE)).toBe(false);
  });

  it('restricts exporter/operator from approving documents or managing members', () => {
    const operatorPerms = getEffectivePermissions(COMPANY_ROLES.EXPORTER_OPERATOR);

    expect(operatorPerms.has(PERMISSIONS.SHIPMENTS_WRITE)).toBe(true);
    expect(operatorPerms.has(PERMISSIONS.DOCUMENTS_APPROVE)).toBe(false);
    expect(operatorPerms.has(PERMISSIONS.MEMBERS_MANAGE)).toBe(false);
  });

  it('grants platform super admin all platform permissions', () => {
    const superAdminPerms = getEffectivePermissions(PLATFORM_ROLES.PLATFORM_SUPER_ADMIN);
    for (const permission of Object.values(PERMISSIONS)) {
      expect(superAdminPerms.has(permission)).toBe(true);
    }
  });
});
