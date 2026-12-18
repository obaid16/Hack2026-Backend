import { env } from '../../config/environment.js';
import { AUDIT_ACTIONS } from '../../constants/auditActions.js';
import { DATA_QUALITY_STATUS, HS_CANDIDATE_REVIEW_STATUS } from '../../constants/intelligence.js';
import { HS_REVIEW_STATUS } from '../../constants/statuses.js';
import { getAiServiceClient } from '../../integrations/ai/aiService.client.js';
import { hsCodeProvider } from '../../integrations/intelligence/hsCode.provider.js';
import { ensureBaselineIntelligenceSeeded, recordProviderUsage } from '../../integrations/intelligence/sourceRegistry.js';
import { CountryProfile } from '../../models/CountryProfile.js';
import { HSCodeRecommendation } from '../../models/HSCodeRecommendation.js';
import { HSCodeReview } from '../../models/HSCodeReview.js';
import { productRepository } from '../../repositories/product.repository.js';
import { ApiError } from '../../utils/ApiError.js';
import { generateBusinessNumber } from '../../utils/numberGenerator.js';
import { parsePagination } from '../../utils/pagination.js';
import { auditService } from '../audit.service.js';
import { staleValidationService } from '../validation/staleValidation.service.js';

const NON_BINDING_DISCLAIMER =
  'NOT A LEGALLY BINDING CLASSIFICATION: ExportMate AI suggestions are advisory only and do not constitute an official customs ruling, Binding Tariff Information (BTI), or national tariff commitment. Verify 8-10+ digit national tariff lines with a licensed customs broker or customs authority.';

function formatSpecsText(specs) {
  if (!specs) return '';
  if (typeof specs === 'string') return specs.trim();
  if (typeof specs === 'object' && !Array.isArray(specs)) {
    return Object.entries(specs)
      .filter(([, v]) => v !== null && v !== undefined && String(v).trim() !== '')
      .map(([k, v]) => `${k}: ${v}`)
      .join('; ');
  }
  return String(specs).trim();
}

