import { env } from '../../config/environment.js';
import { DATA_QUALITY_STATUS } from '../../constants/intelligence.js';
import { ComplianceRequirement } from '../../models/ComplianceRequirement.js';
import { CountryProfile } from '../../models/CountryProfile.js';
import { safeExternalFetch } from './safeExternalFetch.js';
import { ensureBaselineIntelligenceSeeded } from './sourceRegistry.js';

function computeCountryFreshness(profile) {
  if (!profile) return DATA_QUALITY_STATUS.DATA_NOT_AVAILABLE;
  const now = Date.now();
  if (profile.expiresAt && new Date(profile.expiresAt).getTime() < now) {
    return DATA_QUALITY_STATUS.EXPIRED;
  }
  const ageMs = now - new Date(profile.retrievedAt || profile.updatedAt || now).getTime();
  if (ageMs > env.COUNTRY_CACHE_TTL_HOURS * 3600 * 1000) {
    return DATA_QUALITY_STATUS.STALE;
  }
  return profile.verificationStatus || DATA_QUALITY_STATUS.VERIFIED_SOURCE;
}

export class CountryComplianceProvider {
  async listCountries() {
    await ensureBaselineIntelligenceSeeded(env.COUNTRY_CACHE_TTL_HOURS);
    const countries = await CountryProfile.find().sort({ countryName: 1 }).lean().exec();
    return countries.map((c) => ({
      ...c,
      freshnessStatus: computeCountryFreshness(c)
    }));
  }

  async getByCountry(countryOrCode) {
    await ensureBaselineIntelligenceSeeded(env.COUNTRY_CACHE_TTL_HOURS);
    const raw = String(countryOrCode || '').trim();
    if (!raw) return { country: null, status: DATA_QUALITY_STATUS.DATA_NOT_AVAILABLE };

    const escaped = raw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const profile = await CountryProfile.findOne({
      $or: [
        { countryCode: raw.toUpperCase() },
        { countryName: new RegExp(`^${escaped}$`, 'i') }
      ]
    })
      .lean()
      .exec();

    if (!profile && env.COMPLIANCE_API_URL) {
      try {
        const url = `${env.COMPLIANCE_API_URL.replace(/\/$/, '')}/countries/${encodeURIComponent(raw)}`;
        const external = await safeExternalFetch(url);
        if (external?.countryCode) {
          const now = new Date();
          const saved = await CountryProfile.findOneAndUpdate(
            { countryCode: String(external.countryCode).toUpperCase() },
            {
              $set: {
                countryName: external.countryName || raw,
                customsPortalName: external.customsPortalName || '',
                customsPortalUrl: external.customsPortalUrl || '',
                regulatoryAuthorities: external.regulatoryAuthorities || [],
                importDocumentationSummary: external.importDocumentationSummary || [],
                certificationSummary: external.certificationSummary || [],
                labellingRequirements: external.labellingRequirements || [],
                packagingRequirements: external.packagingRequirements || [],
                knownProductRestrictions: external.knownProductRestrictions || [],
                tariffReferenceUrl: external.tariffReferenceUrl || '',
                tradeAgreements: external.tradeAgreements || [],
                sourceName: external.sourceName || 'Configured Compliance API',
                sourceUrl: env.COMPLIANCE_API_URL,
                retrievedAt: now,
                expiresAt: new Date(now.getTime() + env.COUNTRY_CACHE_TTL_HOURS * 3600 * 1000),
                verificationStatus: DATA_QUALITY_STATUS.VERIFIED_SOURCE
              }
            },
            { upsert: true, new: true }
          ).lean();
          return { country: { ...saved, freshnessStatus: DATA_QUALITY_STATUS.VERIFIED_SOURCE }, status: DATA_QUALITY_STATUS.VERIFIED_SOURCE };
        }
      } catch {
        return { country: null, status: DATA_QUALITY_STATUS.PROVIDER_UNAVAILABLE };
      }
    }

    if (!profile) {
      return { country: null, status: DATA_QUALITY_STATUS.DATA_NOT_AVAILABLE };
    }

    return {
      country: { ...profile, freshnessStatus: computeCountryFreshness(profile) },
      status: computeCountryFreshness(profile)
    };
  }

  async getRequirementsByCountry(countryOrCode) {
    await ensureBaselineIntelligenceSeeded(env.COUNTRY_CACHE_TTL_HOURS);
    const { country, status } = await this.getByCountry(countryOrCode);
    const code = country?.countryCode || String(countryOrCode || '').trim().toUpperCase();

    const requirements = await ComplianceRequirement.find({
      $or: [{ countryCode: code }, { countryName: new RegExp(`^${String(countryOrCode || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') }]
    })
      .lean()
      .exec();

    return { country, status, requirements };
  }
}

export const countryComplianceProvider = new CountryComplianceProvider();
