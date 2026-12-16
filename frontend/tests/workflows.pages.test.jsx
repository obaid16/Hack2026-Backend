import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import BuyersPage from '@/app/buyers/page';
import DocumentGenerationPage from '@/app/document-generation/page';
import ValidationsPage from '@/app/validations/page';
import { PERMISSIONS } from '@/constants/permissions';

const mockGet = vi.fn();
const mockPost = vi.fn();

let grantedPermissions = [PERMISSIONS.BUYERS_READ];

vi.mock('@/lib/apiClient', () => ({
  apiClient: {
    get: (...args) => mockGet(...args),
    post: (...args) => mockPost(...args),
    patch: vi.fn(),
    delete: vi.fn(),
  },
  downloadProxyFile: vi.fn(),
  setApiCompanyHeader: vi.fn(),
}));

vi.mock('@/context/AuthContext', () => ({
  useAuth: () => ({
    loading: false,
    authenticated: true,
    user: { name: 'Tester', email: 'tester@exportmate.test' },
    memberships: [
      { status: 'ACTIVE', companyId: { _id: 'comp-1', companyName: 'Test Co' }, role: 'COMPANY_OWNER' },
    ],
    activeCompanyId: 'comp-1',
    activeCompany: { _id: 'comp-1', companyName: 'Test Co', country: 'India' },
    activeRole: 'COMPANY_OWNER',
    permissions: grantedPermissions,
    can: (perm) => grantedPermissions.includes(perm),
    switchCompany: vi.fn(),
    logout: vi.fn(),
  }),
}));

vi.mock('@/context/ToastContext', () => ({
  useToast: () => ({
    success: vi.fn(),
    error: vi.fn(),
    warning: vi.fn(),
    info: vi.fn(),
  }),
}));

describe('Operational workflow pages & RBAC enforcement', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('enforces RBAC button visibility and loads buyers list cleanly', async () => {
    grantedPermissions = [PERMISSIONS.BUYERS_READ];
    mockGet.mockResolvedValue({
      data: { buyers: [{ _id: 'b1', buyerName: 'Nordic Trade AB', country: 'Sweden', status: 'ACTIVE' }] },
      meta: { total: 1, totalPages: 1 },
    });

    const { rerender } = render(<BuyersPage />);
    expect(await screen.findByText('Nordic Trade AB')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Add Buyer/i })).not.toBeInTheDocument();

    grantedPermissions = [PERMISSIONS.BUYERS_READ, PERMISSIONS.BUYERS_WRITE];
    rerender(<BuyersPage />);
    expect(screen.getAllByRole('button', { name: /Add Buyer/i }).length).toBeGreaterThan(0);
  });

  it('displays official COO Draft notice whenever CERTIFICATE_OF_ORIGIN_DRAFT is chosen', async () => {
    grantedPermissions = [
      PERMISSIONS.DOCUMENT_GENERATION_VIEW,
      PERMISSIONS.DOCUMENT_GENERATION_CREATE,
    ];
    mockGet.mockResolvedValue({ data: { generatedDocuments: [], supportedTypes: null }, meta: { total: 0, totalPages: 1 } });

    render(<DocumentGenerationPage />);
    const select = await screen.findByDisplayValue('Commercial Invoice');
    fireEvent.change(select, { target: { value: 'CERTIFICATE_OF_ORIGIN_DRAFT' } });

    expect(
      await screen.findByText(/DRAFT — NOT AN OFFICIALLY CERTIFIED CERTIFICATE OF ORIGIN/i)
    ).toBeInTheDocument();
  });

  it('shows STALE alert badge on outdated validation runs', async () => {
    grantedPermissions = [PERMISSIONS.VALIDATIONS_VIEW, PERMISSIONS.VALIDATIONS_CREATE];
    mockGet.mockResolvedValue({
      data: {
        runs: [
          {
            _id: 'run1',
            runNumber: 'VAL-2026-0001',
            validationProfile: 'PRE_SHIPMENT_REVIEW',
            sourceEntityType: 'SHIPMENT',
            overallResult: 'FAILED',
            isStale: true,
            summary: { criticalCount: 1, highCount: 0, totalFindings: 1 },
          },
        ],
      },
      meta: { total: 1, totalPages: 1 },
    });

    render(<ValidationsPage />);
    await waitFor(() => {
      expect(screen.getByText('VAL-2026-0001')).toBeInTheDocument();
      expect(screen.getByText(/STALE/i)).toBeInTheDocument();
    });
  });
});