function escapeRegex(value) {
  return String(value || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildDeterministicHsSuggestion({ mergedInput, refResults, destProfile, fallbackReason }) {
  const missingInformation = [];
  const followUpQuestions = [];
  const uncertaintyReasons = [];

  const specsText = formatSpecsText(mergedInput.productSpecifications);
  const desc = String(mergedInput.description || '').trim();
  const mat = String(mergedInput.material || '').trim();
  const comp = String(mergedInput.composition || '').trim();
  const use = String(mergedInput.intendedUse || '').trim();
  const mfg = String(mergedInput.manufacturingProcess || '').trim();

  if (!desc || desc.length < 12) {
    missingInformation.push('detailedDescription');
    followUpQuestions.push('What is the full commercial and technical description of the product (function, form, and finished state)?');
  }
  if (!mat && !comp) {
    missingInformation.push('materialAndComposition');
    followUpQuestions.push('What primary material(s) is the product made of, and what is the percentage composition by weight?');
  }
  if (!use) {
    missingInformation.push('intendedUse');
    followUpQuestions.push('What is the primary intended end-use or industrial sector for this product?');
  }
  if (!mfg) {
    missingInformation.push('manufacturingProcess');
    followUpQuestions.push('How is the product manufactured (e.g., knitted vs woven, forged/cast vs machined, assembled)?');
  }
  if (!specsText) {
    missingInformation.push('productSpecifications');
  }

  const insufficient = missingInformation.length >= 2;
  if (missingInformation.length > 0) {
    uncertaintyReasons.push(
      `Missing key classification attributes (${missingInformation.join(', ')}) reduces classification confidence.`
    );
  }
  if (mergedInput.destinationCountry) {
    if (!destProfile?.supportedByVerifiedDb) {
      uncertaintyReasons.push(
        `Destination country '${mergedInput.destinationCountry}' has no connected live national tariff API; results remain preliminary at 6-digit WCO level.`
      );
    }
    uncertaintyReasons.push(
      `National 8-10+ digit tariff extensions for ${mergedInput.destinationCountry} require customs verification.`
    );
  }

  const suggestedCodes = (refResults || []).slice(0, 6).map((r) => {
    const conf = insufficient ? 0.52 : 0.78;
    return {
      hsCode: r.hsCode,
      description: r.description,
      nomenclatureVersion: r.nomenclatureVersion || 'HS 2022',
      nomenclatureLevel: r.isNationalTariffExtension ? 'NATIONAL_TARIFF_EXTENSION' : 'WCO_HS_6_DIGIT',
      jurisdiction: r.jurisdiction || 'WCO_INTERNATIONAL',
      isNationalTariffExtension: Boolean(r.isNationalTariffExtension),
      confidence: conf,
      uncertaintyLevel: conf < 0.6 ? 'HIGH' : 'MEDIUM',
      reasoning: `Matched WCO/Tariff reference heading ${r.hsCode} from supplied product metadata.`,
      supportingCharacteristics: [mergedInput.productName, mat, comp, use].filter(Boolean).slice(0, 5),
      distinctionFromAlternatives:
        r.classificationNotes || 'Verify material composition, function, and rating against WCO Explanatory Notes.',
      classificationNotes: r.classificationNotes || '',
      sourceName: r.sourceName || 'WCO Harmonized System Nomenclature Reference (2022)',
      sourceUrl: r.sourceUrl || '',
      sourcePublicationDate: r.publicationDate ? new Date(r.publicationDate).toISOString() : null,
      verificationStatus: 'VERIFIED_REFERENCE_MATCH',
      isPreliminary: false
    };
  });

  if (suggestedCodes.length === 0) {
    uncertaintyReasons.push('No matching HS reference record was found in the verified database for the supplied product details.');
  }

  const officialSources = [];
  const seenSources = new Set();
  for (const c of suggestedCodes) {
    const key = `${c.sourceName}|${c.sourceUrl}`;
    if (c.sourceName && !seenSources.has(key)) {
      seenSources.add(key);
      officialSources.push({
        title: c.sourceName,
        url: c.sourceUrl,
        sourceType: 'WCO_HS_REFERENCE',
        jurisdiction: c.jurisdiction,
        verified: true,
        publicationDate: c.sourcePublicationDate
      });
    }
  }
  if (destProfile?.supportedByVerifiedDb && destProfile.sourceName) {
    const url = destProfile.tariffReferenceUrl || destProfile.customsPortalUrl || destProfile.sourceUrl || '';
    const key = `${destProfile.sourceName}|${url}`;
    if (!seenSources.has(key)) {
      seenSources.add(key);
      officialSources.push({
        title: destProfile.sourceName,
        url,
        sourceType: 'NATIONAL_CUSTOMS_PORTAL',
        jurisdiction: destProfile.countryCode || 'NATIONAL',
        verified: true,
        publicationDate: null
      });
    }
  }

  const top = suggestedCodes[0] || null;
  let verificationStatus = 'VERIFIED_REFERENCE_MATCH';
  if (suggestedCodes.length === 0) {
    verificationStatus = insufficient ? 'INSUFFICIENT_PRODUCT_INFORMATION' : 'NO_VERIFIED_SOURCE_AVAILABLE';
  } else if (insufficient || !destProfile?.supportedByVerifiedDb) {
    verificationStatus = 'PRELIMINARY_SUGGESTION';
  }

  return {
    productSummary: {
      productId: mergedInput.productId || null,
      productName: mergedInput.productName || 'Ad-hoc Product',
      description: desc,
      classificationCharacteristics: [
        mat ? `Material: ${mat}` : '',
        comp ? `Composition: ${comp}` : '',
        use ? `Use: ${use}` : '',
        mfg ? `Process: ${mfg}` : '',
        specsText ? `Specs: ${specsText}` : ''
      ].filter(Boolean),
      originCountry: mergedInput.countryOfOrigin || null,
      destinationCountry: mergedInput.destinationCountry || null,
      isAdHoc: !mergedInput.productId
    },
    suggestedCodes,
    codeDescription: top?.description || '',
    classificationReasoning: {
      summary: top
        ? `Deterministic reference matching found ${suggestedCodes.length} candidate(s), led by ${top.hsCode}.`
        : 'AI service was unavailable and no verified catalog heading matched the provided product metadata.',
      steps: suggestedCodes.map((c) => ({
        hsCode: c.hsCode,
        confidence: c.confidence,
        reasoning: c.reasoning,
        distinctionFromAlternatives: c.distinctionFromAlternatives,
        verificationStatus: c.verificationStatus
      })),
      candidateComparison: suggestedCodes.map((c) => ({
        hsCode: c.hsCode,
        description: c.description,
        nomenclatureLevel: c.nomenclatureLevel,
        confidence: c.confidence,
        keyCharacteristics: c.supportingCharacteristics,
        distinctionFromAlternatives: c.distinctionFromAlternatives,
        sourceName: c.sourceName
      }))
    },
    missingInformation,
    confidence: top ? top.confidence : 0,
    uncertainty: {
      level: !top || insufficient || verificationStatus !== 'VERIFIED_REFERENCE_MATCH' ? 'HIGH' : 'MEDIUM',
      reasons: [...uncertaintyReasons, `AI service fallback used (${fallbackReason || 'AI_SERVICE_UNAVAILABLE'}).`],
      specialistVerificationRequired: true,
      specialistReason:
        'Verify candidate subheadings, composition rules, and 8-10+ digit national tariff extensions with a customs specialist.'
    },
    countrySpecificNotes: {
      originCountry: mergedInput.countryOfOrigin || null,
      destinationCountry: destProfile?.countryName || mergedInput.destinationCountry || null,
      destinationSupportedInRegistry: Boolean(destProfile?.supportedByVerifiedDb),
      internationalNomenclatureLevel: 'WCO Harmonized System (HS 2022) — 6-digit international level',
      countrySpecificTariffExtension: destProfile?.supportedByVerifiedDb
        ? 'Importing countries extend 6-digit HS headings into 8-12 digit national statistical/duty tariff lines.'
        : `Verified national tariff schedule for '${mergedInput.destinationCountry || 'destination'}' is not connected.`,
      destinationTariffClassification: destProfile?.supportedByVerifiedDb
        ? `Confirm destination tariff extensions via ${destProfile.customsPortalName}.`
        : 'Destination national tariff schedule unavailable; 6-digit WCO guidance only.',
      customsAuthority: destProfile?.customsPortalName || null,
      tariffPortalUrl: destProfile?.tariffReferenceUrl || destProfile?.customsPortalUrl || null,
      bindingRulingStatus: 'NOT_A_BINDING_RULING',
      bindingRulingDisclaimer: NON_BINDING_DISCLAIMER
    },
    officialSources,
    verificationStatus,
    followUpQuestions,
    officialClassificationDisclaimer: NON_BINDING_DISCLAIMER,
    provider: 'deterministic_fallback',
    model: null,
    usage: { provider: 'deterministic_fallback', model: null, inputTokens: 0, outputTokens: 0, totalTokens: 0, costKnown: false },
    fallbackUsed: true,
    fallbackReason: fallbackReason || 'AI_SERVICE_UNAVAILABLE'
  };
}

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

  async _resolveDestinationProfile(destinationCountry) {
    const clean = String(destinationCountry || '').trim();
    if (!clean) return null;
    await ensureBaselineIntelligenceSeeded(env.COUNTRY_CACHE_TTL_HOURS);
    const regex = new RegExp(`^${escapeRegex(clean)}$`, 'i');
    const doc = await CountryProfile.findOne({
      $or: [{ countryCode: clean.toUpperCase() }, { countryName: regex }]
    })
      .lean()
      .exec();
    if (!doc) return null;
    return {
      countryCode: doc.countryCode || '',
      countryName: doc.countryName || clean,
      customsPortalName: doc.customsPortalName || '',
      customsPortalUrl: doc.customsPortalUrl || '',
      tariffReferenceUrl: doc.tariffReferenceUrl || '',
      sourceName: doc.sourceName || '',
      sourceUrl: doc.sourceUrl || '',
      supportedByVerifiedDb: true
    };
  }

  async suggestHsCodes({ companyId, userId, payload, requestMeta = {} }) {
    let linkedProduct = null;
    if (payload.productId) {
      linkedProduct = await productRepository.findByIdForCompany(payload.productId, companyId);
      if (!linkedProduct) {
        throw ApiError.notFound('Product not found in this company', 'PRODUCT_NOT_FOUND');
      }
    }

    const mergedInput = {
      productId: linkedProduct ? String(linkedProduct._id) : null,
      productName: payload.productName || linkedProduct?.productName || '',
      description: payload.description ?? linkedProduct?.description ?? '',
      material: payload.material ?? linkedProduct?.material ?? '',
      composition: payload.composition ?? linkedProduct?.composition ?? '',
      intendedUse: payload.intendedUse ?? linkedProduct?.intendedUse ?? '',
      category: payload.category ?? linkedProduct?.category ?? '',
      manufacturingProcess:
        payload.manufacturingProcess ?? payload.manufacturingDetails ?? linkedProduct?.manufacturingDetails ?? '',
      countryOfOrigin: payload.countryOfOrigin ?? linkedProduct?.countryOfOrigin ?? '',
      destinationCountry: payload.destinationCountry || '',
      productSpecifications:
        payload.productSpecifications !== undefined
          ? payload.productSpecifications
          : linkedProduct?.productSpecifications ?? null
    };

    const specsText = formatSpecsText(mergedInput.productSpecifications);
    const searchQuery = [
      mergedInput.productName,
      mergedInput.description,
      mergedInput.material,
      mergedInput.composition,
      mergedInput.category,
      mergedInput.intendedUse,
      specsText
    ]
      .filter(Boolean)
      .join(' ');

    const start = Date.now();
    const [refLookup, destProfile] = await Promise.all([
      hsCodeProvider.search({ query: searchQuery, jurisdiction: null, limit: 8 }),
      this._resolveDestinationProfile(mergedInput.destinationCountry)
    ]);

    await recordProviderUsage({
      companyId,
      userId,
      module: 'HS_CODE_SUGGEST_AI',
      providerKey: hsCodeProvider.getMetadata().providerKey,
      status: refLookup.providerStatus,
      latencyMs: Date.now() - start
    });

    const aiPayload = {
      productId: mergedInput.productId,
      productName: mergedInput.productName,
      description: mergedInput.description,
      material: mergedInput.material,
      composition: mergedInput.composition,
      intendedUse: mergedInput.intendedUse,
      category: mergedInput.category,
      manufacturingProcess: mergedInput.manufacturingProcess,
      manufacturingDetails: mergedInput.manufacturingProcess,
      countryOfOrigin: mergedInput.countryOfOrigin,
      destinationCountry: mergedInput.destinationCountry,
      productSpecifications: mergedInput.productSpecifications,
      referenceCandidates: (refLookup.results || []).map((r) => ({
        hsCode: r.hsCode,
        description: r.description,
        nomenclatureVersion: r.nomenclatureVersion || 'HS 2022',
        jurisdiction: r.jurisdiction || 'WCO_INTERNATIONAL',
        isNationalTariffExtension: Boolean(r.isNationalTariffExtension),
        classificationNotes: r.classificationNotes || '',
        sourceName: r.sourceName || 'WCO Harmonized System Nomenclature Reference (2022)',
        sourceUrl: r.sourceUrl || '',
        sourcePublicationDate: r.publicationDate ? new Date(r.publicationDate).toISOString() : null
      })),
      destinationProfile: destProfile
    };

    const aiRes = await getAiServiceClient().suggestHsCodes(aiPayload);

    let structured;
    if (aiRes.available && aiRes.data && Array.isArray(aiRes.data.suggestedCodes)) {
      structured = aiRes.data;
    } else {
      structured = buildDeterministicHsSuggestion({
        mergedInput,
        refResults: refLookup.results || [],
        destProfile,
        fallbackReason: aiRes.status || 'AI_SERVICE_UNAVAILABLE'
      });
    }

    const mappedCandidates = (structured.suggestedCodes || []).map((c) => ({
      hsCode: c.hsCode,
      classificationDescription: c.description || 'HS classification candidate',
      nomenclatureVersion: c.nomenclatureVersion || 'HS 2022',
      jurisdiction: c.jurisdiction || 'WCO_INTERNATIONAL',
      isNationalTariffExtension: Boolean(c.isNationalTariffExtension),
      confidenceEstimate: typeof c.confidence === 'number' ? c.confidence : null,
      supportingCharacteristics: Array.isArray(c.supportingCharacteristics) ? c.supportingCharacteristics : [],
      classificationNotes: c.distinctionFromAlternatives || c.classificationNotes || '',
      sourceReference: c.sourceName || '',
      sourceUrl: c.sourceUrl || '',
      sourcePublicationDate: c.sourcePublicationDate || null,
      explanation: c.reasoning || '',
      reviewStatus: HS_CANDIDATE_REVIEW_STATUS.PENDING_REVIEW
    }));

    const recommendationNumber = await generateBusinessNumber({ companyId, prefix: 'HSR' });

    const recommendation = await HSCodeRecommendation.create({
      companyId,
      recommendationNumber,
      productId: linkedProduct ? linkedProduct._id : null,
      inputMode: linkedProduct ? 'PRODUCT' : 'AD_HOC',
      destinationCountry: mergedInput.destinationCountry || '',
      productSnapshot: {
        productName: mergedInput.productName,
        SKU: linkedProduct?.SKU || '',
        description: mergedInput.description,
        material: mergedInput.material,
        composition: mergedInput.composition,
        intendedUse: mergedInput.intendedUse,
        category: mergedInput.category,
        manufacturingProcess: mergedInput.manufacturingProcess,
        countryOfOrigin: mergedInput.countryOfOrigin,
        productSpecifications: mergedInput.productSpecifications,
        previousSelectedHsCode: linkedProduct?.selectedHsCode || null,
        previousReviewStatus: linkedProduct?.hsCodeReviewStatus || 'UNREVIEWED'
      },
      productSummary: structured.productSummary || null,
      candidates: mappedCandidates,
      suggestedCodes: structured.suggestedCodes || [],
      codeDescription: structured.codeDescription || '',
      classificationReasoning: structured.classificationReasoning || null,
      missingInformation: structured.missingInformation || [],
      confidence: typeof structured.confidence === 'number' ? structured.confidence : 0,
      uncertainty: structured.uncertainty || null,
      countrySpecificNotes: structured.countrySpecificNotes || null,
      officialSources: structured.officialSources || [],
      verificationStatus: structured.verificationStatus || 'PRELIMINARY_SUGGESTION',
      followUpQuestions: structured.followUpQuestions || [],
      uncertaintyNotes: structured.uncertainty?.reasons || [],
      insufficientDetails:
        structured.verificationStatus === 'INSUFFICIENT_PRODUCT_INFORMATION' ||
        (structured.missingInformation || []).length >= 2,
      providerStatus: refLookup.providerStatus,
      aiProviderUsed: structured.provider || 'deterministic_fallback',
      provider: structured.provider || 'deterministic_fallback',
      model: structured.model || null,
      usage: structured.usage || null,
      fallbackUsed: Boolean(structured.fallbackUsed),
      fallbackReason: structured.fallbackReason || null,
      status: 'PENDING_REVIEW',
      requestedBy: userId
    });

    if (linkedProduct && mappedCandidates.length > 0) {
      const existingCodes = new Set((linkedProduct.hsCodeCandidates || []).map((c) => c.code));
      const newCands = mappedCandidates
        .filter((c) => !existingCodes.has(c.hsCode))
        .map((c) => ({
          code: c.hsCode,
          description: c.classificationDescription,
          confidence: c.confidenceEstimate,
          source: `phase6-${structured.provider || 'assistant'}`,
          suggestedAt: new Date()
        }));
      if (newCands.length > 0) {
        await productRepository.updateByIdForCompany(linkedProduct._id, companyId, {
          $push: { hsCodeCandidates: { $each: newCands } }
        });
      }
    }

    // Store safe audit metadata only (omit raw prompt/description body)
    await auditService.record({
      companyId,
      userId,
      action: AUDIT_ACTIONS.HS_CODE_RECOMMENDATION_CREATED,
      resourceType: 'HSCodeRecommendation',
      resourceId: recommendation._id,
      metadata: {
        ...requestMeta,
        recommendationNumber,
        inputMode: recommendation.inputMode,
        productId: linkedProduct ? String(linkedProduct._id) : null,
        destinationCountry: mergedInput.destinationCountry || null,
        candidateCount: mappedCandidates.length,
        verificationStatus: recommendation.verificationStatus,
        provider: recommendation.provider,
        fallbackUsed: recommendation.fallbackUsed
      }
    });

    return {
      recommendationId: String(recommendation._id),
      recommendationNumber: recommendation.recommendationNumber,
      productId: recommendation.productId ? String(recommendation.productId) : null,
      inputMode: recommendation.inputMode,
      status: recommendation.status,
      productSummary: recommendation.productSummary,
      suggestedCodes: recommendation.suggestedCodes,
      codeDescription: recommendation.codeDescription,
      classificationReasoning: recommendation.classificationReasoning,
      missingInformation: recommendation.missingInformation,
      confidence: recommendation.confidence,
      uncertainty: recommendation.uncertainty,
      countrySpecificNotes: recommendation.countrySpecificNotes,
      officialSources: recommendation.officialSources,
      verificationStatus: recommendation.verificationStatus,
      followUpQuestions: recommendation.followUpQuestions,
      officialClassificationDisclaimer: recommendation.officialClassificationDisclaimer,
      provider: recommendation.provider,
      model: recommendation.model,
      usage: recommendation.usage,
      fallbackUsed: recommendation.fallbackUsed,
      ...(recommendation.fallbackReason ? { fallbackReason: recommendation.fallbackReason } : {}),
      createdAt: recommendation.createdAt
    };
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
    const effectiveProductId = payload.targetProductId || rec.productId;
    let product = null;

    if (effectiveProductId) {
      product = await productRepository.findByIdForCompany(effectiveProductId, companyId);
      if (!product) {
        throw ApiError.notFound('Associated product not found', 'PRODUCT_NOT_FOUND');
      }
    }

    if (payload.decision === 'APPROVED' && !payload.selectedHsCode) {
      throw ApiError.unprocessable(
        'selectedHsCode is required when approving an HS code classification',
        'SELECTED_HS_CODE_REQUIRED'
      );
    }

    if (payload.decision === 'APPROVED' && payload.applyToProduct !== false && !product) {
      throw ApiError.unprocessable(
        'Select a target product when applying an ad-hoc HS classification to your product catalog',
        'TARGET_PRODUCT_REQUIRED'
      );
    }

    const previousCode = product?.selectedHsCode || null;
    const previousStatus = product?.hsCodeReviewStatus || 'UNREVIEWED';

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

    if (product && !rec.productId) {
      rec.productId = product._id;
    }
    rec.selectedHsCode = payload.decision === 'APPROVED' ? payload.selectedHsCode : null;
    rec.status = 'REVIEWED';
    rec.reviewedBy = userId;
    rec.reviewedAt = new Date();
    await rec.save();

    let appliedToProduct = false;
    if (product && payload.decision === 'APPROVED' && payload.applyToProduct !== false) {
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
      productId: product ? product._id : null,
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
        productId: product ? String(product._id) : null,
        appliedToProduct
      }
    });

    return { recommendation: rec, review };
  }
}

export const hsCodeIntelligenceService = new HSCodeIntelligenceService();
