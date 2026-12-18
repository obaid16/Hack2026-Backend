import '../services/intelligence/jobDispatcher.js';
import { exportAssistantService } from '../services/intelligence/assistant.service.js';
import { complianceAndCountryService } from '../services/intelligence/complianceAndCountry.service.js';
import { documentAnalyzerService } from '../services/intelligence/documentAnalyzer.service.js';
import { exportInsightsService } from '../services/intelligence/exportInsights.service.js';
import { costingService } from '../services/intelligence/costing.service.js';
import { hsCodeIntelligenceService } from '../services/intelligence/hsCode.service.js';
import { marketIntelligenceService } from '../services/intelligence/marketIntelligence.service.js';
import { riskAssessmentService } from '../services/intelligence/risk.service.js';
import { sendCreated, sendSuccess } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { extractRequestMeta } from '../utils/requestMeta.js';

// HS Code
export const recommendHsCodes = asyncHandler(async (req, res) => {
  const recommendation = await hsCodeIntelligenceService.recommendForProduct({
    companyId: req.companyContext.companyId,
    userId: req.user.id,
    payload: req.body,
    requestMeta: extractRequestMeta(req)
  });
  return sendCreated(res, { message: 'HS code recommendations generated (pending human review)', data: { recommendation } });
});

export const suggestHsCodes = asyncHandler(async (req, res) => {
  const suggestion = await hsCodeIntelligenceService.suggestHsCodes({
    companyId: req.companyContext.companyId,
    userId: req.user.id,
    payload: req.body,
    requestMeta: extractRequestMeta(req)
  });
  return sendCreated(res, {
    message: 'HS classification analysis generated (advisory only; requires human confirmation)',
    data: suggestion
  });
});

export const listHsRecommendations = asyncHandler(async (req, res) => {
  const { items, meta } = await hsCodeIntelligenceService.listRecommendations({
    companyId: req.companyContext.companyId,
    query: req.query
  });
  return sendSuccess(res, { message: 'HS code recommendations retrieved', data: { recommendations: items }, meta });
});

export const getHsRecommendation = asyncHandler(async (req, res) => {
  const recommendation = await hsCodeIntelligenceService.getRecommendationById({
    companyId: req.companyContext.companyId,
    recommendationId: req.params.id
  });
  return sendSuccess(res, { message: 'HS code recommendation retrieved', data: { recommendation } });
});

export const reviewHsRecommendation = asyncHandler(async (req, res) => {
  const result = await hsCodeIntelligenceService.reviewRecommendation({
    companyId: req.companyContext.companyId,
    recommendationId: req.params.id,
    userId: req.user.id,
    payload: req.body,
    requestMeta: extractRequestMeta(req)
  });
  return sendSuccess(res, { message: 'HS code classification review recorded', data: result });
});

export const searchHsReferences = asyncHandler(async (req, res) => {
  const data = await hsCodeIntelligenceService.searchReferences({
    companyId: req.companyContext.companyId,
    userId: req.user.id,
    query: req.query.q,
    jurisdiction: req.query.jurisdiction
  });
  return sendSuccess(res, { message: 'HS classification references retrieved', data });
});

// Compliance & Country Intelligence
export const assessCompliance = asyncHandler(async (req, res) => {
  const assessment = await complianceAndCountryService.assessCompliance({
    companyId: req.companyContext.companyId,
    userId: req.user.id,
    payload: req.body,
    requestMeta: extractRequestMeta(req)
  });
  return sendCreated(res, { message: 'Compliance assessment completed', data: { assessment } });
});

export const checkExportCompliance = asyncHandler(async (req, res) => {
  const assessment = await complianceAndCountryService.checkExportCompliance({
    companyId: req.companyContext.companyId,
    userId: req.user.id,
    payload: req.body,
    requestMeta: extractRequestMeta(req)
  });
  return sendCreated(res, {
    message: 'Intelligent export compliance check completed',
    data: assessment
  });
});

