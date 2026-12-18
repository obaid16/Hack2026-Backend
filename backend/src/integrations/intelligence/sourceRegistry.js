import { DATA_QUALITY_STATUS } from '../../constants/intelligence.js';
import { ComplianceRequirement } from '../../models/ComplianceRequirement.js';
import { CountryProfile } from '../../models/CountryProfile.js';
import { HSCodeReference } from '../../models/HSCodeReference.js';
import { IntelligenceSource } from '../../models/IntelligenceSource.js';
import { IntelligenceUsageLog } from '../../models/IntelligenceUsageLog.js';

const BASELINE_HS_REFERENCES = [
  {
    hsCode: '848180',
    headingCode: '8481',
    chapter: '84',
    description: 'Taps, cocks, valves and similar appliances for pipes, boiler shells, tanks, vats or the like',
    keywords: ['valve', 'valves', 'brass', 'steel', 'pipe', 'hydraulic', 'control valve', 'industrial'],
    classificationNotes: 'WCO HS 2022 Chapter 84 heading 84.81 covers flow-control valves. National 8-10 digit subheadings vary by importing country.',
    nomenclatureVersion: 'HS 2022',
    jurisdiction: 'WCO_INTERNATIONAL',
    isNationalTariffExtension: false,
    sourceName: 'WCO Harmonized System Nomenclature Reference (2022)',
    sourceUrl: 'https://www.wcoomd.org/en/topics/nomenclature/instrument-and-tools/hs-nomenclature-2022-edition.aspx',
    publicationDate: new Date('2022-01-01T00:00:00Z'),
    verificationStatus: DATA_QUALITY_STATUS.VERIFIED_SOURCE
  },
  {
    hsCode: '848110',
    headingCode: '8481',
    chapter: '84',
    description: 'Pressure-reducing valves for pipes, boiler shells, tanks, vats or the like',
    keywords: ['valve', 'valves', 'pressure', 'reducing', 'brass', 'steel', 'pipe', 'hydraulic'],
    classificationNotes: 'WCO HS 2022 Chapter 84 subheading 8481.10 applies specifically to pressure-reducing valves; general control valves fall under 8481.80.',
    nomenclatureVersion: 'HS 2022',
    jurisdiction: 'WCO_INTERNATIONAL',
    isNationalTariffExtension: false,
    sourceName: 'WCO Harmonized System Nomenclature Reference (2022)',
    sourceUrl: 'https://www.wcoomd.org/en/topics/nomenclature/instrument-and-tools/hs-nomenclature-2022-edition.aspx',
    publicationDate: new Date('2022-01-01T00:00:00Z'),
    verificationStatus: DATA_QUALITY_STATUS.VERIFIED_SOURCE
  },
  {
    hsCode: '730721',
    headingCode: '7307',
    chapter: '73',
    description: 'Tube or pipe fittings of stainless steel — Flanges',
    keywords: ['flange', 'flanges', 'stainless', 'steel', 'pipe fitting', 'fitting'],
    classificationNotes: 'WCO HS 2022 Chapter 73 heading 73.07 subheading 7307.21 covers stainless steel flanges specifically.',
    nomenclatureVersion: 'HS 2022',
    jurisdiction: 'WCO_INTERNATIONAL',
    isNationalTariffExtension: false,
    sourceName: 'WCO Harmonized System Nomenclature Reference (2022)',
    sourceUrl: 'https://www.wcoomd.org/en/topics/nomenclature/instrument-and-tools/hs-nomenclature-2022-edition.aspx',
    publicationDate: new Date('2022-01-01T00:00:00Z'),
    verificationStatus: DATA_QUALITY_STATUS.VERIFIED_SOURCE
  },
  {
    hsCode: '730791',
    headingCode: '7307',
    chapter: '73',
    description: 'Tube or pipe fittings of iron or steel (other than stainless steel) — Flanges',
    keywords: ['flange', 'flanges', 'carbon steel', 'steel', 'iron', 'pipe fitting', 'fitting'],
    classificationNotes: 'WCO HS 2022 Chapter 73 heading 73.07 subheading 7307.91 covers non-stainless iron/steel flanges (e.g. forged carbon steel).',
    nomenclatureVersion: 'HS 2022',
    jurisdiction: 'WCO_INTERNATIONAL',
    isNationalTariffExtension: false,
    sourceName: 'WCO Harmonized System Nomenclature Reference (2022)',
    sourceUrl: 'https://www.wcoomd.org/en/topics/nomenclature/instrument-and-tools/hs-nomenclature-2022-edition.aspx',
    publicationDate: new Date('2022-01-01T00:00:00Z'),
    verificationStatus: DATA_QUALITY_STATUS.VERIFIED_SOURCE
  },
  {
    hsCode: '841370',
    headingCode: '8413',
    chapter: '84',
    description: 'Pumps for liquids — Centrifugal pumps',
    keywords: ['pump', 'pumps', 'centrifugal', 'liquid', 'water pump', 'industrial pump'],
    classificationNotes: 'WCO HS 2022 Chapter 84 heading 84.13 covers pumps for liquids.',
    nomenclatureVersion: 'HS 2022',
    jurisdiction: 'WCO_INTERNATIONAL',
    isNationalTariffExtension: false,
    sourceName: 'WCO Harmonized System Nomenclature Reference (2022)',
    sourceUrl: 'https://www.wcoomd.org/en/topics/nomenclature/instrument-and-tools/hs-nomenclature-2022-edition.aspx',
    publicationDate: new Date('2022-01-01T00:00:00Z'),
    verificationStatus: DATA_QUALITY_STATUS.VERIFIED_SOURCE
  },
  {
    hsCode: '610910',
    headingCode: '6109',
    chapter: '61',
    description: 'T-shirts, singlets and other vests, knitted or crocheted, of cotton',
    keywords: ['cotton', 't-shirt', 'tshirt', 'apparel', 'garment', 'knitted', 'shirt'],
    classificationNotes: 'WCO HS 2022 Chapter 61 subheading 6109.10 applies when cotton is predominant or 100% of knitted T-shirts.',
    nomenclatureVersion: 'HS 2022',
    jurisdiction: 'WCO_INTERNATIONAL',
    isNationalTariffExtension: false,
    sourceName: 'WCO Harmonized System Nomenclature Reference (2022)',
    sourceUrl: 'https://www.wcoomd.org/en/topics/nomenclature/instrument-and-tools/hs-nomenclature-2022-edition.aspx',
    publicationDate: new Date('2022-01-01T00:00:00Z'),
    verificationStatus: DATA_QUALITY_STATUS.VERIFIED_SOURCE
  },
  {
    hsCode: '610990',
    headingCode: '6109',
    chapter: '61',
    description: 'T-shirts, singlets and other vests, knitted or crocheted, of other textile materials (e.g. polyester/man-made blends)',
    keywords: ['cotton', 'polyester', 't-shirt', 'tshirt', 'apparel', 'garment', 'knitted', 'shirt', 'blend'],
    classificationNotes: 'WCO HS 2022 Chapter 61 subheading 6109.90 covers knitted T-shirts predominantly of synthetic or man-made fibers rather than cotton.',
    nomenclatureVersion: 'HS 2022',
    jurisdiction: 'WCO_INTERNATIONAL',
    isNationalTariffExtension: false,
    sourceName: 'WCO Harmonized System Nomenclature Reference (2022)',
    sourceUrl: 'https://www.wcoomd.org/en/topics/nomenclature/instrument-and-tools/hs-nomenclature-2022-edition.aspx',
    publicationDate: new Date('2022-01-01T00:00:00Z'),
    verificationStatus: DATA_QUALITY_STATUS.VERIFIED_SOURCE
  },
  {
    hsCode: '853690',
    headingCode: '8536',
    chapter: '85',
    description: 'Electrical apparatus for switching or protecting electrical circuits (busbars, connectors, terminals)',
    keywords: ['copper', 'busbar', 'connector', 'electrical', 'terminal', 'switch', 'circuit'],
    classificationNotes: 'WCO HS 2022 Chapter 85 heading 85.36 covers apparatus for electrical circuits <= 1,000 V.',
    nomenclatureVersion: 'HS 2022',
    jurisdiction: 'WCO_INTERNATIONAL',
    isNationalTariffExtension: false,
    sourceName: 'WCO Harmonized System Nomenclature Reference (2022)',
    sourceUrl: 'https://www.wcoomd.org/en/topics/nomenclature/instrument-and-tools/hs-nomenclature-2022-edition.aspx',
    publicationDate: new Date('2022-01-01T00:00:00Z'),
    verificationStatus: DATA_QUALITY_STATUS.VERIFIED_SOURCE
  }
];

