import { Router } from 'express';
import { PERMISSIONS } from '../constants/roles.js';
import {
  acceptRiskFinding,
  analyzeDocuments,
  assessCompliance,
  checkExportCompliance,
  compareCountriesCompliance,
  createCostEstimate,
  createMarketResearch,
  createRiskAssessment,
  decideDocumentAnalysisCorrection,
  deleteAssistantConversation,
  generateExportInsights,
  getAssistantConversation,
  getComplianceAssessment,
  getCostEstimate,
  getCountryProfile,
  getCountryRequirements,
  getDocumentAnalysis,
  getExchangeRates,
  getHsRecommendation,
  getMarketReport,
  getRiskAssessment,
  listAssistantConversations,
  listComplianceAssessments,
  listComplianceRequirements,
  listComplianceSources,
  listCostEstimates,
  listCountries,
  listDocumentAnalyses,
  listHsRecommendations,
  listMarketReports,
  listRiskAssessments,
  listRiskFindings,
  queryAssistant,
  recalculateCostEstimate,
  recommendHsCodes,
  regenerateAssistantResponse,
  renameAssistantConversation,
  reopenRiskFinding,
  resolveRiskFinding,
  reviewHsRecommendation,
  searchHsReferences,
  suggestHsCodes,
  updateCostEstimate
} from '../controllers/intelligence.controller.js';
import { authenticate } from '../middleware/authenticate.js';
import { requirePermissions } from '../middleware/authorize.js';
import { aiRateLimiter } from '../middleware/rateLimiter.js';
import { resolveTenantContext } from '../middleware/tenantContext.js';
import { validate } from '../middleware/validate.js';
import {
  analyzeDocumentsSchema,
  assistantQuerySchema,
  compareCountriesSchema,
  complianceAssessSchema,
  complianceCheckSchema,
  complianceListSchema,
  countryCodeParamSchema,
  countryRequirementsQuerySchema,
  createCostEstimateSchema,
  createRiskAssessmentSchema,
  decideAnalysisCorrectionSchema,
  exchangeRatesQuerySchema,
  exportInsightsSchema,
  hsListRecommendationsSchema,
  hsRecommendSchema,
  hsReferenceSearchSchema,
  hsReviewSchema,
  hsSuggestSchema,
  idParamSchema,
  listCostEstimatesSchema,
  listDocumentAnalysesSchema,
  listMarketReportsSchema,
  listRiskAssessmentsSchema,
  listRiskFindingsSchema,
  marketResearchSchema,
  recalculateCostEstimateSchema,
  renameAssistantConversationSchema,
  resolveRiskFindingSchema,
  updateCostEstimateSchema
} from '../validators/intelligence.validator.js';

const router = Router();

router.use(authenticate);
router.use(resolveTenantContext({ source: 'header', optionalForSuperAdmin: false }));

// ── Module 1: HS Code Recommendation Assistant ──────────────────────────────
router.post('/hs-codes/recommend', requirePermissions(PERMISSIONS.INTELLIGENCE_HS_RECOMMEND), validate(hsRecommendSchema), recommendHsCodes);
router.post('/hs-code/suggest', aiRateLimiter, requirePermissions(PERMISSIONS.INTELLIGENCE_HS_RECOMMEND), validate(hsSuggestSchema), suggestHsCodes);
router.get('/hs-codes/recommendations', requirePermissions(PERMISSIONS.INTELLIGENCE_HS_VIEW), validate(hsListRecommendationsSchema), listHsRecommendations);
router.get('/hs-codes/recommendations/:id', requirePermissions(PERMISSIONS.INTELLIGENCE_HS_VIEW), validate(idParamSchema), getHsRecommendation);
router.post('/hs-codes/recommendations/:id/review', requirePermissions(PERMISSIONS.INTELLIGENCE_HS_REVIEW), validate(hsReviewSchema), reviewHsRecommendation);
router.get('/hs-codes/reference/search', requirePermissions(PERMISSIONS.INTELLIGENCE_HS_VIEW), validate(hsReferenceSearchSchema), searchHsReferences);

