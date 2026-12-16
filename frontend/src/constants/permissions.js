export const COMPANY_ROLES = {
  COMPANY_OWNER: 'COMPANY_OWNER',
  COMPANY_ADMIN: 'COMPANY_ADMIN',
  EXPORTER_OPERATOR: 'EXPORTER_OPERATOR',
  DOCUMENTATION_EXECUTIVE: 'DOCUMENTATION_EXECUTIVE',
  REVIEWER_APPROVER: 'REVIEWER_APPROVER',
};

export const ROLE_LABELS = {
  COMPANY_OWNER: 'Company Owner',
  COMPANY_ADMIN: 'Company Admin',
  EXPORTER_OPERATOR: 'Exporter / Operator',
  DOCUMENTATION_EXECUTIVE: 'Documentation Executive',
  REVIEWER_APPROVER: 'Reviewer / Approver',
  PLATFORM_SUPER_ADMIN: 'Platform Super Admin',
};

export const PERMISSIONS = {
  COMPANY_READ: 'company:read',
  COMPANY_UPDATE: 'company:update',
  MEMBERS_READ: 'members:read',
  MEMBERS_MANAGE: 'members:manage',

  BUYERS_READ: 'buyers:read',
  BUYERS_WRITE: 'buyers:write',
  BUYERS_DELETE: 'buyers:delete',

  SUPPLIERS_READ: 'suppliers:read',
  SUPPLIERS_WRITE: 'suppliers:write',
  SUPPLIERS_DELETE: 'suppliers:delete',

  PRODUCTS_READ: 'products:read',
  PRODUCTS_WRITE: 'products:write',
  PRODUCTS_DELETE: 'products:delete',

  ENQUIRIES_READ: 'enquiries:read',
  ENQUIRIES_WRITE: 'enquiries:write',
  ENQUIRIES_DELETE: 'enquiries:delete',
  ENQUIRIES_ASSIGN: 'enquiries:assign',
  ENQUIRIES_CONVERT: 'enquiries:convert',

  QUOTATIONS_READ: 'quotations:read',
  QUOTATIONS_WRITE: 'quotations:write',
  QUOTATIONS_DELETE: 'quotations:delete',
  QUOTATIONS_APPROVE: 'quotations:approve',
  QUOTATIONS_CONVERT: 'quotations:convert',
  QUOTATIONS_VIEW_FINANCIAL: 'quotations:view_financial',

  ORDERS_READ: 'orders:read',
  ORDERS_WRITE: 'orders:write',
  ORDERS_DELETE: 'orders:delete',
  ORDERS_CONFIRM: 'orders:confirm',
  ORDERS_VIEW_FINANCIAL: 'orders:view_financial',

  SHIPMENTS_READ: 'shipments:read',
  SHIPMENTS_WRITE: 'shipments:write',
  SHIPMENTS_DELETE: 'shipments:delete',

  DOCUMENTS_READ: 'documents:read',
  DOCUMENTS_WRITE: 'documents:write',
  DOCUMENTS_VIEW: 'documents:view',
  DOCUMENTS_UPLOAD: 'documents:upload',
  DOCUMENTS_UPDATE: 'documents:update',
  DOCUMENTS_DELETE: 'documents:delete',
  DOCUMENTS_DOWNLOAD: 'documents:download',
  DOCUMENTS_ARCHIVE: 'documents:archive',
  DOCUMENTS_MANAGE_VERSIONS: 'documents:manage_versions',
  DOCUMENTS_GENERATE: 'documents:generate',
  DOCUMENTS_VERIFY: 'documents:verify',
  DOCUMENTS_APPROVE: 'documents:approve',

  AI_ASSIST: 'ai:assist',
  AI_PROCESS_DOCUMENT: 'ai:process',
  AI_READ_PROCESSING: 'ai:read',
  AI_REVIEW_EXTRACTION: 'ai:review',
  AI_APPROVE_EXTRACTION: 'ai:approve',

  DOCUMENT_GENERATION_VIEW: 'document_generation:view',
  DOCUMENT_GENERATION_CREATE: 'document_generation:create',
  DOCUMENT_GENERATION_UPDATE: 'document_generation:update',
  DOCUMENT_GENERATION_APPROVE: 'document_generation:approve',
  DOCUMENT_GENERATION_DOWNLOAD: 'document_generation:download',
  DOCUMENT_GENERATION_ARCHIVE: 'document_generation:archive',

  VALIDATIONS_VIEW: 'validations:view',
  VALIDATIONS_CREATE: 'validations:create',
  VALIDATIONS_CANCEL: 'validations:cancel',
  VALIDATIONS_RESOLVE: 'validations:resolve',
  VALIDATIONS_ACCEPT_DIFFERENCE: 'validations:accept_difference',
  VALIDATIONS_WAIVE: 'validations:waive',
  VALIDATION_RULES_VIEW: 'validation_rules:view',
  VALIDATION_RULES_MANAGE: 'validation_rules:manage',
  VALIDATION_REPORTS_DOWNLOAD: 'validation_reports:download',

  INTELLIGENCE_HS_VIEW: 'intelligence:hs:view',
  INTELLIGENCE_HS_RECOMMEND: 'intelligence:hs:recommend',
  INTELLIGENCE_HS_REVIEW: 'intelligence:hs:review',
  INTELLIGENCE_COMPLIANCE_VIEW: 'intelligence:compliance:view',
  INTELLIGENCE_COMPLIANCE_ASSESS: 'intelligence:compliance:assess',
  INTELLIGENCE_COST_VIEW: 'intelligence:cost:view',
  INTELLIGENCE_COST_CREATE: 'intelligence:cost:create',
  INTELLIGENCE_COST_UPDATE: 'intelligence:cost:update',
  INTELLIGENCE_MARKET_VIEW: 'intelligence:market:view',
  INTELLIGENCE_MARKET_RESEARCH: 'intelligence:market:research',
  INTELLIGENCE_RISK_VIEW: 'intelligence:risk:view',
  INTELLIGENCE_RISK_CREATE: 'intelligence:risk:create',
  INTELLIGENCE_RISK_RESOLVE: 'intelligence:risk:resolve',
  INTELLIGENCE_ASSISTANT_USE: 'intelligence:assistant:use',

  EMAIL_CONNECTION_VIEW: 'email:connection:view',
  EMAIL_CONNECTION_MANAGE: 'email:connection:manage',
  EMAIL_MESSAGES_VIEW: 'email:messages:view',
  EMAIL_MESSAGES_LINK: 'email:messages:link',
  COMMUNICATION_VIEW: 'communication:view',
  COMMUNICATION_SEND: 'communication:send',
  COMMUNICATION_TEMPLATE_MANAGE: 'communication:template:manage',
  SHIPMENT_TRACKING_VIEW: 'shipment_tracking:view',
  SHIPMENT_TRACKING_MANAGE: 'shipment_tracking:manage',
  NOTIFICATIONS_VIEW: 'notifications:view',
  NOTIFICATIONS_MANAGE: 'notifications:manage',
  AUTOMATION_VIEW: 'automation:view',
  AUTOMATION_CREATE: 'automation:create',
  AUTOMATION_UPDATE: 'automation:update',
  AUTOMATION_EXECUTE: 'automation:execute',
  AUTOMATION_MANAGE: 'automation:manage',
  WEBHOOK_VIEW: 'webhook:view',
  WEBHOOK_MANAGE: 'webhook:manage',
  INTEGRATIONS_VIEW: 'integrations:view',
  INTEGRATIONS_MANAGE: 'integrations:manage',
  AUDIT_READ: 'audit:read',
};

export function hasPermission(userPermissions = [], required) {
  if (!required) return true;
  if (!Array.isArray(userPermissions)) return false;
  if (userPermissions.includes('*')) return true;
  if (Array.isArray(required)) {
    return required.some((perm) => userPermissions.includes(perm));
  }
  return userPermissions.includes(required);
}

export function hasAnyPermission(userPermissions = [], requiredList = []) {
  if (!Array.isArray(requiredList) || requiredList.length === 0) return true;
  return requiredList.some((perm) => hasPermission(userPermissions, perm));
}