const BASELINE_COUNTRIES = [
  {
    countryCode: 'DE',
    countryName: 'Germany',
    customsPortalName: 'German Customs (Zoll) / EU TARIC',
    customsPortalUrl: 'https://www.zoll.de/EN/Home/home_node.html',
    regulatoryAuthorities: ['Generalzolldirektion (German Customs)', 'EU Directorate-General TAXUD'],
    importDocumentationSummary: [
      'Commercial Invoice with EORI identification and currency',
      'Packing List with gross/net weight and package counts',
      'Bill of Lading or Air Waybill',
      'Preferential or non-preferential Certificate of Origin where applicable'
    ],
    certificationSummary: ['CE Marking declaration where EU product directives apply (e.g., machinery, pressure equipment)'],
    labellingRequirements: ['Country of origin marking and EU CE/safety labelling where regulated'],
    packagingRequirements: ['ISPM-15 heat-treated wood packaging compliance for pallets and crates'],
    knownProductRestrictions: ['EU dual-use export control screening if applicable; REACH chemical restrictions'],
    tariffReferenceUrl: 'https://ec.europa.eu/taxation_customs/dds2/taric/taric_consultation.jsp',
    tradeAgreements: ['EU GSP / Bilateral FTAs (subject to origin rules)'],
    sourceName: 'German Customs (Zoll.de) & EU Access2Markets Reference',
    sourceUrl: 'https://trade.ec.europa.eu/access-to-markets/en/home',
    sourceTimestamp: new Date('2025-01-01T00:00:00Z'),
    verificationStatus: DATA_QUALITY_STATUS.VERIFIED_SOURCE
  },
  {
    countryCode: 'US',
    countryName: 'United States',
    customsPortalName: 'U.S. Customs and Border Protection (CBP)',
    customsPortalUrl: 'https://www.cbp.gov/trade',
    regulatoryAuthorities: ['U.S. Customs and Border Protection (CBP)', 'USITC (HTS)'],
    importDocumentationSummary: [
      'Commercial Invoice with 10-digit US HTSUS classification',
      'Packing List',
      'Importer Security Filing (ISF 10+2) for ocean freight prior to vessel lading',
      'Bill of Lading / Air Waybill'
    ],
    certificationSummary: ['FDA / EPA / FCC / UL declarations depending on regulated product category'],
    labellingRequirements: ['19 CFR Part 134 conspicuous Country of Origin marking ("Made in ...")'],
    packagingRequirements: ['ISPM-15 compliance for solid wood packing materials'],
    knownProductRestrictions: ['Section 301/232 steel & aluminum tariff checks; OFAC & BIS screening'],
    tariffReferenceUrl: 'https://hts.usitc.gov/',
    tradeAgreements: ['USMCA and US bilateral FTAs (country-dependent)'],
    sourceName: 'U.S. Customs and Border Protection & USITC HTS Portal',
    sourceUrl: 'https://www.cbp.gov/trade/basic-import-export',
    sourceTimestamp: new Date('2025-01-01T00:00:00Z'),
    verificationStatus: DATA_QUALITY_STATUS.VERIFIED_SOURCE
  },
  {
    countryCode: 'GB',
    countryName: 'United Kingdom',
    customsPortalName: 'HMRC UK Trade Tariff',
    customsPortalUrl: 'https://www.gov.uk/trade-tariff',
    regulatoryAuthorities: ['HM Revenue & Customs (HMRC)', 'Department for Business and Trade'],
    importDocumentationSummary: [
      'Commercial Invoice with GB EORI and 10-digit UK Commodity Code',
      'Packing List',
      'Transport Document (BL/AWB)'
    ],
    certificationSummary: ['UKCA or CE marking recognition depending on product sector'],
    labellingRequirements: ['Clear origin and safety labelling per UK statutory instruments'],
    packagingRequirements: ['ISPM-15 compliance for wooden crates/pallets'],
    knownProductRestrictions: ['UK Strategic Export Controls where applicable'],
    tariffReferenceUrl: 'https://www.trade-tariff.service.gov.uk/',
    tradeAgreements: ['UK Developing Countries Trading Scheme (DCTS), UK bilateral FTAs'],
    sourceName: 'GOV.UK / HMRC UK Trade Tariff',
    sourceUrl: 'https://www.trade-tariff.service.gov.uk/',
    sourceTimestamp: new Date('2025-01-01T00:00:00Z'),
    verificationStatus: DATA_QUALITY_STATUS.VERIFIED_SOURCE
  },
  {
    countryCode: 'SE',
    countryName: 'Sweden',
    customsPortalName: 'Tullverket (Swedish Customs) / EU TARIC',
    customsPortalUrl: 'https://www.tullverket.se/en',
    regulatoryAuthorities: ['Tullverket', 'EU Directorate-General TAXUD'],
    importDocumentationSummary: [
      'Commercial Invoice with EORI number and HS/TARIC code',
      'Packing List',
      'Bill of Lading / Air Waybill',
      'Certificate of Origin where requested by importer or customs'
    ],
    certificationSummary: ['EU CE marking where covered by EU harmonized standards'],
    labellingRequirements: ['Origin and safety markings per EU regulations'],
    packagingRequirements: ['ISPM-15 wood packaging standard'],
    knownProductRestrictions: ['EU sanctions & REACH compliance'],
    tariffReferenceUrl: 'https://ec.europa.eu/taxation_customs/dds2/taric/taric_consultation.jsp',
    tradeAgreements: ['EU FTAs and GSP schemes'],
    sourceName: 'Swedish Customs (Tullverket) & EU TARIC',
    sourceUrl: 'https://www.tullverket.se/en',
    sourceTimestamp: new Date('2025-01-01T00:00:00Z'),
    verificationStatus: DATA_QUALITY_STATUS.VERIFIED_SOURCE
  },
  {
    countryCode: 'AE',
    countryName: 'United Arab Emirates',
    customsPortalName: 'UAE Federal Authority for Identity, Citizenship, Customs & Port Security',
    customsPortalUrl: 'https://icp.gov.ae/en/',
    regulatoryAuthorities: ['UAE Federal Customs Authority', 'Dubai Customs', 'MoIAT'],
    importDocumentationSummary: [
      'Commercial Invoice (certified/attested where required by buyer/bank)',
      'Packing List',
      'Certificate of Origin',
      'Bill of Lading / Air Waybill'
    ],
    certificationSummary: ['ECAS / EQM conformity assessment for regulated industrial & consumer products'],
    labellingRequirements: ['Country of origin permanently affixed; Arabic/English labelling for consumer goods'],
    packagingRequirements: ['ISPM-15 phytosanitary treatment for wood pallets'],
    knownProductRestrictions: ['MoIAT conformity and restricted goods controls'],
    tariffReferenceUrl: 'https://www.dubaicustoms.gov.ae/en/eServices/Pages/Tariff.aspx',
    tradeAgreements: ['GCC Customs Union & UAE CEPA agreements (e.g., India-UAE CEPA)'],
    sourceName: 'UAE Federal Customs & Dubai Customs Reference',
    sourceUrl: 'https://www.dubaicustoms.gov.ae/',
    sourceTimestamp: new Date('2025-01-01T00:00:00Z'),
    verificationStatus: DATA_QUALITY_STATUS.VERIFIED_SOURCE
  }
];

