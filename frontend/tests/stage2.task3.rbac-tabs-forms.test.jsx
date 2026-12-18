import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import DashboardPage from '@/app/dashboard/page';
import IntelligencePage from '@/app/intelligence/page';
import AutomationPage from '@/app/automation/page';
import AiAssistantPage from '@/app/ai-assistant/page';
import BuyersPage from '@/app/buyers/page';
import ProductsPage from '@/app/products/page';
import EnquiriesPage from '@/app/enquiries/page';
import OrdersPage from '@/app/orders/page';
import ShipmentsPage from '@/app/shipments/page';
import { ExportInsightsSection } from '@/components/intelligence/ExportInsightsSection';
import { AppShell } from '@/components/layout/AppShell';
import { PERMISSIONS } from '@/constants/permissions';

let mockSearchParams = new URLSearchParams();
let mockPathname = '/intelligence';

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    refresh: vi.fn(),
    back: vi.fn(),
  }),
  usePathname: () => mockPathname,
  useSearchParams: () => mockSearchParams,
}));

vi.mock('next/dynamic', () => ({
  default: () => function MockMap() {
    return <div data-testid="mock-trade-map" />;
  },
}));

vi.mock('recharts', () => ({
  ResponsiveContainer: ({ children }) => <div>{children}</div>,
  AreaChart: ({ children }) => <svg>{children}</svg>,
  Area: () => null,
  PieChart: ({ children }) => <svg>{children}</svg>,
  Pie: () => null,
  Cell: () => null,
  BarChart: ({ children }) => <svg>{children}</svg>,
  Bar: () => null,
  CartesianGrid: () => null,
  XAxis: () => null,
  YAxis: () => null,
  Tooltip: () => null,
}));

const mockGet = vi.fn();
const mockPost = vi.fn();
const mockPatch = vi.fn();
const mockDelete = vi.fn();

vi.mock('@/lib/apiClient', () => ({
  apiClient: {
    get: (...args) => mockGet(...args),
    post: (...args) => mockPost(...args),
    patch: (...args) => mockPatch(...args),
    delete: (...args) => mockDelete(...args),
  },
  setApiCompanyHeader: vi.fn(),
}));

let grantedPermissions = Object.values(PERMISSIONS);
const stableCan = (perm) => grantedPermissions.includes(perm);
const noop = () => {};
const mockAuthState = {
  loading: false,
  authenticated: true,
  user: { name: 'QA Tester', email: 'qa@exportmate.test' },
  memberships: [
    {
      status: 'ACTIVE',
      companyId: { _id: 'c1', companyName: 'QA Exports Ltd', country: 'India' },
      role: 'COMPANY_OWNER',
    },
  ],
  activeCompanyId: 'c1',
  activeCompany: {
    _id: 'c1',
    companyName: 'QA Exports Ltd',
    country: 'India',
    settings: { defaultCurrency: 'USD' },
  },
  activeRole: 'COMPANY_OWNER',
  permissions: Object.values(PERMISSIONS),
  can: stableCan,
  switchCompany: noop,
  refreshSession: noop,
  logout: noop,
  logoutAll: noop,
};

vi.mock('@/context/AuthContext', () => ({
  useAuth: () => mockAuthState,
}));

const mockToast = {
  success: vi.fn(),
  error: vi.fn(),
  warning: vi.fn(),
  info: vi.fn(),
};

vi.mock('@/context/ToastContext', () => ({
  useToast: () => mockToast,
}));

