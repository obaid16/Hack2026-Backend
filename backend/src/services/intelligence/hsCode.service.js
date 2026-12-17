import { AUDIT_ACTIONS } from '../../constants/auditActions.js';
import { HS_CANDIDATE_REVIEW_STATUS } from '../../constants/intelligence.js';
import { HS_REVIEW_STATUS } from '../../constants/statuses.js';
import { getAiServiceClient } from '../../integrations/ai/aiService.client.js';
import { hsCodeProvider } from '../../integrations/intelligence/hsCode.provider.js';
import { recordProviderUsage } from '../../integrations/intelligence/sourceRegistry.js';
import { HSCodeRecommendation } from '../../models/HSCodeRecommendation.js';
import { HSCodeReview } from '../../models/HSCodeReview.js';
import { productRepository } from '../../repositories/product.repository.js';
import { ApiError } from '../../utils/ApiError.js';
import { generateBusinessNumber } from '../../utils/numberGenerator.js';
import { parsePagination } from '../../utils/pagination.js';
import { auditService } from '../audit.service.js';
import { staleValidationService } from '../validation/staleValidation.service.js';

class HSCodeIntelligenceService {
  async searchReferences({ companyId, userId, query, jurisdiction }) {
    const start = Date.now();
    const res = await hsCodeProvider.search({ query, jurisdiction, limit: 15 });
    await recordProviderUsage({
      companyId,
      userId,
      module: 'HS_CODE_SEARCH',
      providerKey: hsCodeProvider.getMetadata().providerKey,
      status: res.providerStatus,
      latencyMs: Date.now() - start
    });
    return res;
  }