export const listComplianceAssessments = asyncHandler(async (req, res) => {
  const { items, meta } = await complianceAndCountryService.listAssessments({
    companyId: req.companyContext.companyId,
    query: req.query
  });
  return sendSuccess(res, { message: 'Compliance assessments retrieved', data: { assessments: items }, meta });
});

export const getComplianceAssessment = asyncHandler(async (req, res) => {
  const assessment = await complianceAndCountryService.getAssessmentById({
    companyId: req.companyContext.companyId,
    assessmentId: req.params.id
  });
  return sendSuccess(res, { message: 'Compliance assessment retrieved', data: { assessment } });
});

export const listComplianceRequirements = asyncHandler(async (req, res) => {
  const data = await complianceAndCountryService.getCountryRequirements(req.query.country);
  return sendSuccess(res, { message: 'Compliance requirements retrieved', data });
});

export const listComplianceSources = asyncHandler(async (_req, res) => {
  const sources = await complianceAndCountryService.listSources();
  return sendSuccess(res, { message: 'Intelligence sources retrieved', data: { sources } });
});

export const listCountries = asyncHandler(async (_req, res) => {
  const countries = await complianceAndCountryService.listCountries();
  return sendSuccess(res, { message: 'Country profiles retrieved', data: { countries } });
});

export const getCountryProfile = asyncHandler(async (req, res) => {
  const data = await complianceAndCountryService.getCountryDetails(req.params.countryCode);
  return sendSuccess(res, { message: 'Country profile retrieved', data });
});

export const getCountryRequirements = asyncHandler(async (req, res) => {
  const data = await complianceAndCountryService.getCountryRequirements(req.params.countryCode);
  return sendSuccess(res, { message: 'Destination country requirements retrieved', data });
});

export const compareCountriesCompliance = asyncHandler(async (req, res) => {
  const comparisons = await complianceAndCountryService.compareCountries(req.body.countryCodes);
  return sendSuccess(res, { message: 'Country requirements comparison completed', data: { comparisons } });
});

// Costing & FX
export const createCostEstimate = asyncHandler(async (req, res) => {
  const estimate = await costingService.createCostEstimate({
    companyId: req.companyContext.companyId,
    userId: req.user.id,
    payload: req.body,
    requestMeta: extractRequestMeta(req)
  });
  return sendCreated(res, { message: 'Export cost estimate calculated', data: { estimate } });
});

export const listCostEstimates = asyncHandler(async (req, res) => {
  const { items, meta } = await costingService.listCostEstimates({
    companyId: req.companyContext.companyId,
    query: req.query
  });
  return sendSuccess(res, { message: 'Export cost estimates retrieved', data: { estimates: items }, meta });
});

export const getCostEstimate = asyncHandler(async (req, res) => {
  const estimate = await costingService.getCostEstimateById({
    companyId: req.companyContext.companyId,
    estimateId: req.params.id
  });
  return sendSuccess(res, { message: 'Export cost estimate retrieved', data: { estimate } });
});

export const updateCostEstimate = asyncHandler(async (req, res) => {
  const estimate = await costingService.updateCostEstimate({
    companyId: req.companyContext.companyId,
    estimateId: req.params.id,
    userId: req.user.id,
    payload: req.body,
    requestMeta: extractRequestMeta(req)
  });
  return sendSuccess(res, { message: 'New export cost estimate version calculated', data: { estimate } });
});

export const recalculateCostEstimate = asyncHandler(async (req, res) => {
  const estimate = await costingService.recalculateCostEstimate({
    companyId: req.companyContext.companyId,
    estimateId: req.params.id,
    userId: req.user.id,
    payload: req.body,
    requestMeta: extractRequestMeta(req)
  });
  return sendSuccess(res, { message: 'Export cost estimate recalculated cleanly', data: { estimate } });
});

export const getExchangeRates = asyncHandler(async (req, res) => {
  const data = await costingService.getExchangeRates({
    companyId: req.companyContext.companyId,
    baseCurrency: req.query.baseCurrency,
    targetCurrency: req.query.targetCurrency
  });
  return sendSuccess(res, { message: 'Exchange rate lookup completed', data });
});

