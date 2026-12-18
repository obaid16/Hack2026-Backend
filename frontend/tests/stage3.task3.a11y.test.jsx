import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import fs from 'node:fs';
import path from 'node:path';
import { Modal } from '@/components/ui/Modal';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { AppShell } from '@/components/layout/AppShell';
import BuyersPage from '@/app/buyers/page';
import QuotationsPage from '@/app/quotations/page';
import CompanyPage from '@/app/company/page';
import { PERMISSIONS } from '@/constants/permissions';

const mockPush = vi.fn();
const mockRefresh = vi.fn();
const mockGet = vi.fn();
const mockPost = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mockPush,
    replace: vi.fn(),
    refresh: mockRefresh,
    back: vi.fn(),
  }),
  usePathname: () => '/buyers',
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock('@/lib/apiClient', () => ({
  apiClient: {
    get: (...args) => mockGet(...args),
    post: (...args) => mockPost(...args),
    patch: vi.fn(),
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

function ModalHarness() {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button type="button" onClick={() => setOpen(true)}>
        Launch Modal
      </button>
      <button type="button">Outside Button</button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Accessible Export Modal"
        subtitle="Verify focus trap and ARIA attributes"
      >
        <label htmlFor="modal-sample-input">Sample Input</label>
        <input id="modal-sample-input" type="text" />
        <button type="button" onClick={() => setOpen(false)}>
          Save Inside Modal
        </button>
      </Modal>
    </div>
  );
}

describe('Phase 10 Stage 3 Task 3 - Accessibility & Keyboard Navigation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    document.body.style.overflow = '';
    authState = {
      loading: false,
      authenticated: true,
      user: { name: 'A11y Tester', email: 'a11y@exportmate.test' },
      memberships: [
        {
          status: 'ACTIVE',
          companyId: { _id: 'c1', companyName: 'ExportMate Exports Ltd', country: 'India' },
          role: 'COMPANY_OWNER',
        },
      ],
      activeCompanyId: 'c1',
      activeCompany: {
        _id: 'c1',
        companyName: 'ExportMate Exports Ltd',
        country: 'India',
        address: { line1: 'Plot 10', city: 'Mumbai' },
        settings: { defaultCurrency: 'USD', defaultIncoterm: 'FOB' },
      },
      activeRole: 'COMPANY_OWNER',
      permissions: allPerms,
      can: stableCan,
      switchCompany: vi.fn(),
      refreshSession: vi.fn(),
      logout: vi.fn(),
      logoutAll: vi.fn(),
    };
    mockGet.mockResolvedValue({ data: { items: [], notifications: [], unreadCount: 0 } });
  });

  afterEach(() => {
    cleanup();
    document.body.style.overflow = '';
  });

  it('1-2-3. traps Tab/Shift+Tab inside Modal, binds aria-labelledby/describedby, closes on Escape, and restores focus', async () => {
    const user = userEvent.setup();
    render(<ModalHarness />);

    const trigger = screen.getByRole('button', { name: 'Launch Modal' });
    trigger.focus();
    expect(trigger).toHaveFocus();

    await user.click(trigger);

    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    const labelledBy = dialog.getAttribute('aria-labelledby');
    const describedBy = dialog.getAttribute('aria-describedby');
    expect(document.getElementById(labelledBy)).toHaveTextContent('Accessible Export Modal');
    expect(document.getElementById(describedBy)).toHaveTextContent('Verify focus trap and ARIA attributes');

    const closeBtn = screen.getByRole('button', { name: 'Close modal' });
    const input = screen.getByLabelText('Sample Input');
    const saveBtn = screen.getByRole('button', { name: 'Save Inside Modal' });

    await waitFor(() => expect(closeBtn).toHaveFocus());

    // Forward Tab cycles inside dialog and wraps back to Close modal
    await user.tab();
    expect(input).toHaveFocus();
    await user.tab();
    expect(saveBtn).toHaveFocus();
    await user.tab();
    expect(closeBtn).toHaveFocus();

    // Backward Shift+Tab wraps back to Save Inside Modal
    await user.tab({ shift: true });
    expect(saveBtn).toHaveFocus();

    // Escape closes modal and restores focus to trigger
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(trigger).toHaveFocus());
  });

  it('4-6. associates all buyer form labels via htmlFor/id and exposes accessible names on icon-only row actions', async () => {
    mockGet.mockImplementation((url) => {
      if (url === '/buyers') {
        return Promise.resolve({
          data: {
            buyers: [
              { _id: 'b1', buyerName: 'Nordic Trade AB', country: 'Sweden', status: 'ACTIVE' },
            ],
          },
          meta: { page: 1, totalPages: 1, total: 1 },
        });
      }
      return Promise.resolve({ data: { items: [], notifications: [], unreadCount: 0 } });
    });

    render(<BuyersPage />);

    // Icon-only row buttons must have descriptive accessible names
    expect(await screen.findByRole('button', { name: 'View trade history for Nordic Trade AB' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Edit Nordic Trade AB' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Delete Nordic Trade AB' })).toBeInTheDocument();

    // Open New Buyer form and confirm explicit htmlFor/id associations
    fireEvent.click(screen.getByRole('button', { name: /Add Buyer/i }));
    expect(await screen.findByLabelText(/Buyer Name \*/i)).toHaveAttribute('aria-required', 'true');
    expect(screen.getByLabelText(/Legal Company Name/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Country \*/i)).toHaveAttribute('aria-required', 'true');
    expect(screen.getByLabelText(/City/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^Email$/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^Phone$/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Address/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Notes/i)).toBeInTheDocument();
  });

  it('5. announces validation errors with role="alert", aria-invalid="true", and aria-describedby', async () => {
    mockGet.mockImplementation((url) => {
      if (url === '/quotations') {
        return Promise.resolve({
          data: {
            quotations: [
              {
                _id: 'q1',
                quotationNumber: 'QT-2026-009',
                status: 'UNDER_REVIEW',
                currency: 'USD',
                totalAmount: 9500,
                buyerId: { buyerName: 'Nordic Trade AB' },
              },
            ],
          },
          meta: { page: 1, totalPages: 1, total: 1 },
        });
      }
      return Promise.resolve({ data: { items: [], buyers: [], products: [], notifications: [] } });
    });

    render(<QuotationsPage />);

    const rejectBtn = await screen.findByRole('button', { name: 'Reject' });
    fireEvent.click(rejectBtn);

    const textarea = await screen.findByLabelText(/Rejection Reason/i);
    expect(textarea).toHaveAttribute('aria-invalid', 'false');

    fireEvent.click(screen.getByRole('button', { name: /Reject Quotation/i }));

    const alertMsg = await screen.findByRole('alert');
    expect(alertMsg).toHaveTextContent(/at least 3 characters/i);
    expect(textarea).toHaveAttribute('aria-invalid', 'true');
    expect(textarea.getAttribute('aria-describedby')).toBe(alertMsg.id);
  });

  it('7. exposes tablist, tab, aria-selected, tabpanel, and ArrowRight/Left/Home/End keyboard navigation', async () => {
    mockGet.mockResolvedValue({ data: { members: [], sessions: [], notifications: [] } });

    render(<CompanyPage />);

    const tablist = await screen.findByRole('tablist', { name: /Company governance sections/i });
    expect(tablist).toBeInTheDocument();

    const profileTab = screen.getByRole('tab', { name: /Company Profile & Settings/i });
    const membersTab = screen.getByRole('tab', { name: /Team & Roles/i });
    const permissionsTab = screen.getByRole('tab', { name: /My Permissions/i });
    const securityTab = screen.getByRole('tab', { name: /Sessions & Security/i });

    expect(profileTab).toHaveAttribute('aria-selected', 'true');
    expect(membersTab).toHaveAttribute('aria-selected', 'false');

    profileTab.focus();
    fireEvent.keyDown(profileTab, { key: 'ArrowRight' });
    await waitFor(() => expect(membersTab).toHaveAttribute('aria-selected', 'true'));
    expect(screen.getByRole('tabpanel')).toHaveAttribute('aria-labelledby', membersTab.id);

    fireEvent.keyDown(membersTab, { key: 'End' });
    await waitFor(() => expect(securityTab).toHaveAttribute('aria-selected', 'true'));

    fireEvent.keyDown(securityTab, { key: 'ArrowLeft' });
    await waitFor(() => expect(permissionsTab).toHaveAttribute('aria-selected', 'true'));

    fireEvent.keyDown(permissionsTab, { key: 'Home' });
    await waitFor(() => expect(profileTab).toHaveAttribute('aria-selected', 'true'));
  });

  it('8. manages mobile drawer focus entry, Tab trapping, Escape restoration, Skip link, and popover ARIA', async () => {
    const user = userEvent.setup();
    render(
      <AppShell title="Orders">
        <div>Workspace Content</div>
      </AppShell>
    );

    const skipLink = screen.getByRole('link', { name: 'Skip to main content' });
    expect(skipLink).toHaveAttribute('href', '#main-content');
    expect(document.getElementById('main-content')).toBeInTheDocument();

    // Notifications & account menu ARIA
    const notifBtn = screen.getByRole('button', { name: 'Notifications' });
    expect(notifBtn).toHaveAttribute('aria-expanded', 'false');
    await user.click(notifBtn);
    expect(notifBtn).toHaveAttribute('aria-expanded', 'true');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(notifBtn).toHaveAttribute('aria-expanded', 'false'));

    const menuTrigger = screen.getByRole('button', { name: 'Open menu' });
    menuTrigger.focus();
    await user.click(menuTrigger);

    const drawer = await screen.findByRole('dialog', { name: 'Mobile navigation drawer' });
    const closeBtn = screen.getByRole('button', { name: 'Close navigation menu' });
    await waitFor(() => expect(closeBtn).toHaveFocus());
    expect(drawer).toContainElement(document.activeElement);

    // Shift+Tab from first focusable wraps to last element inside drawer (never escapes to background)
    await user.tab({ shift: true });
    expect(drawer).toContainElement(document.activeElement);

    // Escape closes drawer and returns focus to menuTrigger
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Mobile navigation drawer' })).not.toBeInTheDocument());
    await waitFor(() => expect(menuTrigger).toHaveFocus());
  });

  it('9. provides high-visibility focus styles, reduced-motion CSS support, and AA badge/secondary ink contrast', () => {
    const css = fs.readFileSync(path.resolve(process.cwd(), 'src/app/globals.css'), 'utf8');
    expect(css).toContain('prefers-reduced-motion: reduce');
    expect(css).toContain(':focus-visible');

    const tw = fs.readFileSync(path.resolve(process.cwd(), 'tailwind.config.js'), 'utf8');
    expect(tw).toContain('#4A5568');

    const { container } = render(<StatusBadge value="ACTIVE" />);
    const badge = container.firstElementChild;
    expect(badge.className).toContain('text-[#056962]');
    expect(badge.querySelector('[aria-hidden="true"]')).toBeInTheDocument();
  });
});
