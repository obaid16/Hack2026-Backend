import { AUDIT_ACTIONS } from '../../constants/auditActions.js';
import {
  COMPLIANCE_STATUS,
  DATA_QUALITY_STATUS
} from '../../constants/intelligence.js';
import { HS_REVIEW_STATUS } from '../../constants/statuses.js';
import { countryComplianceProvider } from '../../integrations/intelligence/compliance.provider.js';
import { recordProviderUsage } from '../../integrations/intelligence/sourceRegistry.js';
import { ComplianceAssessment } from '../../models/ComplianceAssessment.js';
import { IntelligenceSource } from '../../models/IntelligenceSource.js';
import { productRepository } from '../../repositories/product.repository.js';
import { shipmentRepository } from '../../repositories/shipment.repository.js';
import { ApiError } from '../../utils/ApiError.js';
import { generateBusinessNumber } from '../../utils/numberGenerator.js';
import { parsePagination } from '../../utils/pagination.js';
import { auditService } from '../audit.service.js';

class ComplianceAndCountryService {
  async listCountries() {
    return countryComplianceProvider.listCountries();
  }

  async getCountryDetails(countryCodeOrName) {
    const res = await countryComplianceProvider.getByCountry(countryCodeOrName);
    if (!res.country) {
      throw ApiError.notFound(
        `Country intelligence profile for "${countryCodeOrName}" is unavailable (${res.status})`,
        res.status === DATA_QUALITY_STATUS.PROVIDER_UNAVAILABLE
          ? 'COMPLIANCE_PROVIDER_UNAVAILABLE'
          : 'COUNTRY_NOT_FOUND'
      );
    }
    return res;
  }

  async getCountryRequirements(countryCodeOrName) {
    const res = await countryComplianceProvider.getRequirementsByCountry(countryCodeOrName);
    if (!res.country && res.requirements.length === 0) {
      throw ApiError.notFound(
        `No compliance profile or requirements found for "${countryCodeOrName}"`,
        'COUNTRY_REQUIREMENTS_NOT_FOUND'
      );
    }
    return res;
  }

  async compareCountries(countryCodes = []) {
    const comparisons = [];
    for (const code of countryCodes) {
      const res = await countryComplianceProvider.getRequirementsByCountry(code);
      comparisons.push({
        requestedCountry: code,
        found: Boolean(res.country),
        status: res.status,
        countryProfile: res.country,
        requirementsCount: res.requirements.length,
        requirements: res.requirements
      });
    }
    return comparisons;
  }

