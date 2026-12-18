import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { AppShell } from '@/components/layout/AppShell';
import { DataTable } from '@/components/ui/DataTable';
import { ConfirmDialog, Modal } from '@/components/ui/Modal';
import { PERMISSIONS } from '@/constants/permissions';

const mockPush = vi.fn();
const mockRefresh = vi.fn();
const mockReplace = vi.fn();
let mockPathname = '/orders';

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mockPush,
    replace: mockReplace,
    refresh: mockRefresh,
    back: vi.fn(),
  }),
  usePathname: () => mockPathname,
  useSearchParams: () => new URLSearchParams(),
}));

const mockGet = vi.fn();
vi.mock('@/lib/apiClient', () => ({
  apiClient: {
    get: (...args) => mockGet(...args),
    post: vi.fn(),
  },
}));

vi.mock('react-hot-toast', () => ({
  default: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

vi.mock('@/context/ToastContext', () => ({
  useToast: () => ({
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    warning: vi.fn(),
  }),
  ToastProvider: ({ children }) => children,
}));

let grantedPermissions = Object.values(PERMISSIONS);
const mockSwitchCompany = vi.fn();
let authState = null;

vi.mock('@/context/AuthContext', () => ({
  useAuth: () => authState,
}));

function setMatchMedia(mobileMatches) {
  window.matchMedia = vi.fn().mockImplementation((query) => ({
    matches: query === '(max-width: 767px)' ? mobileMatches : false,
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
}

describe('Phase 10 Stage 3 Task 1 - Mobile Navigation & Responsive Workspace', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPathname = '/orders';
    grantedPermissions = Object.values(PERMISSIONS);
    mockSwitchCompany.mockResolvedValue({});
    mockGet.mockResolvedValue({ data: { items: [], unreadCount: 0 } });
    document.body.style.overflow = '';
    setMatchMedia(false);

    authState = {
      loading: false,
      authenticated: true,
      user: { name: 'QA Tester', email: 'qa@exportmate.test' },
      memberships: [
        {
          status: 'ACTIVE',
          companyId: { _id: 'c1', companyName: 'QA Exports Ltd', country: 'India' },
          role: 'COMPANY_OWNER',
        },
        {
          status: 'ACTIVE',
          companyId: { _id: 'c2', companyName: 'Global Freight Co', country: 'UAE' },
          role: 'EXPORT_MANAGER',
        },
      ],
      activeCompanyId: 'c1',
      activeCompany: { _id: 'c1', companyName: 'QA Exports Ltd', country: 'India' },
      activeRole: 'COMPANY_OWNER',
      permissions: grantedPermissions,
      can: (p) => grantedPermissions.includes(p),
      switchCompany: mockSwitchCompany,
      refreshSession: vi.fn(),
      logout: vi.fn(),
      logoutAll: vi.fn(),
    };
  });

  afterEach(() => {
    cleanup();
    document.body.style.overflow = '';
  });

  it('opens mobile drawer, locks body scroll, closes on Escape, and restores scroll', async () => {
    render(
      <AppShell title="Orders">
        <div>Main content</div>
      </AppShell>
    );

    const openBtn = screen.getByRole('button', { name: 'Open menu' });
    expect(openBtn).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(openBtn);

    const drawer = screen.getByRole('dialog', { name: 'Mobile navigation drawer' });
    expect(drawer).toBeInTheDocument();
    expect(openBtn).toHaveAttribute('aria-expanded', 'true');
    expect(document.body.style.overflow).toBe('hidden');

    fireEvent.keyDown(window, { key: 'Escape' });

    expect(openBtn).toHaveAttribute('aria-expanded', 'false');
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Mobile navigation drawer' })).not.toBeInTheDocument();
    });
    expect(document.body.style.overflow).toBe('');
  });

  it('closes drawer on navigation item click and preserves active link + RBAC filtering', async () => {
    grantedPermissions = [PERMISSIONS.ORDERS_READ];
    mockPathname = '/orders';

    render(
      <AppShell title="Orders">
        <div>Orders content</div>
      </AppShell>
    );

    fireEvent.click(screen.getByRole('button', { name: 'Open menu' }));
    const drawer = screen.getByRole('dialog', { name: 'Mobile navigation drawer' });

    // Restricted items hidden
    expect(within(drawer).queryByText('Shipments')).not.toBeInTheDocument();
    expect(within(drawer).queryByText('Audit Logs')).not.toBeInTheDocument();

    // Permitted active link highlighted & closes drawer on click
    const ordersLink = within(drawer).getByRole('link', { name: 'Orders' });
    expect(ordersLink.className).toContain('bg-[#08B6A5]');

    fireEvent.click(ordersLink);
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Mobile navigation drawer' })).not.toBeInTheDocument();
    });
  });

  it('supports mobile company switcher inside drawer and workspace creation fallback', async () => {
    render(
      <AppShell title="Orders">
        <div>Orders content</div>
      </AppShell>
    );

    fireEvent.click(screen.getByRole('button', { name: 'Open menu' }));
    const drawer = screen.getByRole('dialog', { name: 'Mobile navigation drawer' });

    const mobileSelect = within(drawer).getByLabelText('Mobile company workspace');
    expect(mobileSelect).toHaveValue('c1');

    fireEvent.change(mobileSelect, { target: { value: 'c2' } });
    await waitFor(() => {
      expect(mockSwitchCompany).toHaveBeenCalledWith('c2');
      expect(screen.queryByRole('dialog', { name: 'Mobile navigation drawer' })).not.toBeInTheDocument();
    });

    // No active membership fallback
    cleanup();
    authState = { ...authState, memberships: [], activeCompanyId: null, activeCompany: null };
    render(
      <AppShell title="Orders">
        <div>No company</div>
      </AppShell>
    );
    fireEvent.click(screen.getByRole('button', { name: 'Open menu' }));
    const emptyDrawer = screen.getByRole('dialog', { name: 'Mobile navigation drawer' });
    expect(within(emptyDrawer).getByRole('link', { name: '+ Create Company Workspace' })).toHaveAttribute('href', '/company');
  });

  it('toggles and submits mobile search bar', () => {
    render(
      <AppShell title="Orders">
        <div>Orders content</div>
      </AppShell>
    );

    const toggleBtn = screen.getByRole('button', { name: 'Toggle mobile search' });
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');

    const input = screen.getByLabelText('Mobile global search');
    fireEvent.change(input, { target: { value: 'SHP-901' } });
    fireEvent.submit(input.closest('form'));

    expect(mockPush).toHaveBeenCalledWith('/shipments?search=SHP-901');
    expect(screen.queryByLabelText('Mobile global search')).not.toBeInTheDocument();
  });

  it('renders DataTable as mobile cards on <768px and table on >=768px while preserving actions & pagination', () => {
    const onRowAction = vi.fn();
    const onPageChange = vi.fn();
    const columns = [
      { key: 'code', label: 'Order #' },
      { key: 'buyer', label: 'Buyer' },
      { key: 'amount', label: 'Total' },
      {
        key: 'actions',
        label: 'Actions',
        render: (row) => (
          <button type="button" onClick={() => onRowAction(row._id)}>
            Inspect {row.code}
          </button>
        ),
      },
    ];
    const rows = [{ _id: 'o1', code: 'ORD-101', buyer: 'Al Noor LLC', amount: '$12,500' }];

    setMatchMedia(true);
    const { rerender } = render(
      <DataTable
        columns={columns}
        rows={rows}
        page={1}
        totalPages={3}
        totalItems={12}
        onPageChange={onPageChange}
      />
    );

    expect(screen.getByTestId('datatable-mobile-cards')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.getByText('ORD-101')).toBeInTheDocument();
    expect(screen.getByText('Al Noor LLC')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Inspect ORD-101' }));
    expect(onRowAction).toHaveBeenCalledWith('o1');

    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(onPageChange).toHaveBeenCalledWith(2);

    // Desktop viewport renders standard scrollable table
    setMatchMedia(false);
    rerender(
      <DataTable
        columns={columns}
        rows={[]}
        page={1}
        totalPages={1}
        totalItems={0}
      />
    );
    rerender(
      <DataTable
        columns={columns}
        rows={rows}
        page={1}
        totalPages={3}
        totalItems={12}
        onPageChange={onPageChange}
      />
    );
    // Clean separate mount verifies table branch
    cleanup();
    setMatchMedia(false);
    render(
      <DataTable
        columns={columns}
        rows={rows}
        page={1}
        totalPages={3}
        totalItems={12}
        onPageChange={onPageChange}
      />
    );
    expect(screen.getByRole('table')).toBeInTheDocument();
    expect(screen.queryByTestId('datatable-mobile-cards')).not.toBeInTheDocument();
  });

  it('constrains Modal and ConfirmDialog to mobile viewport dimensions with wrapping footer', () => {
    const onClose = vi.fn();
    render(
      <Modal
        open
        onClose={onClose}
        title="VeryLongExportDocumentTitleWithoutBreaksForMobileTesting"
        footer={
          <>
            <button type="button" onClick={onClose}>Cancel</button>
            <button type="button">Save Changes</button>
          </>
        }
      >
        <div>Body content</div>
      </Modal>
    );

    const heading = screen.getByText('VeryLongExportDocumentTitleWithoutBreaksForMobileTesting');
    expect(heading.className).toContain('break-words');
    const dialogBox = heading.closest('div[class*="max-h-"]');
    expect(dialogBox.className).toContain('max-h-[calc(100dvh-1rem)]');

    cleanup();
    render(
      <ConfirmDialog
        open
        onClose={onClose}
        onConfirm={vi.fn()}
        title="Delete record?"
        message="Confirm deletion"
      />
    );
    expect(screen.getByRole('button', { name: 'Confirm' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
  });
});