const BASELINE_COMPLIANCE_REQUIREMENTS = [
  {
    requirementCode: 'EU_DE_EORI_COMMERCIAL_INV',
    title: 'EU Commercial Invoice & EORI Declaration',
    category: 'IMPORT_DOCUMENTATION',
    description: 'Imports into Germany require a complete Commercial Invoice referencing exporter/importer details, EORI number of the EU importer, currency, Incoterm, and goods value.',
    countryCode: 'DE',
    countryName: 'Germany',
    hsPrefixes: [],
    applicabilityConditions: ['Applies to commercial shipments entering Germany / EU customs territory'],
    requiredDocuments: ['COMMERCIAL_INVOICE', 'PACKING_LIST'],
    responsibleAuthority: 'Generalzolldirektion (German Customs)',
    officialSourceUrl: 'https://www.zoll.de/EN/Businesses/Movement-of-goods/Import/Duties-and-taxes/duties-and-taxes_node.html',
    sourceName: 'German Customs (Zoll.de)',
    sourcePublicationDate: new Date('2025-01-01T00:00:00Z'),
    verificationStatus: DATA_QUALITY_STATUS.VERIFIED_SOURCE
  },
  {
    requirementCode: 'EU_DE_MACHINERY_CE',
    title: 'EU CE / Pressure Equipment & Machinery Directives Check',
    category: 'PRODUCT_CERTIFICATION',
    description: 'Industrial valves, pumps, and machinery (HS Chapters 84/85) placed on the German/EU market require assessment against Machinery Regulation (EU) 2023/1230 or Pressure Equipment Directive (PED 2014/68/EU).',
    countryCode: 'DE',
    countryName: 'Germany',
    hsPrefixes: ['84', '85'],
    applicabilityConditions: ['HS heading starts with Chapter 84 or 85', 'Confirm PED pressure thresholds with notified body'],
    requiredDocuments: ['TECHNICAL_DATASHEET', 'TEST_REPORT'],
    responsibleAuthority: 'EU / German Market Surveillance Authorities',
    officialSourceUrl: 'https://single-market-economy.ec.europa.eu/single-market/ce-marking_en',
    sourceName: 'European Commission CE Marking Portal',
    sourcePublicationDate: new Date('2025-01-01T00:00:00Z'),
    verificationStatus: DATA_QUALITY_STATUS.VERIFIED_SOURCE
  },
  {
    requirementCode: 'US_CBP_ISF_OCEAN',
    title: 'U.S. CBP Importer Security Filing (ISF 10+2) & Entry Docs',
    category: 'CUSTOMS_AND_DECLARATION',
    description: 'Ocean shipments destined to the United States require ISF 10+2 submission prior to vessel loading in addition to Commercial Invoice, Packing List, and 10-digit US HTSUS classification.',
    countryCode: 'US',
    countryName: 'United States',
    hsPrefixes: [],
    applicabilityConditions: ['Applies to ocean cargo shipments to U.S. ports'],
    requiredDocuments: ['COMMERCIAL_INVOICE', 'PACKING_LIST', 'BILL_OF_LADING'],
    responsibleAuthority: 'U.S. Customs and Border Protection (CBP)',
    officialSourceUrl: 'https://www.cbp.gov/border-security/ports-entry/cargo-security/importer-security-filing-102',
    sourceName: 'U.S. CBP Official Guidance',
    sourcePublicationDate: new Date('2025-01-01T00:00:00Z'),
    verificationStatus: DATA_QUALITY_STATUS.VERIFIED_SOURCE
  },
  {
    requirementCode: 'US_CBP_ORIGIN_MARKING',
    title: 'U.S. Country of Origin Marking (19 CFR Part 134)',
    category: 'LABELLING_AND_PACKAGING',
    description: 'Imported articles entering the U.S. must be legibly and permanently marked in English with the country of origin.',
    countryCode: 'US',
    countryName: 'United States',
    hsPrefixes: [],
    applicabilityConditions: ['Applies to all physical goods imported into the United States'],
    requiredDocuments: ['CERTIFICATE_OF_ORIGIN'],
    responsibleAuthority: 'U.S. Customs and Border Protection (CBP)',
    officialSourceUrl: 'https://www.cbp.gov/trade/rulings/informed-compliance-publications',
    sourceName: 'CBP Informed Compliance Publications',
    sourcePublicationDate: new Date('2025-01-01T00:00:00Z'),
    verificationStatus: DATA_QUALITY_STATUS.VERIFIED_SOURCE
  },
  {
    requirementCode: 'GLOBAL_ISPM15_WOOD_PACKAGING',
    title: 'ISPM-15 Wood Packaging Material Compliance',
    category: 'LABELLING_AND_PACKAGING',
    description: 'Solid wood pallets, crates, and dunnage used in international trade generally require ISPM-15 heat treatment and IPPC stamp certification.',
    countryCode: 'DE',
    countryName: 'Germany',
    hsPrefixes: [],
    applicabilityConditions: ['Applies whenever shipment uses solid wood crates, pallets, or dunnage'],
    requiredDocuments: ['PACKING_LIST', 'FUMIGATION_CERTIFICATE'],
    responsibleAuthority: 'National Plant Protection Organizations / IPPC',
    officialSourceUrl: 'https://www.ippc.int/en/core-activities/standards-setting/ispms/',
    sourceName: 'IPPC ISPM-15 Standard',
    sourcePublicationDate: new Date('2024-01-01T00:00:00Z'),
    verificationStatus: DATA_QUALITY_STATUS.VERIFIED_SOURCE
  },
  {
    requirementCode: 'AE_MOIAT_ECAS_CONFORMITY',
    title: 'UAE Chamber Certificate of Origin & ECAS Check',
    category: 'ORIGIN_DOCUMENTATION',
    description: 'Shipments to UAE normally require a chamber-certified Certificate of Origin alongside Commercial Invoice and Packing List; regulated products require MoIAT ECAS conformity.',
    countryCode: 'AE',
    countryName: 'United Arab Emirates',
    hsPrefixes: [],
    applicabilityConditions: ['Applies to commercial imports into the UAE customs territory'],
    requiredDocuments: ['COMMERCIAL_INVOICE', 'PACKING_LIST', 'CERTIFICATE_OF_ORIGIN'],
    responsibleAuthority: 'UAE Federal Customs Authority & MoIAT',
    officialSourceUrl: 'https://moiat.gov.ae/en/services/issue-of-certificate-of-conformity-for-products-regulated-under-ecas',
    sourceName: 'UAE Ministry of Industry and Advanced Technology',
    sourcePublicationDate: new Date('2025-01-01T00:00:00Z'),
    verificationStatus: DATA_QUALITY_STATUS.VERIFIED_SOURCE
  }
];

