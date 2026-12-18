import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import IntelligencePage from '@/app/intelligence/page';
import AutomationPage from '@/app/automation/page';
import OrdersPage from '@/app/orders/page';
import { DataTable } from '@/components/ui/DataTable';
import { ExportInsightsSection } from '@/components/intelligence/ExportInsightsSection';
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
    return <div data-testid="mock-map" />;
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

vi.mock('@/lib/apiClient', () => ({
  apiClient: {
    get: (...args) => mockGet(...args),
    post: (...args) => mockPost(...args),
    patch: vi.fn(),
    delete: vi.fn(),
  },
  setApiCompanyHeader: vi.fn(),
}));

let grantedPermissions = Object.values(PERMISSIONS);
const stableCan = (perm) => grantedPermissions.includes(perm);
const mockAuthState = {
  loading: false,
  authenticated: true,
  user: { name: 'Perf Tester', email: 'perf@exportmate.test' },
  memberships: [
    {
      status: 'ACTIVE',
      companyId: { _id: 'c1', companyName: 'Perf Exports Ltd', country: 'India' },
      role: 'COMPANY_OWNER',
    },
  ],
  activeCompanyId: 'c1',
  activeCompany: { _id: 'c1', companyName: 'Perf Exports Ltd', country: 'India' },
  activeRole: 'COMPANY_OWNER',
  permissions: Object.values(PERMISSIONS),
  can: stableCan,
  switchCompany: vi.fn(),
  refreshSession: vi.fn(),
  logout: vi.fn(),
  logoutAll: vi.fn(),
};

vi.mock('@/context/AuthContext', () => ({
  useAuth: () => mockAuthState,
}));

vi.mock('@/context/ToastContext', () => ({
  useToast: () => ({
    success: vi.fn(),
    error: vi.fn(),
    warning: vi.fn(),
    info: vi.fn(),
  }),
}));