// Market Intelligence
export const createMarketResearch = asyncHandler(async (req, res) => {
  const report = await marketIntelligenceService.runMarketResearch({
    companyId: req.companyContext.companyId,
    userId: req.user.id,
    payload: req.body,
    requestMeta: extractRequestMeta(req)
  });
  return sendCreated(res, { message: 'Market research report created', data: { report } });
});

export const listMarketReports = asyncHandler(async (req, res) => {
  const { items, meta } = await marketIntelligenceService.listReports({
    companyId: req.companyContext.companyId,
    query: req.query
  });
  return sendSuccess(res, { message: 'Market intelligence reports retrieved', data: { reports: items }, meta });
});

export const getMarketReport = asyncHandler(async (req, res) => {
  const report = await marketIntelligenceService.getReportById({
    companyId: req.companyContext.companyId,
    reportId: req.params.id
  });
  return sendSuccess(res, { message: 'Market intelligence report retrieved', data: { report } });
});

// Risk Assessment
export const createRiskAssessment = asyncHandler(async (req, res) => {
  const assessment = await riskAssessmentService.createRiskAssessment({
    companyId: req.companyContext.companyId,
    userId: req.user.id,
    payload: req.body,
    requestMeta: extractRequestMeta(req)
  });
  return sendCreated(res, { message: 'Export risk assessment completed', data: { assessment } });
});

export const listRiskAssessments = asyncHandler(async (req, res) => {
  const { items, meta } = await riskAssessmentService.listAssessments({
    companyId: req.companyContext.companyId,
    query: req.query
  });
  return sendSuccess(res, { message: 'Risk assessments retrieved', data: { assessments: items }, meta });
});

export const getRiskAssessment = asyncHandler(async (req, res) => {
  const assessment = await riskAssessmentService.getAssessmentById({
    companyId: req.companyContext.companyId,
    assessmentId: req.params.id
  });
  return sendSuccess(res, { message: 'Risk assessment retrieved', data: { assessment } });
});

export const listRiskFindings = asyncHandler(async (req, res) => {
  const { items, meta } = await riskAssessmentService.listFindings({
    companyId: req.companyContext.companyId,
    assessmentId: req.params.id,
    query: req.query
  });
  return sendSuccess(res, { message: 'Risk findings retrieved', data: { findings: items }, meta });
});

export const resolveRiskFinding = asyncHandler(async (req, res) => {
  const finding = await riskAssessmentService.resolveFinding({
    companyId: req.companyContext.companyId,
    findingId: req.params.id,
    userId: req.user.id,
    reason: req.body.reason,
    requestMeta: extractRequestMeta(req)
  });
  return sendSuccess(res, { message: 'Risk finding resolved', data: { finding } });
});

export const acceptRiskFinding = asyncHandler(async (req, res) => {
  const finding = await riskAssessmentService.acceptFinding({
    companyId: req.companyContext.companyId,
    findingId: req.params.id,
    userId: req.user.id,
    reason: req.body.reason,
    requestMeta: extractRequestMeta(req)
  });
  return sendSuccess(res, { message: 'Risk finding accepted', data: { finding } });
});

export const reopenRiskFinding = asyncHandler(async (req, res) => {
  const finding = await riskAssessmentService.reopenFinding({
    companyId: req.companyContext.companyId,
    findingId: req.params.id,
    userId: req.user.id,
    reason: req.body.reason,
    requestMeta: extractRequestMeta(req)
  });
  return sendSuccess(res, { message: 'Risk finding reopened', data: { finding } });
});

// AI Export Assistant
export const queryAssistant = asyncHandler(async (req, res) => {
  const response = await exportAssistantService.queryAssistant({
    companyId: req.companyContext.companyId,
    userId: req.user.id,
    payload: req.body,
    requestMeta: extractRequestMeta(req)
  });
  return sendSuccess(res, { message: 'Assistant response generated', data: response });
});

