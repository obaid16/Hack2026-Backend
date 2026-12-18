import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import DashboardPage from '@/app/dashboard/page';
import { PERMISSIONS } from '@/constants/permissions';
import {
  aggregateAmountsByCurrency,
  buildOrderTrendSeriesByCurrency,
  classifyEnquiryPipeline,
  classifyOrderPipeline,
  classifyQuotationPipeline,
  classifyShipmentPipeline,
} from '@/lib/financials';
import { formatCurrency } from '@/lib/format';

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

let grantedPermissions = Object.values(PERMISSIONS);
const stableCan = (perm) => grantedPermissions.includes(perm);
const noop = () => {};
const mockAuthState = {
  loading: false,
  authenticated: true,
  user: { name: 'Finance QA', email: 'finance@exportmate.test' },
  memberships: [
    {
      status: 'ACTIVE',
      companyId: { _id: 'c1', companyName: 'Global Trade Co', country: 'India' },
      role: 'COMPANY_OWNER',
    },
  ],
  activeCompanyId: 'c1',
  activeCompany: {
    _id: 'c1',
    companyName: 'Global Trade Co',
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

const mockToast = { success: noop, error: noop, warning: noop, info: noop };
vi.mock('@/context/ToastContext', () => ({
  useToast: () => mockToast,
}));

describe('Phase 10 Stage 4 Task 2 – Dashboard Financial & Status Accuracy', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    grantedPermissions = Object.values(PERMISSIONS);
    mockGet.mockResolvedValue({ data: { items: [] }, meta: { total: 0 } });
  });

  afterEach(() => {
    cleanup();
  });

  it('1-2. aggregates INR-only and USD-only totals accurately with exact locale symbols and zero currency assumptions', () => {
    const inrOnly = aggregateAmountsByCurrency([
      { _id: '1', totalAmount: 300000, currency: 'INR' },
      { _id: '2', totalAmount: 200000, currency: 'inr' },
    ]);
    expect(inrOnly.totalsByCurrency).toHaveLength(1);
    expect(inrOnly.totalsByCurrency[0].currency).toBe('INR');
    expect(inrOnly.totalsByCurrency[0].total).toBe(500000);
    expect(inrOnly.totalsByCurrency[0].formatted).toContain('₹');
    expect(inrOnly.totalsByCurrency[0].formatted).toContain('5,00,000.00');

    const usdOnly = aggregateAmountsByCurrency([
      { _id: '3', totalAmount: 5000, currency: 'USD' },
    ]);
    expect(usdOnly.totalsByCurrency).toHaveLength(1);
    expect(usdOnly.totalsByCurrency[0].currency).toBe('USD');
    expect(usdOnly.totalsByCurrency[0].total).toBe(5000);
    expect(usdOnly.totalsByCurrency[0].formatted).toContain('$5,000.00');
  });

  it('3-4-5-10. separates multiple currencies without conversion, and safely rejects missing currency and invalid amounts', () => {
    const multi = aggregateAmountsByCurrency([
      { _id: '1', totalAmount: 500000, currency: 'INR' },
      { _id: '2', totalAmount: 5000, currency: 'USD' },
      { _id: '3', totalAmount: 2000, currency: 'EUR' },
      { _id: '4', totalAmount: 999, currency: '' },
      { _id: '5', totalAmount: 888, currency: null },
      { _id: '6', totalAmount: Number.NaN, currency: 'USD' },
      { _id: '7', totalAmount: -250, currency: 'INR' },
      { _id: '8', totalAmount: 'not-a-number', currency: 'EUR' },
    ]);

    expect(multi.totalsByCurrency.map((x) => [x.currency, x.total])).toEqual([
      ['EUR', 2000],
      ['INR', 500000],
      ['USD', 5000],
    ]);
    expect(multi.missingCurrencyCount).toBe(2);
    expect(multi.invalidAmountCount).toBe(3);

    // Must never invent a default USD symbol when currency is missing
    const missingCurLabel = formatCurrency(1500, '');
    expect(missingCurLabel).not.toContain('$');
    expect(missingCurLabel).toContain('Unassigned Currency');
  });

  it('6-7. computes status-based KPIs strictly against backend enums and excludes cancelled/rejected/expired/converted double-counting', () => {
    const orders = [
      { _id: 'o1', orderStatus: 'DRAFT', totalAmount: 1000, currency: 'USD' },
      { _id: 'o2', orderStatus: 'PO_RECEIVED', totalAmount: 2000, currency: 'USD' },
      { _id: 'o3', orderStatus: 'CONFIRMED', totalAmount: 5000, currency: 'INR' },
      { _id: 'o4', orderStatus: 'COMPLETED', totalAmount: 8000, currency: 'EUR' },
      { _id: 'o5', orderStatus: 'CANCELLED', totalAmount: 99999, currency: 'USD' },
    ];
    const orderPipe = classifyOrderPipeline(orders);
    expect(orderPipe.counts).toEqual({
      pending: 2,
      inExecution: 1,
      active: 3,
      completed: 1,
      cancelled: 1,
    });

    const shipments = [
      { _id: 's1', shipmentStatus: 'DRAFT' },
      { _id: 's2', shipmentStatus: 'IN_TRANSIT' },
      { _id: 's3', shipmentStatus: 'CUSTOMS_PROCESSING' },
      { _id: 's4', shipmentStatus: 'DELIVERED' },
      { _id: 's5', shipmentStatus: 'COMPLETED' },
      { _id: 's6', shipmentStatus: 'CANCELLED' },
    ];
    const shipPipe = classifyShipmentPipeline(shipments);
    expect(shipPipe.counts).toEqual({
      inTransit: 1,
      atPort: 1,
      delivered: 2,
      pending: 1,
      cancelled: 1,
      active: 3,
    });

    const quotations = [
      { _id: 'q1', status: 'DRAFT', totalAmount: 1000, currency: 'USD' },
      { _id: 'q2', status: 'SENT', totalAmount: 3000, currency: 'USD' },
      { _id: 'q3', status: 'REJECTED', totalAmount: 50000, currency: 'USD' },
      { _id: 'q4', status: 'EXPIRED', totalAmount: 60000, currency: 'USD' },
      { _id: 'q5', status: 'CONVERTED_TO_ORDER', totalAmount: 70000, currency: 'USD' },
    ];
    const quotePipe = classifyQuotationPipeline(quotations);
    expect(quotePipe.openQuotations).toHaveLength(2);
    expect(quotePipe.rejectedOrExpired).toBe(2);
    expect(quotePipe.acceptedOrConverted).toBe(1);

    const enquiries = [
      { _id: 'e1', status: 'NEW' },
      { _id: 'e2', status: 'NEEDS_INFORMATION' },
      { _id: 'e3', status: 'QUOTATION_CREATED' },
      { _id: 'e4', status: 'CLOSED' },
    ];
    const enqPipe = classifyEnquiryPipeline(enquiries);
    expect(enqPipe.outstandingEnquiries).toHaveLength(2);
    expect(enqPipe.resolvedOrClosed).toBe(2);

    // Trend series excludes CANCELLED orders and never merges INR with USD
    const now = new Date();
    const trend = buildOrderTrendSeriesByCurrency(
      orders.map((o) => ({ ...o, createdAt: now.toISOString() })),
      '6M',
      now
    );
    expect(trend.currencies.sort()).toEqual(['EUR', 'INR', 'USD']);
    expect(trend.seriesByCurrency.USD[0].exportValue).toBe(3000); // 1000 + 2000; 99999 CANCELLED excluded
    expect(trend.seriesByCurrency.INR[0].exportValue).toBe(5000);
  });

  it('3-7-10. Dashboard UI renders separate INR, USD, and EUR totals without mixing or converting', async () => {
    const now = new Date().toISOString();
    mockGet.mockImplementation((url) => {
      if (url === '/orders') {
        return Promise.resolve({
          data: {
            orders: [
              { _id: 'o1', orderNumber: 'ORD-INR', totalAmount: 500000, currency: 'INR', orderStatus: 'CONFIRMED', createdAt: now },
              { _id: 'o2', orderNumber: 'ORD-USD', totalAmount: 5000, currency: 'USD', orderStatus: 'DRAFT', createdAt: now },
              { _id: 'o3', orderNumber: 'ORD-EUR', totalAmount: 2000, currency: 'EUR', orderStatus: 'PROCUREMENT', createdAt: now },
              { _id: 'o4', orderNumber: 'ORD-CAN', totalAmount: 900000, currency: 'USD', orderStatus: 'CANCELLED', createdAt: now },
            ],
          },
          meta: { total: 4 },
        });
      }
      if (url === '/quotations') {
        return Promise.resolve({
          data: {
            quotations: [
              { _id: 'q1', quotationNumber: 'QT-1', status: 'SENT', totalAmount: 4200, currency: 'USD', updatedAt: now },
              { _id: 'q2', quotationNumber: 'QT-2', status: 'CONVERTED_TO_ORDER', totalAmount: 50000, currency: 'USD', updatedAt: now },
            ],
          },
          meta: { total: 2 },
        });
      }
      return Promise.resolve({ data: { items: [] }, meta: { total: 0 } });
    });

    render(<DashboardPage />);

    const activePanel = await screen.findByTestId('active-orders-fin');
    expect(within(activePanel).getByText(/₹5,00,000\.00/)).toBeInTheDocument();
    expect(within(activePanel).getByText(/\$5,000\.00/)).toBeInTheDocument();
    expect(within(activePanel).getByText(/€2,000\.00/)).toBeInTheDocument();
    // Cancelled 900,000 and un-converted naive sum 507,000 must NOT appear
    expect(within(activePanel).queryByText(/507,000/)).not.toBeInTheDocument();
    expect(within(activePanel).queryByText(/900,000/)).not.toBeInTheDocument();

    // Open quotation panel excludes converted quote (50,000) and shows 4,200
    const quotePanel = screen.getByTestId('open-quotations-fin');
    expect(within(quotePanel).getByText(/\$4,200\.00/)).toBeInTheDocument();
    expect(within(quotePanel).queryByText(/50,000/)).not.toBeInTheDocument();

    // Export Activity chart offers separate currency buttons rather than hardcoded $ / USD
    const chartCurGroup = screen.getByRole('group', { name: /Chart currency filter/i });
    expect(within(chartCurGroup).getByRole('button', { name: 'INR' })).toBeInTheDocument();
    expect(within(chartCurGroup).getByRole('button', { name: 'USD' })).toBeInTheDocument();
    expect(within(chartCurGroup).getByRole('button', { name: 'EUR' })).toBeInTheDocument();
    fireEvent.click(within(chartCurGroup).getByRole('button', { name: 'INR' }));
    expect(screen.getByText(/Non-cancelled order value in INR/i)).toBeInTheDocument();
  });

  it('8. enforces financial RBAC restrictions and never renders misleading $0.00 when financial access is denied', async () => {
    // User can read orders & quotations, but lacks ORDERS_VIEW_FINANCIAL and QUOTATIONS_VIEW_FINANCIAL
    grantedPermissions = [
      PERMISSIONS.ORDERS_READ,
      PERMISSIONS.QUOTATIONS_READ,
      PERMISSIONS.SHIPMENTS_READ,
    ];
    mockGet.mockImplementation((url) => {
      if (url === '/orders') {
        return Promise.resolve({
          data: {
            orders: [
              { _id: 'o1', orderNumber: 'ORD-1', orderStatus: 'CONFIRMED', currency: 'USD', financialsRedacted: true },
            ],
          },
          meta: { total: 1 },
        });
      }
      if (url === '/quotations') {
        return Promise.resolve({
          data: {
            quotations: [
              { _id: 'q1', quotationNumber: 'QT-1', status: 'UNDER_REVIEW', currency: 'USD', financialsRedacted: true },
            ],
          },
          meta: { total: 1 },
        });
      }
      return Promise.resolve({ data: { items: [] }, meta: { total: 0 } });
    });

    render(<DashboardPage />);

    const activePanel = await screen.findByTestId('active-orders-fin');
    expect(within(activePanel).getByText(/Restricted \(orders:view_financial required\)/i)).toBeInTheDocument();
    expect(within(activePanel).queryByText(/\$0\.00/)).not.toBeInTheDocument();

    const quotePanel = screen.getByTestId('open-quotations-fin');
    expect(within(quotePanel).getByText(/Restricted \(quotations:view_financial required\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Export order financial chart requires order financial view permissions/i)).toBeInTheDocument();
  });

  it('9. renders loading skeleton first and handles partial API failures without showing 0 orders or empty-workspace banner', async () => {
    let resolveOrders;
    mockGet.mockImplementation((url) => {
      if (url === '/orders') {
        return new Promise((_resolve, reject) => {
          resolveOrders = () => reject(new Error('Orders service 503'));
        });
      }
      return Promise.resolve({ data: { items: [] }, meta: { total: 0 } });
    });

    render(<DashboardPage />);
    // Loading state renders skeleton rather than dashboard content
    expect(screen.queryByText('Active Orders')).not.toBeInTheDocument();

    // Reject /orders while other endpoints resolve cleanly (partial failure)
    resolveOrders();
    expect(await screen.findByText(/Some dashboard sections could not be loaded: Orders/i)).toBeInTheDocument();
    expect(screen.getByText('Unable to load orders')).toBeInTheDocument();
    expect(screen.queryByText(/Your workspace is ready for your first export workflow/i)).not.toBeInTheDocument();
  });
});
