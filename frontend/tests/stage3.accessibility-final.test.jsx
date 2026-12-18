import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import CompanyPage from '@/app/company/page';
import OrdersPage from '@/app/orders/page';
import ShipmentsPage from '@/app/shipments/page';
import AutomationPage from '@/app/automation/page';
import { AppShell } from '@/components/layout/AppShell';
import { Modal } from '@/components/ui/Modal';
import { PERMISSIONS } from '@/constants/permissions';

const mockPush = vi.fn();
const mockRefresh = vi.fn();
const mockGet = vi.fn();
const mockPost = vi.fn();
const mockPatch = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mockPush,
    replace: vi.fn(),
    refresh: mockRefresh,
    back: vi.fn(),
  }),
  usePathname: () => '/orders',
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock('next/dynamic', () => ({
  default: () => function MockMap() {
    return <div data-testid="mock-map" />;
  },
}));

vi.mock('@/lib/apiClient', () => ({
  apiClient: {
    get: (...args) => mockGet(...args),
    post: (...args) => mockPost(...args),
    patch: (...args) => mockPatch(...args),
    delete: vi.fn(),
  },
  setApiCompanyHeader: vi.fn(),
}));

vi.mock('@/context/ToastContext', () => ({
  useToast: () => ({
    success: vi.fn(),
    error: vi.fn(),
    warning: vi.fn(),
    info: vi.fn(),
  }),
}));

const allPerms = Object.values(PERMISSIONS);
const stableCan = (p) => allPerms.includes(p);
let authState = null;

vi.mock('@/context/AuthContext', () => ({
  useAuth: () => authState,
}));

function ModalWithDisabledAndHiddenHarness() {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button type="button" onClick={() => setOpen(true)}>
        Open Guarded Modal
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="Guarded Focus Modal">
        <input type="hidden" value="secret" />
        <button type="button" disabled>
          Disabled Action
        </button>
        <label htmlFor="guarded-enabled-input">Enabled Field</label>
        <input id="guarded-enabled-input" type="text" />
      </Modal>
    </div>
  );
}

