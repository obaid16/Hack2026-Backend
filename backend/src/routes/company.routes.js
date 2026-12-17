import { Router } from 'express';
import { PERMISSIONS } from '../constants/roles.js';
import {
  addMember,
  createCompany,
  getCompany,
  listMembers,
  removeMember,
  updateCompany,
  updateMember
} from '../controllers/company.controller.js';
import { authenticate } from '../middleware/authenticate.js';
import { requirePermissions } from '../middleware/authorize.js';
import { resolveTenantContext } from '../middleware/tenantContext.js';
import { validate } from '../middleware/validate.js';
import {
  addMemberSchema,
  companyIdParamSchema,
  createCompanySchema,
  listMembersSchema,
  removeMemberSchema,
  updateCompanySchema,
  updateMemberSchema
} from '../validators/company.validator.js';

const router = Router();

router.use(authenticate);

router.post('/', validate(createCompanySchema), createCompany);

router.get(
  '/:id',
  validate(companyIdParamSchema),
  resolveTenantContext({ source: 'param', paramName: 'id' }),
  requirePermissions(PERMISSIONS.COMPANY_READ),
  getCompany
);

router.patch(
  '/:id',
  validate(updateCompanySchema),
  resolveTenantContext({ source: 'param', paramName: 'id' }),
  requirePermissions(PERMISSIONS.COMPANY_UPDATE),
  updateCompany
);

router.get(
  '/:id/members',
  validate(listMembersSchema),
  resolveTenantContext({ source: 'param', paramName: 'id' }),
  requirePermissions(PERMISSIONS.MEMBERS_READ),
  listMembers
);

router.post(
  '/:id/members',
  validate(addMemberSchema),
  resolveTenantContext({ source: 'param', paramName: 'id' }),
  requirePermissions(PERMISSIONS.MEMBERS_MANAGE),
  addMember
);

router.patch(
  '/:id/members/:memberId',
  validate(updateMemberSchema),
  resolveTenantContext({ source: 'param', paramName: 'id' }),
  requirePermissions(PERMISSIONS.MEMBERS_MANAGE),
  updateMember
);

router.delete(
  '/:id/members/:memberId',
  validate(removeMemberSchema),
  resolveTenantContext({ source: 'param', paramName: 'id' }),
  requirePermissions(PERMISSIONS.MEMBERS_MANAGE),
  removeMember
);

export default router;
