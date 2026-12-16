import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import DashboardPage from '@/app/dashboard/page';
import { PERMISSIONS } from '@/constants/permissions';

const mockGet = vi.fn();
const mockPost = vi.fn();

vi.mock('@/lib/apiClient', () => ({
  apiClient: {
    get: (...args) => mockGet(...args),
    post: (...args) => mockPost(...args),
  },
  setApiCompanyHeader: vi.fn(),
}));

vi.mock('next/dynamic', () => ({
  default: () => function MockMap() {
    return <div data-testid="trade-route-map" />;
  },
}));

vi.mock('recharts', () => ({
  ResponsiveContainer: ({ children }) => <div>{children}</div>,
  AreaChart: ({ children }) => <svg>{children}</svg>,
  Area: () => null,
  PieChart: ({ children }) => <svg>{children}</svg>,
  Pie: () => null,
  Cell: () => null,
  CartesianGrid: () => null,
  XAxis: () => null,
  YAxis: () => null,
  Tooltip: () => null,
}));

const stableCan = () => true;
const noop = () => {};
const mockAuthState = {
  loading: false,
  authenticated: true,
  user: { name: 'Tamanna Ansari', email: 'tamanna@exportmate.test' },
  memberships: [
    {
      status: 'ACTIVE',
      companyId: { _id: 'c1', companyName: 'Green Future Tech', country: 'India' },
      role: 'COMPANY_OWNER',
    },
  ],
  activeCompanyId: 'c1',
  activeCompany: {
    _id: 'c1',
    companyName: 'Green Future Tech',
    country: 'India',
    settings: { defaultCurrency: 'USD' },
  },
  activeRole: 'COMPANY_OWNER',
  permissions: Object.values(PERMISSIONS),
  can: stableCan,
  switchCompany: noop,
  logout: noop,
  logoutAll: noop,
};

vi.mock('@/context/AuthContext', () => ({
  useAuth: () => mockAuthState,
}));

const mockToast = { success: noop, error: noop, warning: noop, info: noop };
vi.mock('@/context/ToastContext', () => ({
  useToast: () => mockToast,
}));

describe('Redesigned Dashboard & AI Export Copilot', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGet.mockImplementation((url) => {
      if (url === '/orders') {
        return Promise.resolve({
          data: {
            orders: [
              {
                _id: 'o1',
                orderNumber: 'ORD-2026-001',
                totalAmount: 15000,
                currency: 'USD',
                orderStatus: 'CONFIRMED',
                createdAt: new Date().toISOString(),
                lineItems: [{ productName: 'Organic Cotton Fabric', quantity: 500, unitPrice: 30, lineTotal: 15000 }],
              },
            ],
          },
          meta: { total: 1 },
        });
      }
      if (url === '/shipments') {
        return Promise.resolve({
          data: {
            shipments: [
              {
                _id: 's1',
                shipmentNumber: 'SHP-2026-001',
                originCountry: 'India',
                destinationCountry: 'Germany',
                transportMode: 'SEA',
                shipmentStatus: 'IN_TRANSIT',
                createdAt: new Date().toISOString(),
              },
            ],
          },
          meta: { total: 1 },
        });
      }
      return Promise.resolve({ data: { items: [] }, meta: { total: 0 } });
    });
  });

  it('renders KPI cards, needs attention, quick actions, and live AI Export Copilot', async () => {
    mockPost.mockResolvedValueOnce({
      data: {
        answer: 'For FOB sea exports, prepare Commercial Invoice, Packing List, and Shipping Bill.',
        aiProviderUsed: 'grounded_context_synthesis',
      },
    });

    render(<DashboardPage />);

    expect(await screen.findByText('Active Orders')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Good (Morning|Afternoon|Evening), Tamanna/i })).toBeInTheDocument();
    expect(screen.getByText('Active Shipments')).toBeInTheDocument();
    expect(screen.getByText('Pending Documents')).toBeInTheDocument();
    expect(screen.getByText('Pending Actions')).toBeInTheDocument();
    expect(screen.getByText('Needs Attention')).toBeInTheDocument();
    expect(screen.getByText('Create Enquiry')).toBeInTheDocument();
    expect(screen.getAllByText(/SHP-2026-001/).length).toBeGreaterThanOrEqual(1);

    fireEvent.click(screen.getByText('Explain my pending export tasks.'));

    await waitFor(() => {
      expect(mockPost).toHaveBeenCalledWith('/intelligence/assistant/query', {
        question: 'Explain my pending export tasks.',
      });
      expect(screen.getByText(/For FOB sea exports/i)).toBeInTheDocument();
    });
  });
});
