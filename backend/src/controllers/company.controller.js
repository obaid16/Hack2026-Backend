import { companyService } from '../services/company.service.js';
import { membershipService } from '../services/membership.service.js';
import { sendCreated, sendSuccess } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { extractRequestMeta } from '../utils/requestMeta.js';

export const createCompany = asyncHandler(async (req, res) => {
  const result = await companyService.createCompany({
    userId: req.user.id,
    payload: req.body,
    requestMeta: extractRequestMeta(req)
  });

  return sendCreated(res, {
    message: 'Company created successfully',
    data: result
  });
});

export const getCompany = asyncHandler(async (req, res) => {
  const company = await companyService.getCompanyById(req.companyContext.companyId);
  return sendSuccess(res, {
    message: 'Company retrieved successfully',
    data: {
      company,
      membership: {
        role: req.companyContext.role,
        permissions: [...req.companyContext.permissions]
      }
    }
  });
});

export const updateCompany = asyncHandler(async (req, res) => {
  const company = await companyService.updateCompany({
    companyId: req.companyContext.companyId,
    actorUserId: req.user.id,
    updates: req.body,
    requestMeta: extractRequestMeta(req)
  });

  return sendSuccess(res, {
    message: 'Company updated successfully',
    data: { company }
  });
});

export const listMembers = asyncHandler(async (req, res) => {
  const { items, meta } = await membershipService.listCompanyMembers({
    companyId: req.companyContext.companyId,
    query: req.query
  });

  return sendSuccess(res, {
    message: 'Company members retrieved successfully',
    data: { members: items },
    meta
  });
});

export const addMember = asyncHandler(async (req, res) => {
  const member = await membershipService.addMember({
    companyId: req.companyContext.companyId,
    actorUserId: req.user.id,
    actorRole: req.companyContext.role,
    actorPlatformRole: req.user.platformRole,
    email: req.body.email,
    role: req.body.role,
    permissions: req.body.permissions,
    requestMeta: extractRequestMeta(req)
  });

  return sendCreated(res, {
    message: 'Member added to company successfully',
    data: { member }
  });
});

export const updateMember = asyncHandler(async (req, res) => {
  const member = await membershipService.updateMember({
    companyId: req.companyContext.companyId,
    memberId: req.params.memberId,
    actorUserId: req.user.id,
    actorRole: req.companyContext.role,
    actorPlatformRole: req.user.platformRole,
    updates: req.body,
    requestMeta: extractRequestMeta(req)
  });

  return sendSuccess(res, {
    message: 'Membership updated successfully',
    data: { member }
  });
});

export const removeMember = asyncHandler(async (req, res) => {
  await membershipService.removeMember({
    companyId: req.companyContext.companyId,
    memberId: req.params.memberId,
    actorUserId: req.user.id,
    actorRole: req.companyContext.role,
    actorPlatformRole: req.user.platformRole,
    requestMeta: extractRequestMeta(req)
  });

  return sendSuccess(res, {
    message: 'Member removed from company successfully',
    data: null
  });
});