  async assessCompliance({ companyId, userId, payload, requestMeta = {} }) {
    let product = null;
    let shipment = null;
    let hsCode = payload.hsCode || '';
    let hsCodeVerified = false;
    const missingInformation = [];
    const warnings = [];

    if (payload.productId) {
      product = await productRepository.findByIdForCompany(payload.productId, companyId);
      if (!product) throw ApiError.notFound('Product not found in this company', 'PRODUCT_NOT_FOUND');
      if (product.hsCodeReviewStatus === HS_REVIEW_STATUS.VERIFIED && product.selectedHsCode) {
        hsCode = hsCode || product.selectedHsCode;
        hsCodeVerified = true;
      } else {
        warnings.push(
          `Product "${product.productName}" HS code is not VERIFIED (${product.hsCodeReviewStatus}); HS-specific compliance rules are marked POTENTIALLY_APPLICABLE or REQUIRES_REVIEW.`
        );
      }
    }

    if (payload.shipmentId) {
      shipment = await shipmentRepository.findByIdForCompany(payload.shipmentId, companyId);
      if (!shipment) throw ApiError.notFound('Shipment not found in this company', 'SHIPMENT_NOT_FOUND');
    }

    const destCountry = payload.destinationCountry || shipment?.destinationCountry || '';
    if (!destCountry) {
      throw ApiError.unprocessable('Destination country is required', 'DESTINATION_COUNTRY_REQUIRED');
    }

    const start = Date.now();
    const lookup = await countryComplianceProvider.getRequirementsByCountry(destCountry);
    await recordProviderUsage({
      companyId,
      userId,
      module: 'COMPLIANCE_ASSESS',
      providerKey: 'COUNTRY_COMPLIANCE_PROVIDER',
      status: lookup.status,
      latencyMs: Date.now() - start
    });

    if (!hsCode) {
      missingInformation.push('Verified HS code is missing; product-specific tariff/certification checks are incomplete.');
    }

    const isOutdatedSource = [DATA_QUALITY_STATUS.STALE, DATA_QUALITY_STATUS.EXPIRED].includes(
      lookup.status
    );
    if (isOutdatedSource) {
      warnings.push(
        `Country compliance source data for ${destCountry} is ${lookup.status} and requires fresh confirmation.`
      );
    }

    const evaluated = [];
    if (!lookup.country && lookup.requirements.length === 0) {
      warnings.push(`No verified destination compliance records available for "${destCountry}".`);
      evaluated.push({
        requirementCode: 'COUNTRY_SOURCE_UNAVAILABLE',
        title: `Official compliance dataset unavailable for ${destCountry}`,
        category: 'CUSTOMS_AND_DECLARATION',
        description: 'No external regulatory feed or cached official profile is available for this destination country.',
        applicableCountry: destCountry,
        applicableHsCode: hsCode,
        verificationStatus: lookup.status,
        applicabilityStatus:
          lookup.status === DATA_QUALITY_STATUS.PROVIDER_UNAVAILABLE
            ? COMPLIANCE_STATUS.SOURCE_UNAVAILABLE
            : COMPLIANCE_STATUS.REQUIRES_REVIEW,
        recommendedAction: `Verify requirements directly via ${destCountry} national customs portal or a licensed customs broker.`
      });
    } else {
      for (const reqDoc of lookup.requirements) {
        let appStatus = COMPLIANCE_STATUS.APPLICABLE;
        const prefixes = reqDoc.hsPrefixes || [];

        if (reqDoc.expiryDate && new Date(reqDoc.expiryDate).getTime() < Date.now()) {
          appStatus = COMPLIANCE_STATUS.OUTDATED_INFORMATION;
        } else if (isOutdatedSource || reqDoc.verificationStatus === DATA_QUALITY_STATUS.STALE) {
          appStatus = COMPLIANCE_STATUS.OUTDATED_INFORMATION;
        } else if (prefixes.length > 0) {
          if (!hsCode) {
            appStatus = COMPLIANCE_STATUS.REQUIRES_REVIEW;
          } else if (prefixes.some((p) => String(hsCode).startsWith(p))) {
            appStatus = hsCodeVerified
              ? COMPLIANCE_STATUS.APPLICABLE
              : COMPLIANCE_STATUS.POTENTIALLY_APPLICABLE;
          } else {
            appStatus = COMPLIANCE_STATUS.NOT_APPLICABLE;
          }
        }

        evaluated.push({
          requirementCode: reqDoc.requirementCode,
          title: reqDoc.title,
          category: reqDoc.category,
          description: reqDoc.description,
          applicableCountry: reqDoc.countryName || destCountry,
          applicableHsCode: hsCode || '',
          applicabilityConditions: reqDoc.applicabilityConditions || [],
          requiredDocuments: reqDoc.requiredDocuments || [],
          responsibleAuthority: reqDoc.responsibleAuthority,
          officialSourceUrl: reqDoc.officialSourceUrl,
          sourcePublicationDate: reqDoc.sourcePublicationDate,
          lastVerifiedDate: reqDoc.lastVerifiedDate,
          effectiveDate: reqDoc.effectiveDate,
          expiryDate: reqDoc.expiryDate,
          verificationStatus: reqDoc.verificationStatus,
          applicabilityStatus: appStatus,
          recommendedAction:
            appStatus === COMPLIANCE_STATUS.NOT_APPLICABLE
              ? 'Not triggered by current HS prefix.'
              : `Confirm required documentation (${(reqDoc.requiredDocuments || []).join(', ') || 'see official guidance'}) with ${reqDoc.responsibleAuthority}.`
        });
      }
    }

    const assessmentNumber = await generateBusinessNumber({ companyId, prefix: 'CMP' });
    const hasReview =
      evaluated.some((r) =>
        [
          COMPLIANCE_STATUS.REQUIRES_REVIEW,
          COMPLIANCE_STATUS.SOURCE_UNAVAILABLE,
          COMPLIANCE_STATUS.OUTDATED_INFORMATION
        ].includes(r.applicabilityStatus)
      ) || missingInformation.length > 0;

    const assessment = await ComplianceAssessment.create({
      companyId,
      assessmentNumber,
      productId: product?._id || null,
      shipmentId: shipment?._id || null,
      originCountry: payload.originCountry || product?.countryOfOrigin || shipment?.originCountry || '',
      destinationCountry: lookup.country?.countryName || destCountry,
      destinationCountryCode: lookup.country?.countryCode || '',
      hsCodeUsed: hsCode,
      hsCodeVerified,
      requirements: evaluated,
      missingInformation,
      warnings,
      providerStatus: lookup.status,
      status: hasReview ? 'REQUIRES_REVIEW' : 'COMPLETED',
      requestedBy: userId
    });

    await auditService.record({
      companyId,
      userId,
      action: AUDIT_ACTIONS.COMPLIANCE_ASSESSMENT_CREATED,
      resourceType: 'ComplianceAssessment',
      resourceId: assessment._id,
      metadata: {
        ...requestMeta,
        assessmentNumber,
        destinationCountry: assessment.destinationCountry,
        providerStatus: lookup.status
      }
    });

    return assessment;
  }

  async listAssessments({ companyId, query }) {
    const { page, limit } = parsePagination(query);
    const filter = { companyId };
    if (query.destinationCountry) filter.destinationCountry = new RegExp(query.destinationCountry, 'i');
    if (query.status) filter.status = query.status;

    const skip = (page - 1) * limit;
    const [items, total] = await Promise.all([
      ComplianceAssessment.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).exec(),
      ComplianceAssessment.countDocuments(filter).exec()
    ]);

    return {
      items,
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 }
    };
  }

  async getAssessmentById({ companyId, assessmentId }) {
    const doc = await ComplianceAssessment.findOne({ _id: assessmentId, companyId }).exec();
    if (!doc) throw ApiError.notFound('Compliance assessment not found', 'COMPLIANCE_ASSESSMENT_NOT_FOUND');
    return doc;
  }

  async listSources() {
    return IntelligenceSource.find().sort({ module: 1, sourceName: 1 }).lean().exec();
  }
}

export const complianceAndCountryService = new ComplianceAndCountryService();