  async recommendForProduct({ companyId, userId, payload, requestMeta = {} }) {
    const product = await productRepository.findByIdForCompany(payload.productId, companyId);
    if (!product) {
      throw ApiError.notFound('Product not found in this company', 'PRODUCT_NOT_FOUND');
    }

    const searchQuery = [
      product.productName,
      product.description,
      product.material,
      product.category,
      product.intendedUse
    ]
      .filter(Boolean)
      .join(' ');

    const start = Date.now();
    const refLookup = await hsCodeProvider.search({
      query: searchQuery,
      jurisdiction: null,
      limit: 8
    });

    await recordProviderUsage({
      companyId,
      userId,
      module: 'HS_CODE_RECOMMEND',
      providerKey: hsCodeProvider.getMetadata().providerKey,
      status: refLookup.providerStatus,
      latencyMs: Date.now() - start
    });

    const aiPayload = {
      productName: product.productName,
      description: product.description || '',
      material: product.material || '',
      composition: product.composition || '',
      intendedUse: product.intendedUse || '',
      category: product.category || '',
      manufacturingDetails: product.manufacturingDetails || '',
      countryOfOrigin: product.countryOfOrigin || '',
      destinationCountry: payload.destinationCountry || '',
      referenceCandidates: (refLookup.results || []).map((r) => ({
        hsCode: r.hsCode,
        description: r.description,
        nomenclatureVersion: r.nomenclatureVersion || 'HS 2022',
        jurisdiction: r.jurisdiction || 'WCO_INTERNATIONAL',
        isNationalTariffExtension: Boolean(r.isNationalTariffExtension),
        classificationNotes: r.classificationNotes || '',
        sourceName: r.sourceName || 'Reference Catalog',
        sourceUrl: r.sourceUrl || '',
        sourcePublicationDate: r.publicationDate ? new Date(r.publicationDate).toISOString() : null
      }))
    };

    const aiRes = await getAiServiceClient().recommendHsCodes(aiPayload);

    let candidates = [];
    let uncertaintyNotes = [];
    let insufficientDetails = false;
    let aiProviderUsed = 'none';

    if (aiRes.available && aiRes.data?.candidates) {
      candidates = aiRes.data.candidates.map((c) => ({
        ...c,
        reviewStatus: HS_CANDIDATE_REVIEW_STATUS.PENDING_REVIEW
      }));
      uncertaintyNotes = aiRes.data.uncertaintyNotes || [];
      insufficientDetails = Boolean(aiRes.data.insufficientDetails);
      aiProviderUsed = aiRes.data.aiProviderUsed || 'ai-service';
    } else {
      // Deterministic local ranking when AI microservice is unavailable — never invent codes
      const missingFields = [];
      if (!product.description) missingFields.push('description');
      if (!product.material && !product.composition) missingFields.push('material/composition');
      if (!product.intendedUse) missingFields.push('intendedUse');
      insufficientDetails = missingFields.length >= 2;
      if (missingFields.length > 0) {
        uncertaintyNotes.push(
          `Product lacks ${missingFields.join(', ')}; confidence capped pending complete technical specs.`
        );
      }
      if (payload.destinationCountry) {
        uncertaintyNotes.push(
          `National tariff extensions beyond 6 digits for ${payload.destinationCountry} require customs broker verification.`
        );
      }

      candidates = (refLookup.results || []).map((r) => ({
        hsCode: r.hsCode,
        classificationDescription: r.description,
        nomenclatureVersion: r.nomenclatureVersion || 'HS 2022',
        jurisdiction: r.jurisdiction || 'WCO_INTERNATIONAL',
        isNationalTariffExtension: Boolean(r.isNationalTariffExtension),
        confidenceEstimate: insufficientDetails ? 0.52 : 0.78,
        supportingCharacteristics: [product.productName, product.material, product.category].filter(Boolean),
        classificationNotes: r.classificationNotes || '',
        sourceReference: r.sourceName || '',
        sourceUrl: r.sourceUrl || '',
        sourcePublicationDate: r.publicationDate || null,
        explanation: `Matched WCO/Tariff reference heading ${r.hsCode} from product metadata.`,
        reviewStatus: HS_CANDIDATE_REVIEW_STATUS.PENDING_REVIEW
      }));

      if (candidates.length === 0) {
        uncertaintyNotes.push('No matching HS reference data found for the supplied product description.');
      }
    }

    const recommendationNumber = await generateBusinessNumber({ companyId, prefix: 'HSR' });

    const recommendation = await HSCodeRecommendation.create({
      companyId,
      recommendationNumber,
      productId: product._id,
      destinationCountry: payload.destinationCountry || '',
      productSnapshot: {
        productName: product.productName,
        SKU: product.SKU,
        description: product.description,
        material: product.material,
        composition: product.composition,
        intendedUse: product.intendedUse,
        category: product.category,
        countryOfOrigin: product.countryOfOrigin,
        previousSelectedHsCode: product.selectedHsCode,
        previousReviewStatus: product.hsCodeReviewStatus
      },
      candidates,
      uncertaintyNotes,
      insufficientDetails,
      providerStatus: refLookup.providerStatus,
      aiProviderUsed,
      status: 'PENDING_REVIEW',
      requestedBy: userId
    });

    // Append unreviewed candidates to Product.hsCodeCandidates without touching selectedHsCode or VERIFIED status
    if (candidates.length > 0) {
      const existingCodes = new Set((product.hsCodeCandidates || []).map((c) => c.code));
      const newCands = candidates
        .filter((c) => !existingCodes.has(c.hsCode))
        .map((c) => ({
          code: c.hsCode,
          description: c.classificationDescription,
          confidence: c.confidenceEstimate,
          source: `phase7-${aiProviderUsed}`,
          suggestedAt: new Date()
        }));

      if (newCands.length > 0) {
        await productRepository.updateByIdForCompany(product._id, companyId, {
          $push: { hsCodeCandidates: { $each: newCands } }
        });
      }
    }

    await auditService.record({
      companyId,
      userId,
      action: AUDIT_ACTIONS.HS_CODE_RECOMMENDATION_CREATED,
      resourceType: 'HSCodeRecommendation',
      resourceId: recommendation._id,
      metadata: {
        ...requestMeta,
        recommendationNumber,
        productId: String(product._id),
        candidateCount: candidates.length,
        aiProviderUsed
      }
    });

    return recommendation;
  }

