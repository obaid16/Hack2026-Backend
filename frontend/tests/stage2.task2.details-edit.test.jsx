import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import OrdersPage from '@/app/orders/page';
import ShipmentsPage from '@/app/shipments/page';
import QuotationsPage from '@/app/quotations/page';
import AutomationPage from '@/app/automation/page';
import { PERMISSIONS } from '@/constants/permissions';

const mockGet = vi.fn();
const mockPost = vi.fn();
const mockPatch = vi.fn();
const mockDelete = vi.fn();

vi.mock('leaflet', () => {
  const chainable = {
    addTo: () => chainable,
    bindPopup: () => chainable,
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
      companyId: { _id: 'c1', companyName: 'QA Exports Ltd' },
      role: 'COMPANY_OWNER',
    },
  ],
  activeCompanyId: 'c1',
  activeCompany: { _id: 'c1', companyName: 'QA Exports Ltd', country: 'India' },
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

const mockToast = {
  success: vi.fn(),
  error: vi.fn(),
  warning: vi.fn(),
  info: vi.fn(),
};

vi.mock('@/context/ToastContext', () => ({
  useToast: () => mockToast,
}));

describe('Phase 10 Stage 2 Task 2 – Detail Views, Edit Workflows & Formatted Data', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    grantedPermissions = Object.values(PERMISSIONS);
  });

  it('1-4-5-7-8. OrdersPage opens/closes Order Details, edits an order via PATCH, cancels without API calls, and renders formatted PO comparison without visible raw JSON', async () => {
    const sampleOrder = {
      _id: 'ord-1',
      orderNumber: 'ORD-2026-0010',
      purchaseOrderNumber: 'PO-DEL-77',
      orderStatus: 'PO_RECEIVED',
      currency: 'USD',
      incoterm: 'CIF',
      paymentTerms: '50% advance',
      deliveryTerms: 'Port of Hamburg',
      subtotal: 2000,
      discount: { type: 'NONE', value: 0, amount: 0 },
      tax: { rate: 5, amount: 100 },
      additionalChargesTotal: 0,
      totalAmount: 2100,
      notes: 'Palletized crates',
      createdAt: '2026-05-01T10:00:00.000Z',
      buyerId: {
        buyerName: 'Hans Weber',
        companyName: 'Hanseatic Trade GmbH',
        country: 'Germany',
        email: 'hans@hanseatic.test',
      },
      quotationId: { quotationNumber: 'QT-2026-0005' },
      lineItems: [
        {
          productName: 'Cotton Yarn',
          sku: 'CY-100',
          hsCode: '520511',
          unitOfMeasurement: 'KG',
          quantity: 100,
          unitPrice: 20,
          lineTotal: 2000,
        },
      ],
      history: [
        {
          action: 'CREATED',
          toStatus: 'PO_RECEIVED',
          changedAt: '2026-05-01T10:00:00.000Z',
          note: 'Imported from buyer PO',
        },
      ],
    };

    mockGet.mockImplementation((url) => {
      if (url === '/orders') {
        return Promise.resolve({ data: { orders: [sampleOrder] }, meta: { total: 1, totalPages: 1 } });
      }
      if (url === '/orders/ord-1') {
        return Promise.resolve({ data: { order: sampleOrder } });
      }
      if (url === '/orders/ord-1/shipments') {
        return Promise.resolve({ data: { shipments: [] } });
      }
      if (url === '/buyers') {
        return Promise.resolve({ data: { buyers: [] } });
      }
      return Promise.resolve({ data: {} });
    });
    mockPatch.mockResolvedValueOnce({ data: { order: { ...sampleOrder, incoterm: 'FOB' } } });
    mockPost.mockResolvedValueOnce({
      data: {
        comparisonResult: {
          matched: false,
          comparedAt: '2026-05-02T09:00:00.000Z',
          summary: 'Found 1 discrepancy item(s) between PO and quotation',
          discrepancies: [
            {
              field: 'purchaseOrderNumber',
              category: 'REFERENCE',
              severity: 'WARNING',
              quotationValue: 'QT-REF-1',
              purchaseOrderValue: 'PO-DEL-77',
              message: 'PO reference differs from quotation draft note',
            },
          ],
        },
      },
    });

    render(<OrdersPage />);

    // Open and close Order Details
    fireEvent.click(await screen.findByRole('button', { name: /View details for order ORD-2026-0010/i }));
    expect(await screen.findByText(/Order Details — ORD-2026-0010/i)).toBeInTheDocument();
    expect(screen.getByText('Hanseatic Trade GmbH')).toBeInTheDocument();
    expect(screen.getByText('Cotton Yarn')).toBeInTheDocument();
    expect(screen.getByText('Imported from buyer PO')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Close modal/i }));
    await waitFor(() => {
      expect(screen.queryByText(/Order Details — ORD-2026-0010/i)).not.toBeInTheDocument();
    });

    // Open Edit Order, verify preloaded data, Cancel = 0 PATCH calls
    fireEvent.click(screen.getByRole('button', { name: /Edit order ORD-2026-0010/i }));
    expect(await screen.findByLabelText(/PO Number/i)).toHaveValue('PO-DEL-77');
    expect(screen.getByLabelText(/Incoterm/i)).toHaveValue('CIF');
    fireEvent.click(screen.getByRole('button', { name: /^Cancel$/i }));
    await waitFor(() => {
      expect(screen.queryByText(/Edit Order — ORD-2026-0010/i)).not.toBeInTheDocument();
    });
    expect(mockPatch).not.toHaveBeenCalled();

    // Edit and Save via PATCH /orders/ord-1
    fireEvent.click(screen.getByRole('button', { name: /Edit order ORD-2026-0010/i }));
    const incotermInput = await screen.findByLabelText(/Incoterm/i);
    fireEvent.change(incotermInput, { target: { value: 'FOB' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Order Changes/i }));

    await waitFor(() => {
      expect(mockPatch).toHaveBeenCalledTimes(1);
    });
    expect(mockPatch).toHaveBeenCalledWith(
      '/orders/ord-1',
      expect.objectContaining({
        purchaseOrderNumber: 'PO-DEL-77',
        incoterm: 'FOB',
        notes: 'Palletized crates',
      })
    );

    // Compare PO renders structured summary card cleanly without raw JSON <pre> expanded
    fireEvent.click(screen.getByRole('button', { name: /Compare PO/i }));
    fireEvent.click(await screen.findByRole('button', { name: /Run Deterministic PO Comparison/i }));
    expect(
      await screen.findByText('Found 1 discrepancy item(s) between PO and quotation')
    ).toBeInTheDocument();
    expect(
      screen.getByText('PO reference differs from quotation draft note')
    ).toBeInTheDocument();
    const detailsEl = screen.getByText(/Technical Details/i).closest('details');
    expect(detailsEl).not.toHaveAttribute('open');
  });

  it('2-4-5-6. ShipmentsPage opens/closes Shipment Details, edits existing fields via PATCH, cancels cleanly, and respects RBAC', async () => {
    const sampleShipment = {
      _id: 'shp-1',
      shipmentNumber: 'SHP-2026-0042',
      shipmentStatus: 'IN_TRANSIT',
      customsStatus: 'DOCUMENTS_SUBMITTED',
      documentationStatus: 'READY',
      originCountry: 'India',
      destinationCountry: 'Netherlands',
      originPort: 'Nhava Sheva',
      destinationPort: 'Rotterdam',
      transportMode: 'SEA',
      incoterm: 'CIF',
      carrierName: 'Maersk Line',
      freightForwarder: 'Kuehne Nagel',
      trackingReference: 'MSK-998811',
      containerNumber: 'MSKU1234567',
      expectedArrivalDate: '2026-06-15T00:00:00.000Z',
      orderId: { _id: 'ord-1', orderNumber: 'ORD-2026-0010' },
      buyerId: { _id: 'b1', buyerName: 'Europort Logistics' },
      products: [{ productName: 'Cotton Yarn', hsCode: '520511', quantity: 100, unitOfMeasurement: 'KG' }],
      history: [{ action: 'STATUS_CHANGED', fromStatus: 'BOOKED', toStatus: 'IN_TRANSIT', changedAt: '2026-06-01T12:00:00.000Z', note: 'Vessel departed' }],
    };

    mockGet.mockImplementation((url) => {
      if (url === '/shipments') {
        return Promise.resolve({ data: { shipments: [sampleShipment] }, meta: { total: 1, totalPages: 1 } });
      }
      if (url === '/shipments/shp-1') {
        return Promise.resolve({ data: { shipment: sampleShipment } });
      }
      if (url === '/shipments/shp-1/milestones') {
        return Promise.resolve({ data: { milestones: [{ _id: 'ms1', milestoneType: 'VESSEL_DEPARTED', status: 'COMPLETED', actualDate: '2026-06-01T12:00:00.000Z' }] } });
      }
      if (url === '/integrations/logistics/trackings') {
        return Promise.resolve({ data: { trackings: [{ _id: 'tr1', trackingNumber: 'MSK-998811', provider: 'GENERIC_CARRIER_API', trackingStatus: 'IN_TRANSIT' }] } });
      }
      return Promise.resolve({ data: { buyers: [], orders: [] } });
    });
    mockPatch.mockResolvedValueOnce({ data: { shipment: { ...sampleShipment, carrierName: 'MSC' } } });

    const { rerender } = render(<ShipmentsPage />);

    // Open & close Shipment Details
    fireEvent.click(await screen.findByRole('button', { name: /View details for shipment SHP-2026-0042/i }));
    expect(await screen.findByText(/Shipment Details — SHP-2026-0042/i)).toBeInTheDocument();
    expect(screen.getByText('Maersk Line')).toBeInTheDocument();
    expect(screen.getByText('VESSEL_DEPARTED')).toBeInTheDocument();
    expect(screen.getByText('Vessel departed')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Close modal/i }));
    await waitFor(() => {
      expect(screen.queryByText(/Shipment Details — SHP-2026-0042/i)).not.toBeInTheDocument();
    });

    // Open Edit Shipment, check preloaded data, Cancel = 0 PATCH calls
    fireEvent.click(screen.getByRole('button', { name: /Edit shipment SHP-2026-0042/i }));
    expect(await screen.findByLabelText(/Carrier Name/i)).toHaveValue('Maersk Line');
    expect(screen.getByLabelText(/Destination Port/i)).toHaveValue('Rotterdam');
    fireEvent.click(screen.getByRole('button', { name: /^Cancel$/i }));
    await waitFor(() => {
      expect(screen.queryByText(/Edit Shipment — SHP-2026-0042/i)).not.toBeInTheDocument();
    });
    expect(mockPatch).not.toHaveBeenCalled();

    // Save Edit via PATCH /shipments/shp-1
    fireEvent.click(screen.getByRole('button', { name: /Edit shipment SHP-2026-0042/i }));
    fireEvent.change(await screen.findByLabelText(/Carrier Name/i), { target: { value: 'MSC' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Shipment Changes/i }));

    await waitFor(() => {
      expect(mockPatch).toHaveBeenCalledTimes(1);
    });
    expect(mockPatch).toHaveBeenCalledWith(
      '/shipments/shp-1',
      expect.objectContaining({
        originCountry: 'India',
        destinationCountry: 'Netherlands',
        carrierName: 'MSC',
        trackingReference: 'MSK-998811',
      })
    );

    // RBAC restriction: read-only hides Edit button
    grantedPermissions = [PERMISSIONS.SHIPMENTS_READ];
    rerender(<ShipmentsPage />);
    await waitFor(() => {
      expect(
        screen.queryByRole('button', { name: /Edit shipment SHP-2026-0042/i })
      ).not.toBeInTheDocument();
    });
  });

  it('3-4-5-6. QuotationsPage shows Quotation Details, allows editing DRAFT quotations only, and blocks editing APPROVED quotations', async () => {
    const draftQuote = {
      _id: 'q-draft',
      quotationNumber: 'QT-2026-0101',
      status: 'DRAFT',
      version: 1,
      validUntil: '2026-08-01T00:00:00.000Z',
      currency: 'USD',
      incoterm: 'FOB',
      paymentTerms: '100% LC',
      subtotal: 1200,
      discount: { amount: 0 },
      tax: { rate: 10, amount: 120 },
      additionalChargesTotal: 0,
      totalAmount: 1320,
      notes: 'Draft quote notes',
      buyerId: { buyerName: 'Nordic Buyer', companyName: 'Nordic AB', country: 'Sweden', email: 'buyer@nordic.test' },
      lineItems: [{ productName: 'Brass Valve', unitOfMeasurement: 'PCS', quantity: 10, unitPrice: 120, lineTotal: 1200 }],
    };
    const approvedQuote = {
      ...draftQuote,
      _id: 'q-approved',
      quotationNumber: 'QT-2026-0102',
      status: 'APPROVED',
    };

    mockGet.mockImplementation((url) => {
      if (url === '/quotations') {
        return Promise.resolve({ data: { quotations: [draftQuote, approvedQuote] }, meta: { total: 2, totalPages: 1 } });
      }
      if (url === '/quotations/q-draft') {
        return Promise.resolve({ data: { quotation: draftQuote } });
      }
      if (url === '/quotations/q-draft/versions') {
        return Promise.resolve({ data: { versions: [{ _id: 'q-draft', version: 1, status: 'DRAFT', createdAt: '2026-05-01T00:00:00.000Z' }] } });
      }
      return Promise.resolve({ data: { buyers: [], products: [] } });
    });
    mockPatch.mockResolvedValueOnce({ data: { quotation: { ...draftQuote, incoterm: 'CIF' } } });

    render(<QuotationsPage />);

    // APPROVED quote must NOT have an Edit button
    await screen.findByText('QT-2026-0102');
    expect(
      screen.queryByRole('button', { name: /Edit quotation QT-2026-0102/i })
    ).not.toBeInTheDocument();

    // Open and close Quotation Details
    fireEvent.click(screen.getByRole('button', { name: /View details for quotation QT-2026-0101/i }));
    expect(await screen.findByText(/Quotation Details — QT-2026-0101/i)).toBeInTheDocument();
    expect(screen.getByText('Nordic AB')).toBeInTheDocument();
    expect(screen.getByText('Draft quote notes')).toBeInTheDocument();
    expect(screen.getByText(/Taxes \(10%\)/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Close modal/i }));
    await waitFor(() => {
      expect(screen.queryByText(/Quotation Details — QT-2026-0101/i)).not.toBeInTheDocument();
    });

    // Open Edit Draft modal, verify preloaded fields, Cancel = 0 PATCH calls
    fireEvent.click(screen.getByRole('button', { name: /Edit quotation QT-2026-0101/i }));
    expect(await screen.findByLabelText(/Edit quotation product row 1/i)).toHaveValue('Brass Valve');
    expect(screen.getByLabelText(/Incoterm/i)).toHaveValue('FOB');
    fireEvent.click(screen.getByRole('button', { name: /^Cancel$/i }));
    await waitFor(() => {
      expect(screen.queryByText(/Edit Draft Quotation — QT-2026-0101/i)).not.toBeInTheDocument();
    });
    expect(mockPatch).not.toHaveBeenCalled();

    // Update Draft Quotation and Save
    fireEvent.click(screen.getByRole('button', { name: /Edit quotation QT-2026-0101/i }));
    fireEvent.change(await screen.findByLabelText(/Incoterm/i), { target: { value: 'CIF' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Quotation Changes/i }));

    await waitFor(() => {
      expect(mockPatch).toHaveBeenCalledTimes(1);
    });
    expect(mockPatch).toHaveBeenCalledWith(
      '/quotations/q-draft',
      expect.objectContaining({
        incoterm: 'CIF',
        notes: 'Draft quote notes',
      })
    );
  });

  it('8. AutomationPage Integrations Hub renders structured connector data instead of an open raw JSON dump', async () => {
    mockGet.mockImplementation((url) => {
      if (url === '/integrations') {
        return Promise.resolve({
          data: {
            overview: {
              connections: [
                {
                  _id: 'conn-1',
                  category: 'ERP',
                  providerKey: 'SAP_S4',
                  displayName: 'SAP S/4HANA Connector',
                  status: 'CONNECTED',
                  lastTestedAt: '2026-05-01T10:00:00.000Z',
                },
              ],
              emailConnections: [],
              logisticsConnections: [],
              webhookEndpointsCount: 2,
              recentSyncLogs: [],
            },
          },
        });
      }
      if (url === '/integrations/sync-logs') {
        return Promise.resolve({
          data: {
            logs: [{ _id: 'sl1', providerKey: 'SAP_S4', status: 'COMPLETED', startedAt: '2026-05-01T10:05:00.000Z' }],
          },
        });
      }
      return Promise.resolve({ data: {} });
    });

    render(<AutomationPage />);

    fireEvent.click(await screen.findByRole('tab', { name: /Integrations Hub/i }));
    expect(await screen.findByText('SAP S/4HANA Connector')).toBeInTheDocument();
    expect(screen.getByText('SAP_S4')).toBeInTheDocument();

    const techSummary = screen.getByText(/Technical Details/i);
    expect(techSummary.closest('details')).not.toHaveAttribute('open');
  });
});