// ── Module 2: Export Compliance Intelligence ────────────────────────────────
router.post('/compliance/assess', requirePermissions(PERMISSIONS.INTELLIGENCE_COMPLIANCE_ASSESS), validate(complianceAssessSchema), assessCompliance);
router.post('/compliance/check', aiRateLimiter, requirePermissions(PERMISSIONS.INTELLIGENCE_COMPLIANCE_ASSESS), validate(complianceCheckSchema), checkExportCompliance);
router.get('/compliance/assessments', requirePermissions(PERMISSIONS.INTELLIGENCE_COMPLIANCE_VIEW), validate(complianceListSchema), listComplianceAssessments);
router.get('/compliance/assessments/:id', requirePermissions(PERMISSIONS.INTELLIGENCE_COMPLIANCE_VIEW), validate(idParamSchema), getComplianceAssessment);
router.get('/compliance/requirements', requirePermissions(PERMISSIONS.INTELLIGENCE_COMPLIANCE_VIEW), validate(countryRequirementsQuerySchema), listComplianceRequirements);
router.get('/compliance/sources', requirePermissions(PERMISSIONS.INTELLIGENCE_COMPLIANCE_VIEW), listComplianceSources);

// ── Module 3: Destination Country Requirements ──────────────────────────────
router.get('/countries', requirePermissions(PERMISSIONS.INTELLIGENCE_COMPLIANCE_VIEW), listCountries);
router.get('/countries/:countryCode', requirePermissions(PERMISSIONS.INTELLIGENCE_COMPLIANCE_VIEW), validate(countryCodeParamSchema), getCountryProfile);
router.get('/countries/:countryCode/requirements', requirePermissions(PERMISSIONS.INTELLIGENCE_COMPLIANCE_VIEW), validate(countryCodeParamSchema), getCountryRequirements);
router.post('/countries/compare', requirePermissions(PERMISSIONS.INTELLIGENCE_COMPLIANCE_VIEW), validate(compareCountriesSchema), compareCountriesCompliance);

// ── Module 4: Export Costing & Landed Cost Calculator ───────────────────────
router.post('/cost-estimates', requirePermissions(PERMISSIONS.INTELLIGENCE_COST_CREATE), validate(createCostEstimateSchema), createCostEstimate);
router.get('/cost-estimates', requirePermissions(PERMISSIONS.INTELLIGENCE_COST_VIEW), validate(listCostEstimatesSchema), listCostEstimates);
router.get('/cost-estimates/:id', requirePermissions(PERMISSIONS.INTELLIGENCE_COST_VIEW), validate(idParamSchema), getCostEstimate);
router.patch('/cost-estimates/:id', requirePermissions(PERMISSIONS.INTELLIGENCE_COST_UPDATE), validate(updateCostEstimateSchema), updateCostEstimate);
router.post('/cost-estimates/:id/recalculate', requirePermissions(PERMISSIONS.INTELLIGENCE_COST_UPDATE), validate(recalculateCostEstimateSchema), recalculateCostEstimate);
router.get('/exchange-rates', requirePermissions(PERMISSIONS.INTELLIGENCE_COST_VIEW), validate(exchangeRatesQuerySchema), getExchangeRates);

// ── Module 5: International Market Intelligence ─────────────────────────────
router.post('/market-research', requirePermissions(PERMISSIONS.INTELLIGENCE_MARKET_RESEARCH), validate(marketResearchSchema), createMarketResearch);
router.get('/market-research', requirePermissions(PERMISSIONS.INTELLIGENCE_MARKET_VIEW), validate(listMarketReportsSchema), listMarketReports);
router.get('/market-research/:id', requirePermissions(PERMISSIONS.INTELLIGENCE_MARKET_VIEW), validate(idParamSchema), getMarketReport);
router.post('/market-research/compare-countries', requirePermissions(PERMISSIONS.INTELLIGENCE_MARKET_RESEARCH), validate(marketResearchSchema), createMarketResearch);

