import { BaseRepository } from './base.repository.js';
import { ValidationRule } from '../models/ValidationRule.js';

class ValidationRuleRepository extends BaseRepository {
  constructor() {
    super(ValidationRule, { supportsSoftDelete: false });
  }

  async findEffectiveForCompany(companyId, { comparisonPair = null, includeDisabled = false } = {}) {
    const filter = {
      $or: [{ companyId: null }, { companyId }]
    };
    if (comparisonPair) {
      filter.comparisonPair = comparisonPair;
    }
    if (!includeDisabled) {
      filter.isEnabled = true;
    }
    return this.model.find(filter).sort({ companyId: 1, ruleVersion: -1 }).exec();
  }

  async findByRuleIdForCompany(companyId, ruleId) {
    const upper = String(ruleId).toUpperCase();
    const companySpecific = await this.model
      .findOne({ companyId, ruleId: upper })
      .sort({ ruleVersion: -1 })
      .exec();
    if (companySpecific) return companySpecific;

    return this.model
      .findOne({ companyId: null, ruleId: upper })
      .sort({ ruleVersion: -1 })
      .exec();
  }
}

export const validationRuleRepository = new ValidationRuleRepository();
