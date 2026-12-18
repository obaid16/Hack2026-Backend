import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import LoginPage from '@/app/login/page';
import ShipmentsPage from '@/app/shipments/page';
import OrdersPage from '@/app/orders/page';
import AuditLogsPage from '@/app/audit-logs/page';
import TradeRouteMap, { buildMarkerPopupElement } from '@/components/maps/TradeRouteMap';
import { HsCodeAssistantSection } from '@/components/intelligence/HsCodeAssistantSection';
import { ComplianceCheckerSection } from '@/components/intelligence/ComplianceCheckerSection';
import { PERMISSIONS } from '@/constants/permissions';
import { ORDER_STATUS, SHIPMENT_STATUS } from '@/constants/statuses';

const mockGet = vi.fn();
const mockPost = vi.fn();
const mockPatch = vi.fn();
const mockBindPopup = vi.fn();

vi.mock('leaflet', () => {
  const chainable = {
    addTo: () => chainable,
    bindPopup: (...args) => {
      mockBindPopup(...args);
      return chainable;
    },
    remove: vi.fn(),
  };
  return {
    default: {
      map: () => ({ fitBounds: vi.fn(), invalidateSize: vi.fn(), remove: vi.fn() }),
      tileLayer: () => chainable,
      layerGroup: () => chainable,
      circleMarker: () => chainable,
      polyline: () => chainable,
    },
  };
});

vi.mock('@/lib/apiClient', () => ({
  apiClient: {
    get: (...args) => mockGet(...args),
    post: (...args) => mockPost(...args),
    patch: (...args) => mockPatch(...args),
    delete: vi.fn(),
  },
  setApiCompanyHeader: vi.fn(),
}));

const stableCan = () => true;
const noop = () => {};
const mockAuthState = {
  loading: false,
  authenticated: true,
  user: { name: 'QA Tester', email: 'qa@exportmate.test' },
  memberships: [{ status: 'ACTIVE', companyId: { _id: 'c1', companyName: 'QA Exports' }, role: 'COMPANY_OWNER' }],
  activeCompanyId: 'c1',
  activeCompany: { _id: 'c1', companyName: 'QA Exports', country: 'Germany' },
  activeRole: 'COMPANY_OWNER',
  permissions: Object.values(PERMISSIONS),
  can: stableCan,
  login: noop,
  demoLogin: noop,
  switchCompany: noop,
  logout: noop,
  logoutAll: noop,
};

vi.mock('@/context/AuthContext', () => ({
  useAuth: () => mockAuthState,
}));

const mockToast = {
  success: noop,
  error: noop,
  warning: noop,
  info: noop,
};

vi.mock('@/context/ToastContext', () => ({
  useToast: () => mockToast,
}));

