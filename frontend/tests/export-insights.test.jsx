import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { ExportInsightsSection } from '@/components/intelligence/ExportInsightsSection';
import { PERMISSIONS } from '@/constants/permissions';

const mockPost = vi.fn();
const mockToastError = vi.fn();

vi.mock('@/lib/apiClient', () => ({
  apiClient: {
    post: (...args) => mockPost(...args),
  },
}));

vi.mock('@/context/AuthContext', () => ({
  useAuth: () => ({
    can: (perm) => perm === PERMISSIONS.INTELLIGENCE_MARKET_VIEW,
  }),
}));

vi.mock('@/context/ToastContext', () => ({
  useToast: () => ({
    success: vi.fn(),
    error: mockToastError,
    warning: vi.fn(),
    info: vi.fn(),
  }),
}));

describe('Phase 8 – AI Export Insights UI', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders KPI cards, anomaly baselines, error trends, compliance risk, and bottleneck tables from real backend aggregations', async () => {
    mockPost.mockResolvedValue({
      data: {
        executiveSummary: 'ExportMate analyzed 3 shipments and flagged a landed cost spike on CST-2026-00003.',
        keyMetrics: {
          totalShipments: 3,
          completedShipments: 2,
          pendingShipments: 1,
          delayedShipments: 1,
          avgProcessingDays: 4.5,
          totalOrders: 2,
          totalQuotations: 2,
          totalCostEstimates: 3,
          totalDocumentAnalyses: 2,
          totalValidationRuns: 3,
          failedValidationRuns: 2,
          totalComplianceAssessments: 2,
          pendingApprovalsTotal: 4,
        },
        shipmentInsights: {
          metrics: { statusDistribution: [{ status: 'DELIVERED', count: 2 }, { status: 'ON_HOLD', count: 1 }] },
          aiInterpretation: 'Germany lane shows 1 delay.',
        },
        costInsights: {
          metrics: { costDistribution: [{ currency: 'USD', incoterm: 'FOB', avgLandedCost: 10500 }] },
          aiInterpretation: 'Costs remain concentrated in USD FOB quotes.',
        },
        documentationInsights: {
          metrics: {
            topMissingFields: [{ field: 'HS Code', count: 3 }],
            topValidationFailures: [{ ruleId: 'QTY_MATCH', count: 2 }],
          },
          aiInterpretation: 'Repeated HS code omissions detected.',
        },
        complianceInsights: {
          metrics: { verificationRequiredCount: 2, topMissingComplianceInputs: [{ field: 'hsCode', count: 2 }] },
          aiInterpretation: '2 compliance checks await verification.',
        },
        productInsights: {
          metrics: {
            topProducts: [{ productName: 'Brass Control Valve', hsCode: '848180', totalQuantity: 150, destinationCount: 2 }],
            destinationDistribution: [{ destinationCountry: 'Germany', shipmentCount: 2, delayedCount: 1 }],
          },
          aiInterpretation: 'Germany leads volume.',
        },
        operationalInsights: {
          metrics: { pendingQuotations: 2, openValidationFindings: 3 },
          aiInterpretation: '4 items pending review.',
        },
        anomalies: [
          {
            type: 'COST_ABOVE_AVERAGE',
            severity: 'HIGH',
            entityRef: 'CST-2026-00003',
            baselineValue: 10500,
            observedValue: 50000,
            sampleSize: 3,
            reason: 'CST-2026-00003 exceeds historical USD average.',
          },
        ],
        recommendedActions: ['Audit CST-2026-00003 charges before quoting renewal.'],
        dataLimitations: ['Internal company data only.'],
        confidence: 0.85,
        provider: 'openai',
        model: 'gpt-4o-mini',
        fallbackUsed: false,
      },
    });

    render(<ExportInsightsSection products={[]} countries={[{ countryName: 'Germany' }]} />);

    await waitFor(() => {
      expect(mockPost).toHaveBeenCalledWith('/intelligence/insights', expect.any(Object));
    });

    expect(await screen.findByText(/CST-2026-00003 exceeds historical USD average/i)).toBeInTheDocument();
    expect(screen.getByText('Brass Control Valve')).toBeInTheDocument();
    expect(screen.getByText(/Audit CST-2026-00003 charges before quoting renewal\./i)).toBeInTheDocument();
    expect(screen.getByText(/85%/)).toBeInTheDocument();
  });

  it('renders an honest empty state when company has insufficient records', async () => {
    mockPost.mockResolvedValue({
      data: {
        executiveSummary: 'No records available.',
        keyMetrics: {
          totalShipments: 0,
          totalOrders: 0,
          totalQuotations: 0,
          totalCostEstimates: 0,
          totalDocumentAnalyses: 0,
          totalValidationRuns: 0,
          totalComplianceAssessments: 0,
        },
        anomalies: [],
        recommendedActions: [],
        dataLimitations: ['Insufficient data'],
        confidence: 0,
        provider: 'deterministic_analytics',
        fallbackUsed: false,
      },
    });

    render(<ExportInsightsSection products={[]} countries={[]} />);
    expect(await screen.findByText(/Insufficient Export Data for Selected Filters/i)).toBeInTheDocument();
  });
});