let seeded = false;

export async function ensureBaselineIntelligenceSeeded(countryCacheTtlHours = 168) {
  if (seeded) return;

  for (const ref of BASELINE_HS_REFERENCES) {
    await HSCodeReference.updateOne(
      { hsCode: ref.hsCode, jurisdiction: ref.jurisdiction, nomenclatureVersion: ref.nomenclatureVersion },
      { $setOnInsert: ref },
      { upsert: true }
    ).exec();
  }

  const now = new Date();
  const expiresAt = new Date(now.getTime() + countryCacheTtlHours * 3600 * 1000);
  for (const c of BASELINE_COUNTRIES) {
    await CountryProfile.updateOne(
      { countryCode: c.countryCode },
      { $setOnInsert: { ...c, retrievedAt: now, expiresAt } },
      { upsert: true }
    ).exec();
  }

  for (const req of BASELINE_COMPLIANCE_REQUIREMENTS) {
    await ComplianceRequirement.updateOne(
      { requirementCode: req.requirementCode },
      { $setOnInsert: req },
      { upsert: true }
    ).exec();
  }

  await IntelligenceSource.updateOne(
    { providerKey: 'WCO_HS_REFERENCE', module: 'HS_CODE', jurisdiction: 'GLOBAL', dataVersion: 'HS-2022' },
    {
      $setOnInsert: {
        providerKey: 'WCO_HS_REFERENCE',
        sourceName: 'WCO Harmonized System Nomenclature Reference (2022)',
        sourceUrl: 'https://www.wcoomd.org/en/topics/nomenclature/instrument-and-tools/hs-nomenclature-2022-edition.aspx',
        jurisdiction: 'GLOBAL',
        module: 'HS_CODE',
        dataPeriod: '2022',
        publicationDate: new Date('2022-01-01T00:00:00Z'),
        retrievedAt: now,
        dataVersion: 'HS-2022',
        verificationStatus: DATA_QUALITY_STATUS.VERIFIED_SOURCE,
        licensingNotes: 'International 6-digit headings; full WCO explanatory notes require commercial licensing.'
      }
    },
    { upsert: true }
  ).exec();

  seeded = true;
}

export function resetSeedFlag() {
  seeded = false;
}

export async function recordProviderUsage({
  companyId,
  userId = null,
  module,
  providerKey,
  status,
  cacheHit = false,
  latencyMs = 0,
  errorCode = null
}) {
  try {
    await IntelligenceUsageLog.create({
      companyId,
      userId,
      module,
      providerKey,
      status,
      cacheHit,
      latencyMs,
      errorCode
    });
  } catch {
    // Non-fatal logging failure
  }
}