describe('Phase 10 Stage 2 Task 3 – RBAC, URL Tab Sync, Forms & AppShell', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    grantedPermissions = Object.values(PERMISSIONS);
    mockSearchParams = new URLSearchParams();
    mockPathname = '/intelligence';
    window.history.replaceState(null, '', '/');
    mockGet.mockResolvedValue({ data: {}, meta: { total: 0, totalPages: 1 } });
    mockPost.mockResolvedValue({ data: {} });
  });

  it('1-2. Dashboard, ExportInsights, Intelligence, and Automation enforce RBAC visibility and avoid restricted API calls', async () => {
    // Viewer with only SHIPMENTS_READ and NOTIFICATIONS_VIEW
    grantedPermissions = [PERMISSIONS.SHIPMENTS_READ, PERMISSIONS.NOTIFICATIONS_VIEW];

    mockPathname = '/dashboard';
    render(<DashboardPage />);
    expect(await screen.findByText(/Needs Attention/i)).toBeInTheDocument();
    // Write Quick Actions & Assistant controls hidden / restricted
    expect(screen.queryByRole('link', { name: /Create New Enquiry/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Add Buyer/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Ask AI Copilot/i })).not.toBeInTheDocument();
    expect(
      screen.getByText(/AI Export Copilot queries require AI assistant access permissions/i)
    ).toBeInTheDocument();
    // Only SHIPMENTS_READ API call was fired from loadDashboard
    const dashboardUrls = mockGet.mock.calls.map(([u]) => u);
    expect(dashboardUrls).toContain('/shipments');
    expect(dashboardUrls).not.toContain('/orders');
    expect(dashboardUrls).not.toContain('/quotations');

    // ExportInsightsSection without INTELLIGENCE_MARKET_VIEW makes zero API calls
    mockGet.mockClear();
    mockPost.mockClear();
    render(<ExportInsightsSection products={[]} countries={[]} />);
    expect(
      screen.getByText(/Your role does not have permission to view AI Export Insights/i)
    ).toBeInTheDocument();
    expect(mockPost).not.toHaveBeenCalled();

    // IntelligencePage with only INTELLIGENCE_HS_VIEW only fetches HS recommendations and hides Costing/Market/Risk tabs
    mockGet.mockClear();
    grantedPermissions = [PERMISSIONS.INTELLIGENCE_HS_VIEW];
    mockPathname = '/intelligence';
    render(<IntelligencePage />);
    await waitFor(() => {
      expect(mockGet).toHaveBeenCalledWith('/intelligence/hs-codes/recommendations', {
        params: { limit: 20 },
      });
    });
    const intelUrls = mockGet.mock.calls.map(([u]) => u);
    expect(intelUrls).not.toContain('/intelligence/cost-estimates');
    expect(intelUrls).not.toContain('/intelligence/market-research');
    expect(intelUrls).not.toContain('/intelligence/risk-assessments');
    expect(intelUrls).not.toContain('/intelligence/assistant/conversations');
    expect(screen.queryByRole('tab', { name: /Export Costing & FX/i })).not.toBeInTheDocument();

    // AutomationPage with only NOTIFICATIONS_VIEW & AUTOMATION_VIEW avoids webhook/email/logistics/comm fetches and hides write forms
    mockGet.mockClear();
    grantedPermissions = [PERMISSIONS.NOTIFICATIONS_VIEW, PERMISSIONS.AUTOMATION_VIEW];
    mockPathname = '/automation';
    render(<AutomationPage />);
    await waitFor(() => {
      expect(mockGet).toHaveBeenCalledWith('/notifications', { params: { limit: 25 } });
    });
    const autoUrls = mockGet.mock.calls.map(([u]) => u);
    expect(autoUrls).not.toContain('/integrations/webhooks');
    expect(autoUrls).not.toContain('/integrations/email/connections');
    expect(autoUrls).not.toContain('/communications');
    expect(screen.queryByRole('tab', { name: /^Webhooks$/i })).not.toBeInTheDocument();
    expect(screen.queryByPlaceholderText(/Follow up buyer on LC draft/i)).not.toBeInTheDocument();
  });

  it('3-4-5. Query parameter tabs select direct URL tab, handle invalid tabs safely, and sync browser Back/Forward', async () => {
    // Direct valid tab on IntelligencePage
    mockPathname = '/intelligence';
    mockSearchParams = new URLSearchParams('tab=costing');
    window.history.replaceState(null, '', '/intelligence?tab=costing');

    const { unmount } = render(<IntelligencePage />);
    expect(await screen.findByText(/Export Costing & Margin Calculator/i)).toBeInTheDocument();

    // Clicking tab pushes URL query param
    fireEvent.click(screen.getByRole('tab', { name: /Market Intelligence/i }));
    expect(await screen.findByText(/International Market Intelligence/i)).toBeInTheDocument();
    expect(window.location.search).toBe('?tab=market');

    // Simulate browser Back to ?tab=costing
    window.history.replaceState(null, '', '/intelligence?tab=costing');
    fireEvent(window, new PopStateEvent('popstate'));
    expect(await screen.findByText(/Export Costing & Margin Calculator/i)).toBeInTheDocument();
    unmount();

    // Invalid query param on AutomationPage falls back cleanly to default notifications tab
    mockPathname = '/automation';
    mockSearchParams = new URLSearchParams('tab=does_not_exist');
    window.history.replaceState(null, '', '/automation?tab=does_not_exist');
    const { unmount: unmountAuto } = render(<AutomationPage />);
    expect(await screen.findByText(/Notifications Feed/i)).toBeInTheDocument();
    unmountAuto();

    // Direct analyzer tab on AiAssistantPage & popstate back to chat
    mockPathname = '/ai-assistant';
    mockSearchParams = new URLSearchParams('tab=analyzer');
    window.history.replaceState(null, '', '/ai-assistant?tab=analyzer');
    render(<AiAssistantPage />);
    expect(
      await screen.findByText(/Select Documents \(0\/6\)/i)
    ).toBeInTheDocument();

    window.history.replaceState(null, '', '/ai-assistant?tab=chat');
    fireEvent(window, new PopStateEvent('popstate'));
    expect(await screen.findByPlaceholderText(/Ask ExportMate Copilot/i)).toBeInTheDocument();
  });

  it('6. Business and Intelligence forms expose all editable payload fields visibly and submit exact user values', async () => {
    // BuyersPage exposes website & contact person fields
    mockPathname = '/buyers';
    const { unmount: unmountBuyers } = render(<BuyersPage />);
    fireEvent.click(await screen.findByRole('button', { name: /Add Buyer/i }));
    fireEvent.change(screen.getByLabelText(/Website/i), {
      target: { value: 'https://buyer.example.com' },
    });
    fireEvent.change(screen.getByLabelText(/Contact Person Name/i), {
      target: { value: 'Lena Meyer' },
    });
    fireEvent.change(screen.getByLabelText(/Contact Person Email/i), {
      target: { value: 'lena@buyer.example.com' },
    });
    const buyerInputs = screen.getAllByRole('textbox');
    fireEvent.change(buyerInputs[1], { target: { value: 'Nordic Buyer GmbH' } }); // Buyer Name
    fireEvent.change(buyerInputs[3], { target: { value: 'Germany' } }); // Country
    fireEvent.click(screen.getByRole('button', { name: /Create Buyer/i }));
    await waitFor(() => {
      expect(mockPost).toHaveBeenCalledWith(
        '/buyers',
        expect.objectContaining({
          website: 'https://buyer.example.com',
          contactPerson: { name: 'Lena Meyer', email: 'lena@buyer.example.com' },
        })
      );
    });
    unmountBuyers();

    // ProductsPage exposes Composition & Status visibly
    mockPost.mockClear();
    mockPathname = '/products';
    const { unmount: unmountProducts } = render(<ProductsPage />);
    fireEvent.click(await screen.findByRole('button', { name: /Add Product/i }));
    expect(screen.getByLabelText(/^Composition$/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^Status$/i)).toBeInTheDocument();
    unmountProducts();

    // EnquiriesPage exposes Currency, Priority, Target Price & Notes visibly
    mockPathname = '/enquiries';
    const { unmount: unmountEnq } = render(<EnquiriesPage />);
    fireEvent.click(await screen.findByRole('button', { name: /New Enquiry/i }));
    expect(await screen.findByLabelText(/Currency \*/i)).toHaveValue('USD');
    expect(screen.getByLabelText(/^Priority$/i)).toHaveValue('MEDIUM');
    expect(screen.getByLabelText(/Target Price \(optional\)/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Notes \(optional\)/i)).toBeInTheDocument();
    unmountEnq();

    // OrdersPage Create modal exposes Incoterm visibly
    mockPathname = '/orders';
    const { unmount: unmountOrders } = render(<OrdersPage />);
    fireEvent.click(await screen.findByRole('button', { name: /Create Order/i }));
    expect(await screen.findByLabelText(/^Incoterm$/i)).toHaveValue('FOB');
    unmountOrders();

    // ShipmentsPage Create modal exposes Origin Port, Destination Port, Incoterm, Container Number & enforces order-or-buyer rule
    mockPathname = '/shipments';
    const { unmount: unmountShipments } = render(<ShipmentsPage />);
    fireEvent.click(await screen.findByRole('button', { name: /New Shipment/i }));
    expect(await screen.findByLabelText(/Origin Port/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Destination Port/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^Incoterm$/i)).toHaveValue('FOB');
    expect(screen.getByLabelText(/Container Number/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Create Shipment/i }));
    expect(mockToast.error).toHaveBeenCalledWith(
      'Select a Linked Order or Buyer to create a shipment.'
    );
    expect(mockPost).not.toHaveBeenCalled();
    unmountShipments();

    // IntelligencePage exposes Selling Currency, Insurance Charges, and Market Origin Country
    mockPathname = '/intelligence';
    mockSearchParams = new URLSearchParams('tab=costing');
    window.history.replaceState(null, '', '/intelligence?tab=costing');
    render(<IntelligencePage />);
    expect(await screen.findByLabelText(/Selling Currency/i)).toHaveValue('USD');
    expect(screen.getByLabelText(/Insurance Charges/i)).toHaveValue(6000);
    fireEvent.click(screen.getByRole('tab', { name: /Market Intelligence/i }));
    expect(await screen.findByLabelText(/Market research origin country/i)).toHaveValue('India');
  });

  it('7. AppShell does not render the nonfunctional interface language selector', async () => {
    mockPathname = '/dashboard';
    render(
      <AppShell title="Test Workspace">
        <div>Workspace Content</div>
      </AppShell>
    );
    await waitFor(() => {
      expect(mockGet).toHaveBeenCalledWith('/notifications', { params: { limit: 6 } });
    });
    expect(screen.queryByLabelText(/Interface language/i)).not.toBeInTheDocument();
    expect(screen.queryByDisplayValue('EN')).not.toBeInTheDocument();
  });

  it('8. AppShell no-active-company fallback renders cleanly without obsolete demo references', () => {
    mockPathname = '/orders';
    const prevCompanyId = mockAuthState.activeCompanyId;
    const prevCompany = mockAuthState.activeCompany;
    mockAuthState.activeCompanyId = null;
    mockAuthState.activeCompany = null;
    try {
      render(
        <AppShell title="Export Orders">
          <div>Orders Content</div>
        </AppShell>
      );
      expect(screen.getByText(/Your account does not have an active company workspace yet/i)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Initialize Sample Workspace/i })).toBeEnabled();
      expect(screen.getByRole('link', { name: /Set Up Manually/i })).toHaveAttribute('href', '/company');
      expect(screen.queryByRole('button', { name: /Open Pre-Seeded Demo/i })).not.toBeInTheDocument();
    } finally {
      mockAuthState.activeCompanyId = prevCompanyId;
      mockAuthState.activeCompany = prevCompany;
    }
  });
});