// ── Module 6: Export Risk Assessment ────────────────────────────────────────
router.post('/risk-assessments', requirePermissions(PERMISSIONS.INTELLIGENCE_RISK_CREATE), validate(createRiskAssessmentSchema), createRiskAssessment);
router.get('/risk-assessments', requirePermissions(PERMISSIONS.INTELLIGENCE_RISK_VIEW), validate(listRiskAssessmentsSchema), listRiskAssessments);
router.get('/risk-assessments/:id', requirePermissions(PERMISSIONS.INTELLIGENCE_RISK_VIEW), validate(idParamSchema), getRiskAssessment);
router.get('/risk-assessments/:id/findings', requirePermissions(PERMISSIONS.INTELLIGENCE_RISK_VIEW), validate(listRiskFindingsSchema), listRiskFindings);
router.post('/risk-findings/:id/resolve', requirePermissions(PERMISSIONS.INTELLIGENCE_RISK_RESOLVE), validate(resolveRiskFindingSchema), resolveRiskFinding);
router.post('/risk-findings/:id/accept', requirePermissions(PERMISSIONS.INTELLIGENCE_RISK_RESOLVE), validate(resolveRiskFindingSchema), acceptRiskFinding);
router.post('/risk-findings/:id/reopen', requirePermissions(PERMISSIONS.INTELLIGENCE_RISK_RESOLVE), validate(resolveRiskFindingSchema), reopenRiskFinding);

// ── Module 7: AI Export Intelligence Assistant ──────────────────────────────
router.post('/assistant/query', aiRateLimiter, requirePermissions(PERMISSIONS.INTELLIGENCE_ASSISTANT_USE), validate(assistantQuerySchema), queryAssistant);
router.post('/assistant/conversations/:id/regenerate', aiRateLimiter, requirePermissions(PERMISSIONS.INTELLIGENCE_ASSISTANT_USE), validate(idParamSchema), regenerateAssistantResponse);
router.get('/assistant/conversations', requirePermissions(PERMISSIONS.INTELLIGENCE_ASSISTANT_USE), listAssistantConversations);
router.get('/assistant/conversations/:id', requirePermissions(PERMISSIONS.INTELLIGENCE_ASSISTANT_USE), validate(idParamSchema), getAssistantConversation);
router.patch('/assistant/conversations/:id', requirePermissions(PERMISSIONS.INTELLIGENCE_ASSISTANT_USE), validate(renameAssistantConversationSchema), renameAssistantConversation);
router.delete('/assistant/conversations/:id', requirePermissions(PERMISSIONS.INTELLIGENCE_ASSISTANT_USE), validate(idParamSchema), deleteAssistantConversation);

// ── Document Analyzer (Phase 5) ─────────────────────────────────────────────
router.post('/documents/analyze', aiRateLimiter, requirePermissions(PERMISSIONS.AI_PROCESS_DOCUMENT), validate(analyzeDocumentsSchema), analyzeDocuments);
router.get('/documents/analyses', requirePermissions(PERMISSIONS.AI_READ_PROCESSING), validate(listDocumentAnalysesSchema), listDocumentAnalyses);
router.get('/documents/analyses/:id', requirePermissions(PERMISSIONS.AI_READ_PROCESSING), validate(idParamSchema), getDocumentAnalysis);
router.post('/documents/analyses/:id/corrections/:correctionId/decision', requirePermissions(PERMISSIONS.AI_APPROVE_EXTRACTION), validate(decideAnalysisCorrectionSchema), decideDocumentAnalysisCorrection);

// ── AI Export Insights (Phase 8) ────────────────────────────────────────────
router.post('/insights', aiRateLimiter, requirePermissions(PERMISSIONS.INTELLIGENCE_MARKET_VIEW), validate(exportInsightsSchema), generateExportInsights);

export default router;
