import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { HsCodeAssistantSection } from '@/components/intelligence/HsCodeAssistantSection';
import { PERMISSIONS } from '@/constants/permissions';

const mockGet = vi.fn();
const mockPost = vi.fn();
const mockToastSuccess = vi.fn();
const mockToastError = vi.fn();

let grantedPermissions = [PERMISSIONS.INTELLIGENCE_HS_RECOMMEND, PERMISSIONS.INTELLIGENCE_HS_REVIEW];

vi.mock('@/lib/apiClient', () => ({
  apiClient: {
    get: (...args) => mockGet(...args),
    post: (...args) => mockPost(...args),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}));

vi.mock('@/context/AuthContext', () => ({
  useAuth: () => ({
    can: (perm) => grantedPermissions.includes(perm),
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

describe('Phase 6 – Advanced HS Code Assistant UI', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    grantedPermissions = [PERMISSIONS.INTELLIGENCE_HS_RECOMMEND, PERMISSIONS.INTELLIGENCE_HS_REVIEW];
  });

  it('submits ad-hoc product classification, displays multi-candidate comparison, follow-ups, official sources, and saves to existing product', async () => {
    const products = [{ _id: 'prod-1', productName: 'Cotton Apparel Line A', SKU: 'COT-01' }];
    const countries = [{ countryCode: 'DE', countryName: 'Germany' }];

    mockPost.mockImplementation((url) => {
      if (url === '/intelligence/hs-code/suggest') {
        return Promise.resolve({
          data: {
            recommendationId: 'rec-1',
            recommendationNumber: 'HSR-2026-00010',
            productId: null,
            inputMode: 'AD_HOC',
            status: 'PENDING_REVIEW',
            productSummary: { productName: 'Knitted Cotton Polo' },
            suggestedCodes: [
              {
                hsCode: '610910',
                description: 'T-shirts and vests, knitted, of cotton',
                nomenclatureLevel: 'WCO_HS_6_DIGIT',
                confidence: 0.78,
                reasoning: 'Knitted cotton garment.',
                distinctionFromAlternatives: 'Applies when cotton >= 50%.',
                supportingCharacteristics: ['cotton', 'knitted'],
                sourceName: 'WCO HS 2022',
              },
              {
                hsCode: '610990',
                description: 'T-shirts and vests, knitted, of other textile materials',
                nomenclatureLevel: 'WCO_HS_6_DIGIT',
                confidence: 0.59,
                reasoning: 'Applies for man-made blends.',
                distinctionFromAlternatives: 'Polyester fiber predominates.',
                supportingCharacteristics: ['knitted', 'blend'],
                sourceName: 'WCO HS 2022',
              },
            ],
            codeDescription: 'T-shirts and vests, knitted, of cotton',
            classificationReasoning: { summary: 'Compare fiber composition ratio between 610910 and 610990.' },
            missingInformation: ['compositionRatio'],
            confidence: 0.78,
            uncertainty: { level: 'MEDIUM', reasons: ['Exact fiber percentage not confirmed.'] },
            countrySpecificNotes: {
              internationalNomenclatureLevel: 'WCO Harmonized System (HS 2022)',
              destinationTariffClassification: 'Check EU TARIC 8-10 digit CN extension.',
              bindingRulingDisclaimer: 'Not a legally binding customs ruling.',
            },
            officialSources: [{ title: 'WCO HS Nomenclature 2022', url: 'https://www.wcoomd.org/' }],
            verificationStatus: 'PRELIMINARY_SUGGESTION',
            followUpQuestions: ['What is the exact cotton percentage by weight?'],
            provider: 'openai',
            model: 'gpt-4o-mini',
            fallbackUsed: false,
          },
        });
      }
      if (url === '/intelligence/hs-codes/recommendations/rec-1/review') {
        return Promise.resolve({ data: { review: { appliedToProduct: true } } });
      }
      return Promise.resolve({ data: {} });
    });

    const onRefresh = vi.fn();
    render(
      <HsCodeAssistantSection
        products={products}
        countries={countries}
        hsRecommendations={[]}
        onRefresh={onRefresh}
      />
    );

    fireEvent.change(screen.getByLabelText(/Product Name/i), {
      target: { value: 'Knitted Cotton Polo' },
    });
    fireEvent.change(screen.getByLabelText(/Detailed Product Description/i), {
      target: { value: 'Men knitted cotton shirt' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Analyze HS Classification/i }));

    await waitFor(() => {
      expect(mockPost).toHaveBeenCalledWith(
        '/intelligence/hs-code/suggest',
        expect.objectContaining({
          productName: 'Knitted Cotton Polo',
          destinationCountry: 'Germany',
        })
      );
    });

    expect(await screen.findByText(/Side-by-Side Candidate Comparison/i)).toBeInTheDocument();
    expect(screen.getByText(/What is the exact cotton percentage by weight\?/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /WCO HS Nomenclature 2022/i })).toHaveAttribute(
      'href',
      'https://www.wcoomd.org/'
    );

    // Choose existing product and save top suggestion
    fireEvent.change(screen.getByLabelText(/Target product for saving HS code/i), {
      target: { value: 'prod-1' },
    });
    fireEvent.click(screen.getAllByRole('button', { name: /Save to Product/i })[0]);

    await waitFor(() => {
      expect(mockPost).toHaveBeenCalledWith(
        '/intelligence/hs-codes/recommendations/rec-1/review',
        expect.objectContaining({
          decision: 'APPROVED',
          selectedHsCode: '610910',
          targetProductId: 'prod-1',
        })
      );
    });
  });
});
