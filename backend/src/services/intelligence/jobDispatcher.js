import { registerIntelligenceExecutor } from '../../jobs/intelligence.jobs.js';
import { complianceAndCountryService } from './complianceAndCountry.service.js';
import { hsCodeIntelligenceService } from './hsCode.service.js';
import { marketIntelligenceService } from './marketIntelligence.service.js';
import { riskAssessmentService } from './risk.service.js';

export function initIntelligenceJobWorker() {
  registerIntelligenceExecutor(async ({ jobType, companyId, payload }) => {
    if (jobType === 'HS_RECOMMEND') {
      return hsCodeIntelligenceService.recommendForProduct({
        companyId,
        userId: payload.userId,
        payload: payload.body
      });
    }
    if (jobType === 'COMPLIANCE_ASSESS') {
      return complianceAndCountryService.assessCompliance({
        companyId,
        userId: payload.userId,
        payload: payload.body
      });
    }
    if (jobType === 'MARKET_RESEARCH') {
      return marketIntelligenceService.runMarketResearch({
        companyId,
        userId: payload.userId,
        payload: payload.body
      });
    }
    if (jobType === 'RISK_ASSESS') {
      return riskAssessmentService.createRiskAssessment({
        companyId,
        userId: payload.userId,
        payload: payload.body
      });
    }
    return null;
  });
}

initIntelligenceJobWorker();