export const listAssistantConversations = asyncHandler(async (req, res) => {
  const { items, meta } = await exportAssistantService.listConversations({
    companyId: req.companyContext.companyId,
    userId: req.user.id,
    query: req.query
  });
  return sendSuccess(res, { message: 'Assistant conversations retrieved', data: { conversations: items }, meta });
});

export const getAssistantConversation = asyncHandler(async (req, res) => {
  const conversation = await exportAssistantService.getConversationById({
    companyId: req.companyContext.companyId,
    userId: req.user.id,
    conversationId: req.params.id
  });
  return sendSuccess(res, { message: 'Assistant conversation retrieved', data: { conversation } });
});

export const renameAssistantConversation = asyncHandler(async (req, res) => {
  const conversation = await exportAssistantService.renameConversation({
    companyId: req.companyContext.companyId,
    userId: req.user.id,
    conversationId: req.params.id,
    title: req.body.title,
    requestMeta: extractRequestMeta(req)
  });
  return sendSuccess(res, { message: 'Assistant conversation renamed', data: { conversation } });
});

export const deleteAssistantConversation = asyncHandler(async (req, res) => {
  const result = await exportAssistantService.deleteConversation({
    companyId: req.companyContext.companyId,
    userId: req.user.id,
    conversationId: req.params.id,
    requestMeta: extractRequestMeta(req)
  });
  return sendSuccess(res, { message: 'Assistant conversation deleted', data: result });
});

export const regenerateAssistantResponse = asyncHandler(async (req, res) => {
  const response = await exportAssistantService.regenerateLastResponse({
    companyId: req.companyContext.companyId,
    userId: req.user.id,
    conversationId: req.params.id,
    requestMeta: extractRequestMeta(req)
  });
  return sendSuccess(res, { message: 'Assistant response regenerated', data: response });
});

// Document Analyzer (Phase 5)
export const analyzeDocuments = asyncHandler(async (req, res) => {
  const analysis = await documentAnalyzerService.analyzeDocuments({
    companyId: req.companyContext.companyId,
    userId: req.user.id,
    payload: req.body,
    requestMeta: extractRequestMeta(req)
  });
  return sendSuccess(res, {
    statusCode: 201,
    message: 'Document analysis completed',
    data: analysis
  });
});

export const listDocumentAnalyses = asyncHandler(async (req, res) => {
  const { items, meta } = await documentAnalyzerService.listAnalyses({
    companyId: req.companyContext.companyId,
    query: req.query
  });
  return sendSuccess(res, {
    message: 'Document analyses retrieved',
    data: { analyses: items },
    meta
  });
});

export const getDocumentAnalysis = asyncHandler(async (req, res) => {
  const analysis = await documentAnalyzerService.getAnalysisById({
    companyId: req.companyContext.companyId,
    analysisId: req.params.id
  });
  return sendSuccess(res, {
    message: 'Document analysis retrieved',
    data: { analysis }
  });
});

export const decideDocumentAnalysisCorrection = asyncHandler(async (req, res) => {
  const result = await documentAnalyzerService.decideCorrection({
    companyId: req.companyContext.companyId,
    analysisId: req.params.id,
    correctionId: req.params.correctionId,
    userId: req.user.id,
    decision: req.body.decision,
    note: req.body.note,
    requestMeta: extractRequestMeta(req)
  });
  return sendSuccess(res, {
    message: `Recommended correction ${req.body.decision.toLowerCase()}`,
    data: result
  });
});

// AI Export Insights (Phase 8)
export const generateExportInsights = asyncHandler(async (req, res) => {
  const insights = await exportInsightsService.generateInsights({
    companyId: req.companyContext.companyId,
    userId: req.user.id,
    payload: req.body || {},
    requestMeta: extractRequestMeta(req)
  });
  return sendSuccess(res, {
    message: 'AI export insights generated',
    data: insights
  });
});
