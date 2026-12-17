import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ComplianceCheckerSection } from '@/components/intelligence/ComplianceCheckerSection';
import { PERMISSIONS } from '@/constants/permissions';

const mockGet = vi.fn();
const mockPost = vi.fn();
const mockToastSuccess = vi.fn();
const mockToastError = vi.fn();

vi.mock('@/lib/apiClient', () => ({
  apiClient: {
    get: (...args) => mockGet(...args),
    post: (...args) => mockPost(...args),
  },
}));

vi.mock('@/context/AuthContext', () => ({
  useAuth: () => ({
    can: (perm) => perm === PERMISSIONS.INTELLIGENCE_COMPLIANCE_ASSESS,
  }),
}));

vi.mock('@/context/ToastContext', () => ({
  useToast: () => ({
    success: mockToastSuccess,
    error: mockToastError,
    warning: vi.fn(),
    info: vi.fn(),
  }),
}));

describe('Phase 7 – Intelligent Export Compliance Checker UI', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('runs transaction compliance check, displays severity findings, VERIFICATION_REQUIRED warnings, missing checklist, and official sources', async () => {
    mockPost.mockResolvedValue({
      data: {
        assessmentId: 'cmp-1',
        assessmentNumber: 'CMP-2026-00010',
        overallStatus: 'ACTION_REQUIRED',
        executiveSummary: 'Missing Packing List and unverified destination regulations for Ruritania.',
        complianceScore: null,
        complianceScoreMethodology: 'Withheld (VERIFICATION_REQUIRED): Destination regulatory sources unavailable.',
        verifiedFindings: [],
        documentFindings: [
          {
            category: 'DOCUMENT_COMPLIANCE',
            severity: 'HIGH',
            description: 'Expected core export document missing: Packing List.',
            evidence: 'Attached categories: [COMMERCIAL_INVOICE]',
            affectedTarget: 'Packing List',
            recommendedAction: 'Upload or generate a verified Packing List.',
            verificationStatus: 'DETERMINISTIC_TRANSACTION_CHECK',
          },
        ],
        productFindings: [],
        destinationFindings: [
          {
            category: 'DESTINATION_COMPLIANCE',
            severity: 'HIGH',
            description: 'Verified regulatory source data is unavailable for Ruritania.',
            evidence: 'providerStatus=DATA_NOT_AVAILABLE',
            affectedTarget: 'Ruritania',
            recommendedAction: 'Confirm import requirements with destination customs broker.',
            verificationStatus: 'VERIFICATION_REQUIRED',
          },
        ],
        shipmentFindings: [],
        riskIndicators: [],
        missingInformation: ['document:PACKING_LIST'],
        recommendedActions: ['Upload or generate a verified Packing List.'],
        verificationRequired: [
          {
            area: 'DESTINATION_REGULATIONS',
            status: 'VERIFICATION_REQUIRED',
            reason: 'No verified regulatory source found for Ruritania.',
          },
        ],
        officialSources: [
          {
            sourceName: 'German Customs Portal',
            sourceUrl: 'https://www.zoll.de/',
            lastVerifiedDate: '2025-01-01T00:00:00Z',
          },
        ],
        provider: 'openai',
        model: 'gpt-4o-mini',
        fallbackUsed: false,
      },
    });

    const onRefresh = vi.fn();
    render(
      <ComplianceCheckerSection
        products={[{ _id: 'p1', productName: 'Brass Valve', selectedHsCode: '848180' }]}
        shipments={[]}
        documents={[{ _id: 'd1', documentTitle: 'CI-1', category: 'COMMERCIAL_INVOICE' }]}
        countries={[{ countryCode: 'DE', countryName: 'Germany' }]}
        assessments={[]}
        onRefresh={onRefresh}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /Run Compliance Check/i }));

    await waitFor(() => {
      expect(mockPost).toHaveBeenCalledWith(
        '/intelligence/compliance/check',
        expect.objectContaining({
          originCountry: 'India',
          destinationCountry: 'Germany',
        })
      );
    });

    expect(await screen.findByText(/Compliance Assessment Report/i)).toBeInTheDocument();
    expect(screen.getByText(/Score: VERIFICATION_REQUIRED/i)).toBeInTheDocument();
    expect(screen.getByText(/VERIFICATION_REQUIRED — Manual Regulatory Confirmation Needed/i)).toBeInTheDocument();
    expect(screen.getByText(/Expected core export document missing: Packing List\./i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /German Customs Portal/i })).toHaveAttribute('href', 'https://www.zoll.de/');
  });
});