describe('Phase 10 Stage 1 – UI Security, XSS Guards & Enum Contracts', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('1-2. renders LoginPage without exposed demo credentials or sandbox controls by default', () => {
    render(<LoginPage />);
    expect(screen.queryByText(/ExportMate#2026/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Open Demo Workspace/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Fill fields only/i)).not.toBeInTheDocument();
  });

  it('3. renders malicious Leaflet marker payloads strictly via DOM text nodes without script execution', () => {
    const xssPayload = '<img src=x onerror="alert(1)">Malicious Port';
    const xssDetail = '<script>window.__xss = true</script>';

    const domNode = buildMarkerPopupElement({
      country: 'Germany',
      label: xssPayload,
      detail: xssDetail,
    });
    expect(domNode instanceof HTMLElement).toBe(true);
    expect(domNode.querySelector('img')).toBeNull();
    expect(domNode.querySelector('script')).toBeNull();
    expect(domNode.textContent).toContain(xssPayload);
    expect(domNode.textContent).toContain(xssDetail);

    render(
      <TradeRouteMap
        markers={[{ country: 'Germany', label: xssPayload, detail: xssDetail }]}
        routes={[]}
      />
    );
    expect(mockBindPopup).toHaveBeenCalledTimes(1);
    const passedArg = mockBindPopup.mock.calls[0][0];
    expect(passedArg instanceof HTMLElement).toBe(true);
    expect(passedArg.querySelector('img')).toBeNull();
  });

  it('4. strips javascript: and data: URLs in AI source links while rendering valid HTTPS links safely', async () => {
    mockPost.mockResolvedValueOnce({
      data: {
        recommendationId: 'rec-sec',
        status: 'PENDING_REVIEW',
        productSummary: { productName: 'Steel Flange' },
        suggestedCodes: [],
        verificationStatus: 'PRELIMINARY_SUGGESTION',
        confidence: 0.5,
        uncertainty: { level: 'MEDIUM', reasons: [] },
        officialSources: [
          { title: 'Safe WCO Link', url: 'https://www.wcoomd.org/hs' },
          { title: 'Malicious JS Link', url: 'javascript:alert(1)' },
        ],
        provider: 'deterministic_reference_matcher',
      },
    });

    render(<HsCodeAssistantSection products={[]} countries={[]} hsRecommendations={[]} />);
    fireEvent.change(screen.getByLabelText(/Product Name/i), { target: { value: 'Steel Flange' } });
    fireEvent.click(screen.getByRole('button', { name: /Analyze HS Classification/i }));

    const safeAnchor = await screen.findByRole('link', { name: /Safe WCO Link/i });
    expect(safeAnchor).toHaveAttribute('href', 'https://www.wcoomd.org/hs');
    expect(safeAnchor).toHaveAttribute('rel', 'noopener noreferrer');

    expect(screen.getByText('Malicious JS Link')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Malicious JS Link/i })).not.toBeInTheDocument();

    mockPost.mockResolvedValueOnce({
      data: {
        assessmentId: 'cmp-sec',
        overallStatus: 'VERIFICATION_REQUIRED',
        executiveSummary: 'Compliance check complete.',
        verifiedFindings: [],
        documentFindings: [],
        productFindings: [],
        destinationFindings: [
          {
            category: 'DESTINATION_COMPLIANCE',
            severity: 'HIGH',
            affectedTarget: 'Germany',
            description: 'Verify rule',
            recommendedAction: 'Check official site',
            verificationStatus: 'VERIFICATION_REQUIRED',
            source: { sourceName: 'Evil Source', sourceUrl: 'data:text/html,<script>alert(1)</script>' },
          },
        ],
        shipmentFindings: [],
        riskIndicators: [],
        officialSources: [
          { sourceName: 'German Zoll', sourceUrl: 'https://www.zoll.de/' },
          { sourceName: 'Local File Ref', sourceUrl: 'file:///etc/passwd' },
        ],
        provider: 'country_compliance_provider',
      },
    });

    render(<ComplianceCheckerSection products={[]} shipments={[]} documents={[]} countries={[]} assessments={[]} />);
    fireEvent.click(screen.getByRole('button', { name: /Run Compliance Check/i }));

    const zollAnchor = await screen.findByRole('link', { name: /German Zoll/i });
    expect(zollAnchor).toHaveAttribute('href', 'https://www.zoll.de/');
    expect(zollAnchor).toHaveAttribute('rel', 'noopener noreferrer');
    expect(screen.getByText('Local File Ref')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Local File Ref/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Official Portal/i })).not.toBeInTheDocument();
  });

  it('5-6. ShipmentsPage renders exact backend SHIPMENT_STATUS enums and omits invalid statuses', async () => {
    mockGet.mockImplementation((url) => {
      if (url === '/shipments') {
        return Promise.resolve({
          data: {
            shipments: [
              {
                _id: 'shp-1',
                shipmentNumber: 'SHP-2026-01',
                originCountry: 'India',
                destinationCountry: 'Germany',
                shipmentStatus: 'READY_FOR_DISPATCH',
              },
            ],
          },
          meta: { total: 1, totalPages: 1 },
        });
      }
      return Promise.resolve({ data: { buyers: [], orders: [] } });
    });
    mockPatch.mockResolvedValue({ data: {} });

    render(<ShipmentsPage />);
    const rowSelect = await screen.findByLabelText(/Update status for shipment SHP-2026-01/i);
    const optionValues = Array.from(rowSelect.options).map((o) => o.value);

    expect(optionValues).toEqual(Object.values(SHIPMENT_STATUS));
    expect(optionValues).not.toContain('PLANNED');
    expect(optionValues).not.toContain('CARGO_READY');
    expect(optionValues).not.toContain('CUSTOMS_CLEARED');

    fireEvent.change(rowSelect, { target: { value: 'CUSTOMS_PROCESSING' } });
    await waitFor(() => {
      expect(mockPatch).toHaveBeenCalledWith('/shipments/shp-1', {
        shipmentStatus: 'CUSTOMS_PROCESSING',
      });
    });
  });

  it('7-8. OrdersPage status filter, confirm, and ship actions align with exact backend ORDER_STATUS contract', async () => {
    mockGet.mockImplementation((url) => {
      if (url === '/orders') {
        return Promise.resolve({
          data: {
            orders: [
              { _id: 'ord-po', orderNumber: 'ORD-PO-01', orderStatus: 'PO_RECEIVED', totalAmount: 1000, currency: 'USD' },
              { _id: 'ord-ready', orderNumber: 'ORD-RDY-02', orderStatus: 'READY_FOR_SHIPMENT', totalAmount: 2000, currency: 'USD' },
            ],
          },
          meta: { total: 2, totalPages: 1 },
        });
      }
      return Promise.resolve({ data: { buyers: [] } });
    });

    render(<OrdersPage />);
    const filterSelect = await screen.findByLabelText(/Filter orders by status/i);
    const filterValues = Array.from(filterSelect.options)
      .map((o) => o.value)
      .filter(Boolean);

    expect(filterValues).toEqual([
      'DRAFT',
      'PO_RECEIVED',
      'UNDER_REVIEW',
      'NEEDS_CLARIFICATION',
      'CONFIRMED',
      'PROCUREMENT',
      'READY_FOR_SHIPMENT',
      'PARTIALLY_SHIPPED',
      'SHIPPED',
      'COMPLETED',
      'CANCELLED',
    ]);
    expect(filterValues).toEqual(Object.values(ORDER_STATUS));
    expect(filterValues).not.toContain('IN_PRODUCTION');
    expect(filterValues).not.toContain('READY_TO_SHIP');

    // PO_RECEIVED is confirmable on backend (not only DRAFT), and READY_FOR_SHIPMENT is shippable
    expect(await screen.findByRole('button', { name: /^Confirm$/i })).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: /^Ship$/i })).toBeInTheDocument();

    fireEvent.change(filterSelect, { target: { value: 'READY_FOR_SHIPMENT' } });
    await waitFor(() => {
      expect(mockGet).toHaveBeenCalledWith(
        '/orders',
        expect.objectContaining({
          params: expect.objectContaining({ orderStatus: 'READY_FOR_SHIPMENT' }),
        })
      );
    });
  });

  it('9. AuditLogsPage never sends partial text to backend and only submits exact AUDIT_ACTIONS codes', async () => {
    mockGet.mockResolvedValue({ data: { logs: [] }, meta: { total: 0, totalPages: 1 } });
    const getAuditCalls = () => mockGet.mock.calls.filter(([url]) => url === '/audit-logs');

    render(<AuditLogsPage />);
    await waitFor(() => expect(getAuditCalls()).toHaveLength(1));

    // Narrow options locally without firing any API call
    fireEvent.change(screen.getByLabelText(/Filter action options/i), {
      target: { value: 'QUOT' },
    });
    expect(getAuditCalls()).toHaveLength(1);

    // Selecting exact action submits valid enum
    fireEvent.change(screen.getByLabelText(/Filter audit logs by exact action/i), {
      target: { value: 'QUOTATION_APPROVED' },
    });

    await waitFor(() => {
      const calls = getAuditCalls();
      expect(calls).toHaveLength(2);
      expect(calls[1][1]).toEqual(
        expect.objectContaining({
          params: expect.objectContaining({ action: 'QUOTATION_APPROVED' }),
        })
      );
    });
  });
});
