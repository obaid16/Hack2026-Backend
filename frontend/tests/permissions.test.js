import { describe, expect, it } from 'vitest';
import { PERMISSIONS, hasAnyPermission, hasPermission } from '@/constants/permissions';

describe('RBAC permissions utilities', () => {
  it('verifies single and array permissions cleanly', () => {
    const userPerms = [PERMISSIONS.BUYERS_READ, PERMISSIONS.QUOTATIONS_WRITE];
    expect(hasPermission(userPerms, PERMISSIONS.BUYERS_READ)).toBe(true);
    expect(hasPermission(userPerms, PERMISSIONS.BUYERS_WRITE)).toBe(false);
    expect(hasPermission(userPerms, null)).toBe(true);
    expect(hasAnyPermission(userPerms, [PERMISSIONS.ORDERS_CONFIRM, PERMISSIONS.QUOTATIONS_WRITE])).toBe(
      true
    );
    expect(hasAnyPermission(userPerms, [PERMISSIONS.ORDERS_CONFIRM, PERMISSIONS.AUDIT_READ])).toBe(false);
  });

  it('grants wildcard permissions when present', () => {
    expect(hasPermission(['*'], PERMISSIONS.AUDIT_READ)).toBe(true);
  });
});