  async listRecommendations({ companyId, query }) {
    const { page, limit } = parsePagination(query);
    const filter = { companyId };
    if (query.productId) filter.productId = query.productId;
    if (query.status) filter.status = query.status;

    const skip = (page - 1) * limit;
    const [items, total] = await Promise.all([
      HSCodeRecommendation.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).exec(),
      HSCodeRecommendation.countDocuments(filter).exec()
    ]);

    return {
      items,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 1
      }
    };
  }

  async getRecommendationById({ companyId, recommendationId }) {
    const rec = await HSCodeRecommendation.findOne({ _id: recommendationId, companyId }).exec();
    if (!rec) {
      throw ApiError.notFound('HS code recommendation not found', 'HS_RECOMMENDATION_NOT_FOUND');
    }
    return rec;
  }

  async reviewRecommendation({ companyId, recommendationId, userId, payload, requestMeta = {} }) {
    const rec = await this.getRecommendationById({ companyId, recommendationId });
    const product = await productRepository.findByIdForCompany(rec.productId, companyId);
    if (!product) {
      throw ApiError.notFound('Associated product not found', 'PRODUCT_NOT_FOUND');
    }

    if (payload.decision === 'APPROVED' && !payload.selectedHsCode) {
      throw ApiError.unprocessable(
        'selectedHsCode is required when approving an HS code classification',
        'SELECTED_HS_CODE_REQUIRED'
      );
    }

    const previousCode = product.selectedHsCode;
    const previousStatus = product.hsCodeReviewStatus;

    rec.candidates = (rec.candidates || []).map((c) => {
      const obj = c.toObject ? c.toObject() : c;
      if (payload.decision === 'APPROVED') {
        return {
          ...obj,
          reviewStatus:
            obj.hsCode === payload.selectedHsCode
              ? HS_CANDIDATE_REVIEW_STATUS.SELECTED_APPROVED
              : HS_CANDIDATE_REVIEW_STATUS.REJECTED
        };
      }
      if (payload.decision === 'REJECTED') {
        return { ...obj, reviewStatus: HS_CANDIDATE_REVIEW_STATUS.REJECTED };
      }
      return { ...obj, reviewStatus: HS_CANDIDATE_REVIEW_STATUS.INSUFFICIENT_DETAILS };
    });

    rec.selectedHsCode = payload.decision === 'APPROVED' ? payload.selectedHsCode : null;
    rec.status = 'REVIEWED';
    rec.reviewedBy = userId;
    rec.reviewedAt = new Date();
    await rec.save();

    let appliedToProduct = false;
    if (payload.decision === 'APPROVED' && payload.applyToProduct !== false) {
      await productRepository.updateByIdForCompany(product._id, companyId, {
        selectedHsCode: payload.selectedHsCode,
        hsCodeReviewStatus: HS_REVIEW_STATUS.VERIFIED,
        updatedBy: userId
      });
      appliedToProduct = true;

      await staleValidationService.markStaleForCompanyRules({
        companyId,
        reason: `Product ${product.productName} HS code reviewed (${payload.selectedHsCode})`
      });
    }

    const review = await HSCodeReview.create({
      companyId,
      recommendationId: rec._id,
      productId: product._id,
      decision: payload.decision,
      selectedHsCode: payload.selectedHsCode || null,
      previousProductHsCode: previousCode,
      previousProductReviewStatus: previousStatus,
      appliedToProduct,
      comment: payload.comment || '',
      reviewedBy: userId
    });

    await auditService.record({
      companyId,
      userId,
      action:
        payload.decision === 'APPROVED'
          ? AUDIT_ACTIONS.HS_CODE_SELECTED
          : AUDIT_ACTIONS.HS_CODE_RECOMMENDATION_REVIEWED,
      resourceType: 'HSCodeRecommendation',
      resourceId: rec._id,
      metadata: {
        ...requestMeta,
        decision: payload.decision,
        selectedHsCode: payload.selectedHsCode || null,
        productId: String(product._id),
        appliedToProduct
      }
    });

    return { recommendation: rec, review };
  }
}

export const hsCodeIntelligenceService = new HSCodeIntelligenceService();