describe('Phase 10 Stage 4 Task 1 – Frontend Performance Optimization', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    grantedPermissions = Object.values(PERMISSIONS);
    mockPathname = '/intelligence';
    mockSearchParams = new URLSearchParams();
    window.history.replaceState(null, '', '/');
    mockGet.mockResolvedValue({ data: {}, meta: { total: 0, totalPages: 1 } });
    mockPost.mockResolvedValue({ data: {} });
  });

  afterEach(() => {
    vi.useRealTimers();
    cleanup();
  });

  it('1. DataTable debounces search input (~300ms), keeps input responsive, and cancels stale pending timers', () => {
    vi.useFakeTimers();
    const onSearchChange = vi.fn();

    const { unmount } = render(
      <DataTable
        columns={[{ key: 'name', label: 'Name' }]}
        rows={[{ _id: '1', name: 'Row 1' }]}
        searchValue=""
        onSearchChange={onSearchChange}
      />
    );

    const input = screen.getByRole('searchbox');

    // Rapid typing across 4 keystrokes
    fireEvent.change(input, { target: { value: 'c' } });
    expect(input).toHaveValue('c');
    act(() => vi.advanceTimersByTime(100));

    fireEvent.change(input, { target: { value: 'co' } });
    expect(input).toHaveValue('co');
    act(() => vi.advanceTimersByTime(100));

    fireEvent.change(input, { target: { value: 'cot' } });
    expect(input).toHaveValue('cot');
    act(() => vi.advanceTimersByTime(200));

    fireEvent.change(input, { target: { value: 'cotton' } });
    expect(input).toHaveValue('cotton');

    // Prior timers were cancelled so callback still has not fired at 299ms after final keystroke
    act(() => vi.advanceTimersByTime(299));
    expect(onSearchChange).not.toHaveBeenCalled();

    // At 300ms callback fires once with final value only
    act(() => vi.advanceTimersByTime(1));
    expect(onSearchChange).toHaveBeenCalledTimes(1);
    expect(onSearchChange).toHaveBeenCalledWith('cotton');

    // Start a pending timer and unmount: pending callback must be cancelled cleanly
    fireEvent.change(input, { target: { value: 'silk' } });
    unmount();
    act(() => vi.advanceTimersByTime(500));
    expect(onSearchChange).toHaveBeenCalledTimes(1);
  });

  it('2. OrdersPage debounces search, preserves reference list without duplicate /buyers calls, resets pagination, and ignores stale search responses', async () => {
    let resolveSlowSearch;
    let resolveFastSearch;

    mockPathname = '/orders';
    mockGet.mockImplementation((url, config = {}) => {
      if (url === '/buyers') {
        return Promise.resolve({ data: { buyers: [{ _id: 'b1', buyerName: 'Nordic Buyer' }] } });
      }
      if (url === '/orders') {
        const q = config?.params?.search;
        if (q === 'SLOW') {
          return new Promise((resolve) => {
            resolveSlowSearch = resolve;
          });
        }
        if (q === 'FAST') {
          return new Promise((resolve) => {
            resolveFastSearch = resolve;
          });
        }
        return Promise.resolve({
          data: {
            orders: [{ _id: 'o0', orderNumber: 'ORD-INIT', orderStatus: 'DRAFT', totalAmount: 100 }],
          },
          meta: { total: 30, totalPages: 2 },
        });
      }
      return Promise.resolve({ data: { notifications: [] } });
    });

    render(<OrdersPage />);
    expect(await screen.findByText('ORD-INIT')).toBeInTheDocument();

    const initialBuyersCalls = mockGet.mock.calls.filter(([u]) => u === '/buyers').length;
    expect(initialBuyersCalls).toBe(1);

    // Move to page 2 -> /orders fetches page 2, /buyers is NOT re-fetched
    fireEvent.click(screen.getByRole('button', { name: /Next/i }));
    await waitFor(() => {
      expect(mockGet).toHaveBeenCalledWith('/orders', expect.objectContaining({
        params: expect.objectContaining({ page: 2, limit: 15 }),
      }));
    });
    expect(mockGet.mock.calls.filter(([u]) => u === '/buyers').length).toBe(1);

    // Trigger first debounced search ('SLOW')
    const searchInput = screen.getByPlaceholderText(/Search order or PO number/i);
    fireEvent.change(searchInput, { target: { value: 'SL' } });
    fireEvent.change(searchInput, { target: { value: 'SLOW' } });
    await waitFor(() => {
      expect(typeof resolveSlowSearch).toBe('function');
    }, { timeout: 1500 });

    // Pagination must have reset to page 1 when search changed
    expect(mockGet).toHaveBeenLastCalledWith('/orders', expect.objectContaining({
      params: expect.objectContaining({ page: 1, search: 'SLOW' }),
    }));
    // /buyers still only fetched once
    expect(mockGet.mock.calls.filter(([u]) => u === '/buyers').length).toBe(1);

    // Trigger newer debounced search ('FAST') before 'SLOW' finishes
    fireEvent.change(searchInput, { target: { value: 'FAST' } });
    await waitFor(() => {
      expect(typeof resolveFastSearch).toBe('function');
    }, { timeout: 1500 });

    // Newer 'FAST' resolves first
    await act(async () => {
      resolveFastSearch({
        data: { orders: [{ _id: 'o2', orderNumber: 'ORD-FAST-RESULT', orderStatus: 'DRAFT', totalAmount: 200 }] },
        meta: { total: 1, totalPages: 1 },
      });
    });
    expect(await screen.findByText('ORD-FAST-RESULT')).toBeInTheDocument();

    // Older 'SLOW' resolves late -> must be ignored so 'ORD-FAST-RESULT' stays visible
    await act(async () => {
      resolveSlowSearch({
        data: { orders: [{ _id: 'o1', orderNumber: 'ORD-STALE-SLOW', orderStatus: 'DRAFT', totalAmount: 50 }] },
        meta: { total: 1, totalPages: 1 },
      });
    });
    expect(screen.getByText('ORD-FAST-RESULT')).toBeInTheDocument();
    expect(screen.queryByText('ORD-STALE-SLOW')).not.toBeInTheDocument();
  });

  it('3. IntelligencePage lazy-loads active tab only, caches across tab switches, preserves query sync, and enforces RBAC', async () => {
    mockPathname = '/intelligence';
    const workspaceUrls = () =>
      mockGet.mock.calls
        .map(([u]) => u)
        .filter((u) => u !== '/notifications');

    const { unmount } = render(<IntelligencePage />);

    // Initial default tab ('hs') loads only 3 workspace endpoints instead of 12
    await waitFor(() => {
      expect(workspaceUrls()).toContain('/intelligence/hs-codes/recommendations');
    });
    expect(workspaceUrls().sort()).toEqual([
      '/intelligence/countries',
      '/intelligence/hs-codes/recommendations',
      '/products',
    ]);
    expect(workspaceUrls().length).toBe(3);

    // Switch to Costing tab -> loads only costing endpoints (2 new calls)
    fireEvent.click(screen.getByRole('tab', { name: /Export Costing & FX/i }));
    await waitFor(() => {
      expect(workspaceUrls()).toContain('/intelligence/cost-estimates');
    });
    expect(window.location.search).toBe('?tab=costing');
    expect(workspaceUrls().length).toBe(5);

    // Switching back to HS and Costing makes zero additional requests (cached)
    const countBeforeSwitch = workspaceUrls().length;
    fireEvent.click(screen.getByRole('tab', { name: /HS Code Assistant/i }));
    fireEvent.click(screen.getByRole('tab', { name: /Export Costing & FX/i }));
    await new Promise((r) => setTimeout(r, 50));
    expect(workspaceUrls().length).toBe(countBeforeSwitch);

    // Explicit Refresh Tab reloads only active costing endpoints (+2 calls = 7)
    fireEvent.click(screen.getByRole('button', { name: /Refresh Tab/i }));
    await waitFor(() => {
      expect(workspaceUrls().length).toBe(7);
    });
    unmount();

    // Restricted RBAC (only INTELLIGENCE_MARKET_VIEW): skips unauthorized endpoints
    mockGet.mockClear();
    grantedPermissions = [PERMISSIONS.INTELLIGENCE_MARKET_VIEW];
    window.history.replaceState(null, '', '/intelligence');
    render(<IntelligencePage />);
    await waitFor(() => {
      expect(workspaceUrls()).toEqual(['/intelligence/market-research']);
    });
    expect(screen.queryByRole('tab', { name: /Export Costing & FX/i })).not.toBeInTheDocument();
  });

  it('4. AutomationPage lazy-loads active tab only, prevents duplicate fetches on revisit, preserves query sync, and enforces RBAC', async () => {
    mockPathname = '/automation';
    const workspaceCalls = () =>
      mockGet.mock.calls.filter(([u, cfg]) => !(u === '/notifications' && cfg?.params?.limit === 6));

    const { unmount } = render(<AutomationPage />);

    // Initial default tab ('notifications') loads only 2 workspace endpoints (/notifications limit 25 + /reminders) instead of 12
    await waitFor(() => {
      expect(workspaceCalls().map(([u]) => u)).toContain('/reminders');
    });
    expect(workspaceCalls().map(([u]) => u).sort()).toEqual(['/notifications', '/reminders']);
    expect(workspaceCalls().length).toBe(2);

    // Switch to Workflows tab -> loads workflows & executions (2 new calls)
    fireEvent.click(screen.getByRole('tab', { name: /Workflows/i }));
    await waitFor(() => {
      expect(workspaceCalls().map(([u]) => u)).toContain('/automation/workflows');
    });
    expect(window.location.search).toBe('?tab=workflows');
    expect(workspaceCalls().length).toBe(4);

    // Repeated switching between cached tabs makes zero new requests
    fireEvent.click(screen.getByRole('tab', { name: /Notifications & Reminders/i }));
    fireEvent.click(screen.getByRole('tab', { name: /Workflows/i }));
    await new Promise((r) => setTimeout(r, 50));
    expect(workspaceCalls().length).toBe(4);

    // Sync All refreshes only the active tab (+2 calls = 6)
    fireEvent.click(screen.getByRole('button', { name: /Sync All/i }));
    await waitFor(() => {
      expect(workspaceCalls().length).toBe(6);
    });
    unmount();

    // Restricted RBAC (only AUTOMATION_VIEW): defaults to workflows tab without fetching restricted modules
    mockGet.mockClear();
    grantedPermissions = [PERMISSIONS.AUTOMATION_VIEW];
    window.history.replaceState(null, '', '/automation');
    render(<AutomationPage />);
    await waitFor(() => {
      expect(workspaceCalls().map(([u]) => u).sort()).toEqual([
        '/automation/workflows',
        '/automation/workflows/executions',
      ]);
    });
    expect(screen.queryByRole('tab', { name: /Webhooks/i })).not.toBeInTheDocument();
  });

  it('5. ExportInsightsSection avoids duplicate initial POST requests despite unstable toast object references', async () => {
    mockPost.mockResolvedValue({
      data: {
        executiveSummary: 'Insights summary',
        keyMetrics: { totalShipments: 1 },
      },
    });

    render(<ExportInsightsSection products={[]} countries={[]} />);

    await waitFor(() => {
      expect(mockPost).toHaveBeenCalledTimes(1);
    });
    // Wait a tick to ensure post-fetch state update did not trigger a duplicate POST
    await new Promise((r) => setTimeout(r, 50));
    expect(mockPost).toHaveBeenCalledTimes(1);
  });
});