describe('Stage 3 Accessibility Finalization Regression', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    document.body.style.overflow = '';
    authState = {
      loading: false,
      authenticated: true,
      user: { name: 'A11y Verifier', email: 'verifier@exportmate.test' },
      memberships: [
        {
          status: 'ACTIVE',
          companyId: { _id: 'c1', companyName: 'ExportMate Trade Ltd', country: 'India' },
          role: 'COMPANY_OWNER',
        },
      ],
      activeCompanyId: 'c1',
      activeCompany: {
        _id: 'c1',
        companyName: 'ExportMate Trade Ltd',
        country: 'India',
        address: { line1: 'Plot 12', city: 'Mumbai' },
        settings: { defaultCurrency: 'USD', defaultIncoterm: 'FOB', timezone: 'UTC', documentPrefix: 'EM' },
      },
      activeRole: 'COMPANY_OWNER',
      permissions: allPerms,
      can: stableCan,
      switchCompany: vi.fn(),
      refreshSession: vi.fn(),
      logout: vi.fn(),
      logoutAll: vi.fn(),
    };
  });

  afterEach(() => {
    cleanup();
    document.body.style.overflow = '';
  });

  it('1-5. associates Company profile line1 and city errors and clears aria-invalid on edit', async () => {
    mockGet.mockResolvedValue({ data: { members: [], sessions: [], notifications: [] } });

    render(<CompanyPage />);

    const line1Input = await screen.findByLabelText(/Address Line 1 \*/i);
    const cityInput = screen.getByLabelText(/City \*/i);

    expect(line1Input).not.toHaveAttribute('aria-invalid');
    expect(cityInput).not.toHaveAttribute('aria-invalid');

    fireEvent.change(line1Input, { target: { value: '' } });
    fireEvent.change(cityInput, { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Changes/i }));

    const line1Err = await screen.findByText(/Address line 1 must be at least 2 characters\./i);
    const cityErr = screen.getByText(/City is required\./i);

    expect(line1Err).toHaveAttribute('role', 'alert');
    expect(line1Input).toHaveAttribute('aria-invalid', 'true');
    expect(line1Input.getAttribute('aria-describedby')).toBe(line1Err.id);

    expect(cityErr).toHaveAttribute('role', 'alert');
    expect(cityInput).toHaveAttribute('aria-invalid', 'true');
    expect(cityInput.getAttribute('aria-describedby')).toBe(cityErr.id);

    // Resolving errors clears aria-invalid completely
    fireEvent.change(line1Input, { target: { value: 'Plot 88 Trade Park' } });
    fireEvent.change(cityInput, { target: { value: 'Chennai' } });

    await waitFor(() => {
      expect(line1Input).not.toHaveAttribute('aria-invalid');
      expect(line1Input).not.toHaveAttribute('aria-describedby');
      expect(cityInput).not.toHaveAttribute('aria-invalid');
      expect(cityInput).not.toHaveAttribute('aria-describedby');
    });
  });

  it('2-5. associates Orders edit form incoterm & lineItems errors and resets aria-invalid when fixed', async () => {
    mockGet.mockImplementation((url) => {
      if (url === '/orders') {
        return Promise.resolve({
          data: {
            orders: [
              {
                _id: 'o1',
                orderNumber: 'ORD-2026-101',
                orderStatus: 'DRAFT',
                status: 'DRAFT',
                incoterm: 'FOB',
                currency: 'USD',
                lineItems: [{ productName: 'Cotton Yarn', unitOfMeasurement: 'KG', quantity: 100, unitPrice: 5 }],
              },
            ],
          },
          meta: { page: 1, totalPages: 1, total: 1 },
        });
      }
      return Promise.resolve({ data: { items: [], buyers: [], notifications: [] } });
    });

    render(<OrdersPage />);

    fireEvent.click(await screen.findByRole('button', { name: /Edit order ORD-2026-101/i }));

    const incotermInput = await screen.findByLabelText(/^Incoterm$/i);
    const productInput = screen.getByLabelText(/Edit order product row 1/i);
    expect(incotermInput).not.toHaveAttribute('aria-invalid');

    fireEvent.change(incotermInput, { target: { value: 'X' } });
    fireEvent.change(productInput, { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Order Changes/i }));

    const incErr = await screen.findByText(/Incoterm must be 2 to 10 characters\./i);
    expect(incotermInput).toHaveAttribute('aria-invalid', 'true');
    expect(incotermInput.getAttribute('aria-describedby')).toBe(incErr.id);

    const lineErr = document.getElementById(productInput.getAttribute('aria-describedby'));
    expect(lineErr).toHaveAttribute('role', 'alert');
    expect(productInput).toHaveAttribute('aria-invalid', 'true');

    fireEvent.change(incotermInput, { target: { value: 'CIF' } });
    fireEvent.change(productInput, { target: { value: 'Cotton Yarn' } });

    await waitFor(() => {
      expect(incotermInput).not.toHaveAttribute('aria-invalid');
      expect(productInput).not.toHaveAttribute('aria-invalid');
    });
  });

  it('3-5. associates Shipments edit form errors and resets aria-invalid when resolved', async () => {
    mockGet.mockImplementation((url) => {
      if (url === '/shipments') {
        return Promise.resolve({
          data: {
            shipments: [
              {
                _id: 's1',
                shipmentNumber: 'SHP-2026-202',
                originCountry: 'India',
                destinationCountry: 'Germany',
                transportMode: 'SEA',
                incoterm: 'FOB',
                shipmentStatus: 'DRAFT',
                status: 'DRAFT',
              },
            ],
          },
          meta: { page: 1, totalPages: 1, total: 1 },
        });
      }
      return Promise.resolve({ data: { items: [], orders: [], buyers: [], notifications: [] } });
    });

    render(<ShipmentsPage />);

    fireEvent.click(await screen.findByRole('button', { name: /Edit shipment SHP-2026-202/i }));

    const originInput = await screen.findByLabelText(/Origin Country \*/i);
    const destInput = screen.getByLabelText(/Destination Country \*/i);
    const incInput = screen.getByLabelText(/^Incoterm$/i);

    fireEvent.change(originInput, { target: { value: 'I' } });
    fireEvent.change(destInput, { target: { value: '' } });
    fireEvent.change(incInput, { target: { value: 'Z' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Shipment Changes/i }));

    const originErr = await screen.findByText(/Origin country must be at least 2 characters\./i);
    const destErr = screen.getByText(/Destination country must be at least 2 characters\./i);
    const incErr = screen.getByText(/Incoterm must be 2 to 10 characters\./i);

    expect(originInput).toHaveAttribute('aria-invalid', 'true');
    expect(originInput.getAttribute('aria-describedby')).toBe(originErr.id);
    expect(destInput).toHaveAttribute('aria-invalid', 'true');
    expect(destInput.getAttribute('aria-describedby')).toBe(destErr.id);
    expect(incInput).toHaveAttribute('aria-invalid', 'true');
    expect(incInput.getAttribute('aria-describedby')).toBe(incErr.id);

    fireEvent.change(originInput, { target: { value: 'India' } });
    fireEvent.change(destInput, { target: { value: 'Germany' } });
    fireEvent.change(incInput, { target: { value: 'FOB' } });

    await waitFor(() => {
      expect(originInput).not.toHaveAttribute('aria-invalid');
      expect(destInput).not.toHaveAttribute('aria-invalid');
      expect(incInput).not.toHaveAttribute('aria-invalid');
    });
  });

  it('4-5. associates Automation reminder, workflow, and email errors and clears aria-invalid', async () => {
    mockGet.mockResolvedValue({ data: { items: [], workflows: [], shipments: [], reminders: [], communications: [], emailConnections: [], webhooks: [], integrations: [], logs: [], templates: [], notifications: [] } });

    render(<AutomationPage />);

    // Reminders tab (default)
    const remTitle = await screen.findByLabelText('Reminder title');
    expect(remTitle).not.toHaveAttribute('aria-invalid');
    fireEvent.click(screen.getByRole('button', { name: /^Add$/i }));

    const remAlert = await screen.findByRole('alert');
    expect(remTitle).toHaveAttribute('aria-invalid', 'true');
    expect(remTitle.getAttribute('aria-describedby')).toBe(remAlert.id);

    fireEvent.change(remTitle, { target: { value: 'Follow up on BL' } });
    await waitFor(() => expect(remTitle).not.toHaveAttribute('aria-invalid'));

    // Workflows tab
    fireEvent.click(screen.getByRole('tab', { name: /^Workflows$/i }));
    const wfName = await screen.findByLabelText('Workflow name');
    fireEvent.click(screen.getByRole('button', { name: /Save Workflow/i }));

    const wfAlert = await screen.findByRole('alert');
    expect(wfName).toHaveAttribute('aria-invalid', 'true');
    expect(wfName.getAttribute('aria-describedby')).toBe(wfAlert.id);

    fireEvent.change(wfName, { target: { value: 'Notify Export Team' } });
    await waitFor(() => expect(wfName).not.toHaveAttribute('aria-invalid'));

    // Email Accounts tab
    fireEvent.click(screen.getByRole('tab', { name: /Email Accounts/i }));
    const emailInput = await screen.findByLabelText('Mailbox email address');
    fireEvent.click(screen.getByRole('button', { name: /Connect Mailbox/i }));

    const emailAlert = await screen.findByRole('alert');
    expect(emailInput).toHaveAttribute('aria-invalid', 'true');
    expect(emailInput.getAttribute('aria-describedby')).toBe(emailAlert.id);

    fireEvent.change(emailInput, { target: { value: 'ops@exportmate.com' } });
    await waitFor(() => expect(emailInput).not.toHaveAttribute('aria-invalid'));
  });

  it('6-7. skips disabled/hidden modal elements during Tab trap and restores drawer focus after navigation click', async () => {
    const user = userEvent.setup();
    render(<ModalWithDisabledAndHiddenHarness />);

    const modalTrigger = screen.getByRole('button', { name: 'Open Guarded Modal' });
    modalTrigger.focus();
    await user.click(modalTrigger);

    const closeBtn = await screen.findByRole('button', { name: 'Close modal' });
    const enabledInput = screen.getByLabelText('Enabled Field');
    const disabledBtn = screen.getByRole('button', { name: 'Disabled Action' });

    await waitFor(() => expect(closeBtn).toHaveFocus());
    await user.tab();
    // Disabled button & hidden input must be skipped directly to Enabled Field
    expect(disabledBtn).not.toHaveFocus();
    expect(enabledInput).toHaveFocus();

    await user.tab();
    expect(closeBtn).toHaveFocus();

    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(modalTrigger).toHaveFocus());

    // Drawer focus restoration after navigation link click
    cleanup();
    mockGet.mockResolvedValue({ data: { items: [], notifications: [], unreadCount: 0 } });
    render(
      <AppShell title="Orders">
        <div>Page body</div>
      </AppShell>
    );

    const drawerTrigger = screen.getByRole('button', { name: 'Open menu' });
    await user.click(drawerTrigger);
    const drawer = await screen.findByRole('dialog', { name: 'Mobile navigation drawer' });
    const shipmentsLink = within(drawer).getByRole('link', { name: 'Shipments' });

    await user.click(shipmentsLink);
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Mobile navigation drawer' })).not.toBeInTheDocument());
    await waitFor(() => expect(drawerTrigger).toHaveFocus());
  });
});
