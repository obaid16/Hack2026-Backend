import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import QuotationsPage from '@/app/quotations/page';
import AiAssistantPage from '@/app/ai-assistant/page';
import CompanyManagementPage from '@/app/company/page';
import AutomationPage from '@/app/automation/page';
import { PERMISSIONS } from '@/constants/permissions';

const mockGet = vi.fn();
const mockPost = vi.fn();
const mockPatch = vi.fn();
const mockDelete = vi.fn();
const mockLogoutAll = vi.fn();
const mockRefreshSession = vi.fn();
const mockSwitchCompany = vi.fn();

vi.mock('@/lib/apiClient', () => ({
  apiClient: {
    get: (...args) => mockGet(...args),
    post: (...args) => mockPost(...args),
    patch: (...args) => mockPatch(...args),
    delete: (...args) => mockDelete(...args),
  },
  setApiCompanyHeader: vi.fn(),
}));

const stableCan = () => true;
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
  activeCompany: {
    _id: 'c1',
    companyName: 'QA Exports Ltd',
    country: 'India',
    companyAddress: { line1: 'Plot 1', line2: 'Suite 2', city: 'Mumbai' },
    businessIdentifiers: { taxId: 'GST123', registrationNumber: 'REG99', eoriNumber: 'EORI1' },
    settings: {
      defaultCurrency: 'USD',
      defaultIncoterm: 'FOB',
      timezone: 'UTC',
      documentPrefix: 'EM',
    },
  },
  activeRole: 'COMPANY_OWNER',
  permissions: Object.values(PERMISSIONS),
  can: stableCan,
  login: noop,
  demoLogin: noop,
  switchCompany: (...args) => mockSwitchCompany(...args),
  refreshSession: (...args) => mockRefreshSession(...args),
  logout: noop,
  logoutAll: (...args) => mockLogoutAll(...args),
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

function createDeferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('Phase 10 Stage 2 Task 1 – Safe Actions, Confirmations & Form Integrity', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRefreshSession.mockResolvedValue(undefined);
    mockSwitchCompany.mockResolvedValue(undefined);
    mockLogoutAll.mockResolvedValue(undefined);
  });

  it('1. Quotation rejection Cancel closes modal with zero API calls and does not use window.prompt', async () => {
    const promptSpy = vi.spyOn(window, 'prompt').mockImplementation(() => '');
    mockGet.mockImplementation((url) => {
      if (url === '/quotations') {
        return Promise.resolve({
          data: {
            quotations: [
              {
                _id: 'q1',
                quotationNumber: 'QT-2026-0001',
                buyerId: { buyerName: 'Nordic Imports' },
                totalAmount: 5000,
                currency: 'USD',
                status: 'DRAFT',
                lineItems: [{ productName: 'Widget', quantity: 10, unitPrice: 500 }],
              },
            ],
          },
          meta: { total: 1, totalPages: 1 },
        });
      }
      if (url === '/buyers') return Promise.resolve({ data: { buyers: [] } });
      if (url === '/products') return Promise.resolve({ data: { products: [] } });
      return Promise.resolve({ data: {} });
    });

    render(<QuotationsPage />);
    const rejectBtn = await screen.findByRole('button', { name: /^Reject$/i });
    fireEvent.click(rejectBtn);

    expect(await screen.findByText(/Reject Quotation — QT-2026-0001/i)).toBeInTheDocument();
    expect(promptSpy).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: /^Cancel$/i }));
    await waitFor(() => {
      expect(screen.queryByText(/Reject Quotation — QT-2026-0001/i)).not.toBeInTheDocument();
    });
    expect(mockPost).not.toHaveBeenCalled();
    promptSpy.mockRestore();
  });

  it('2. Quotation rejection validates reason, submits exact payload once, and blocks duplicate clicks while loading', async () => {
    mockGet.mockImplementation((url) => {
      if (url === '/quotations') {
        return Promise.resolve({
          data: {
            quotations: [
              {
                _id: 'q1',
                quotationNumber: 'QT-2026-0001',
                buyerId: { buyerName: 'Nordic Imports' },
                totalAmount: 5000,
                currency: 'USD',
                status: 'UNDER_REVIEW',
                lineItems: [{ productName: 'Widget', quantity: 10, unitPrice: 500 }],
              },
            ],
          },
          meta: { total: 1, totalPages: 1 },
        });
      }
      return Promise.resolve({ data: { buyers: [], products: [] } });
    });

    const deferred = createDeferred();
    mockPost.mockReturnValueOnce(deferred.promise);

    render(<QuotationsPage />);
    fireEvent.click(await screen.findByRole('button', { name: /^Reject$/i }));

    const textarea = await screen.findByLabelText(/Rejection Reason/i);
    fireEvent.change(textarea, { target: { value: 'no' } });
    fireEvent.click(screen.getByRole('button', { name: /Reject Quotation/i }));

    expect(
      await screen.findByText(/Rejection reason must be at least 3 characters/i)
    ).toBeInTheDocument();
    expect(mockPost).not.toHaveBeenCalled();

    fireEvent.change(textarea, { target: { value: 'Margin below minimum threshold' } });
    const submitBtn = screen.getByRole('button', { name: /Reject Quotation/i });
    fireEvent.click(submitBtn);
    fireEvent.click(submitBtn);

    expect(mockPost).toHaveBeenCalledTimes(1);
    expect(mockPost).toHaveBeenCalledWith('/quotations/q1/reject', {
      reason: 'Margin below minimum threshold',
    });
    expect(screen.getByRole('button', { name: /Rejecting.../i })).toBeDisabled();

    deferred.resolve({ data: { quotation: { _id: 'q1', status: 'REJECTED' } } });
    await waitFor(() => {
      expect(screen.queryByText(/Reject Quotation — QT-2026-0001/i)).not.toBeInTheDocument();
    });
  });

  it('3. Quotation create modal renders UOM & Notes visibly and validates fields before posting', async () => {
    mockGet.mockResolvedValue({ data: { quotations: [], buyers: [], products: [] }, meta: { total: 0, totalPages: 1 } });

    render(<QuotationsPage />);
    fireEvent.click(await screen.findByRole('button', { name: /New Quotation/i }));

    expect(await screen.findByLabelText(/Unit row 1/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Notes \(optional\)/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Create Quotation/i }));
    expect(await screen.findByText(/Please select a buyer/i)).toBeInTheDocument();
    expect(
      screen.getByText(/Each line item requires a product name, quantity greater than 0/i)
    ).toBeInTheDocument();
    expect(mockPost).not.toHaveBeenCalled();
  });

  it('4. AI Assistant requires ConfirmDialog before deleting a conversation, honors Cancel, and prevents duplicate delete submits', async () => {
    mockGet.mockImplementation((url) => {
      if (url === '/intelligence/assistant/conversations') {
        return Promise.resolve({
          data: {
            conversations: [
              { _id: 'conv-1', title: 'EU Customs Brief', lastMessageAt: '2026-04-01T10:00:00.000Z' },
            ],
          },
        });
      }
      return Promise.resolve({ data: {} });
    });

    const deferred = createDeferred();
    mockDelete.mockReturnValueOnce(deferred.promise);

    render(<AiAssistantPage />);
    const deleteIconBtn = await screen.findByRole('button', { name: /Delete EU Customs Brief/i });
    fireEvent.click(deleteIconBtn);

    expect(await screen.findByText(/Delete AI Conversation/i)).toBeInTheDocument();
    expect(mockDelete).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: /^Cancel$/i }));
    await waitFor(() => {
      expect(screen.queryByText(/Delete AI Conversation/i)).not.toBeInTheDocument();
    });
    expect(mockDelete).not.toHaveBeenCalled();

    fireEvent.click(deleteIconBtn);
    const confirmBtn = await screen.findByRole('button', { name: /Delete Conversation/i });
    fireEvent.click(confirmBtn);
    fireEvent.click(confirmBtn);

    expect(mockDelete).toHaveBeenCalledTimes(1);
    expect(mockDelete).toHaveBeenCalledWith('/intelligence/assistant/conversations/conv-1');

    deferred.resolve({ data: { deleted: true } });
    await waitFor(() => {
      expect(screen.queryByText(/Delete AI Conversation/i)).not.toBeInTheDocument();
    });
  });

  it('5. AI Assistant inline rename validates non-empty titles before sending PATCH', async () => {
    mockGet.mockImplementation((url) => {
      if (url === '/intelligence/assistant/conversations') {
        return Promise.resolve({
          data: {
            conversations: [
              { _id: 'conv-1', title: 'EU Customs Brief', lastMessageAt: '2026-04-01T10:00:00.000Z' },
            ],
          },
        });
      }
      return Promise.resolve({ data: {} });
    });

    render(<AiAssistantPage />);
    fireEvent.click(await screen.findByRole('button', { name: /Rename EU Customs Brief/i }));

    const input = screen.getByLabelText(/Rename conversation title/i);
    fireEvent.change(input, { target: { value: '   ' } });
    fireEvent.click(screen.getByRole('button', { name: /Save conversation name/i }));

    expect(await screen.findByText(/Conversation title cannot be empty/i)).toBeInTheDocument();
    expect(mockPatch).not.toHaveBeenCalled();
  });

  it('6. Company page requires ConfirmDialog for Remove Member, Revoke Session & Logout All, and validates profile/invite forms', async () => {
    mockGet.mockImplementation((url) => {
      if (url === '/companies/c1/members') {
        return Promise.resolve({
          data: {
            members: [
              {
                _id: 'm1',
                role: 'EXPORTER_OPERATOR',
                status: 'ACTIVE',
                userId: { name: 'Riya Patel', email: 'riya@exportmate.test' },
              },
            ],
          },
        });
      }
      if (url === '/auth/sessions') {
        return Promise.resolve({
          data: {
            sessions: [
              { _id: 's1', userAgent: 'Chrome Desktop', ipAddress: '127.0.0.1', expiresAt: '2026-12-31T00:00:00.000Z' },
            ],
          },
        });
      }
      return Promise.resolve({ data: {} });
    });

    render(<CompanyManagementPage />);

    // Profile exposes previously hidden editable settings + validates Company Name
    const nameInput = await screen.findByLabelText(/Company Name/i);
    expect(screen.getByLabelText(/Address Line 2/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Registration Number/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Timezone/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Document Prefix/i)).toBeInTheDocument();

    fireEvent.change(nameInput, { target: { value: 'A' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Changes/i }));
    expect(
      await screen.findByText(/Company name must be at least 2 characters/i)
    ).toBeInTheDocument();
    expect(mockPatch).not.toHaveBeenCalled();

    // Team & Roles tab: Remove Member confirmation + role select excludes COMPANY_OWNER
    fireEvent.click(screen.getByRole('tab', { name: /Team & Roles/i }));
    const roleSelect = await screen.findByLabelText(/Role for Riya Patel/i);
    expect(within(roleSelect).queryByRole('option', { name: /Company Owner/i })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /^Remove$/i }));
    expect(await screen.findByText(/Remove Team Member/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Cancel$/i }));
    expect(mockDelete).not.toHaveBeenCalled();

    const removeDeferred = createDeferred();
    mockDelete.mockReturnValueOnce(removeDeferred.promise);
    fireEvent.click(screen.getByRole('button', { name: /^Remove$/i }));
    const confirmRemoveBtn = await screen.findByRole('button', { name: /Remove Member/i });
    fireEvent.click(confirmRemoveBtn);
    fireEvent.click(confirmRemoveBtn);
    expect(mockDelete).toHaveBeenCalledTimes(1);
    expect(mockDelete).toHaveBeenCalledWith('/companies/c1/members/m1');
    removeDeferred.resolve({ data: {} });
    await waitFor(() => {
      expect(screen.queryByText(/Remove Team Member/i)).not.toBeInTheDocument();
    });

    // Invite Member inline validation
    fireEvent.click(screen.getByRole('button', { name: /Add Member/i }));
    fireEvent.change(await screen.findByLabelText(/User Email/i), {
      target: { value: 'invalid-email' },
    });
    const inviteSubmitBtn = screen
      .getAllByRole('button', { name: /Add Member/i })
      .find((el) => el.getAttribute('type') === 'submit');
    fireEvent.click(inviteSubmitBtn);
    expect(
      await screen.findByText(/Please enter a valid user email address/i)
    ).toBeInTheDocument();
    expect(mockPost).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /^Cancel$/i }));
    await waitFor(() => {
      expect(screen.queryByText(/Add Existing User to Company/i)).not.toBeInTheDocument();
    });

    // Sessions & Security tab: Revoke Session & Logout All Devices confirmations
    fireEvent.click(screen.getByRole('tab', { name: /Sessions & Security/i }));
    fireEvent.click(await screen.findByRole('button', { name: /^Revoke$/i }));
    const revokeHeading = await screen.findByRole('heading', { name: /Revoke Authentication Session/i });
    const revokeDialog = revokeHeading.closest('[role="dialog"]');
    fireEvent.click(within(revokeDialog).getByRole('button', { name: /^Cancel$/i }));
    await waitFor(() => {
      expect(screen.queryByRole('heading', { name: /Revoke Authentication Session/i })).not.toBeInTheDocument();
    });
    expect(mockDelete).toHaveBeenCalledTimes(1);

    mockDelete.mockResolvedValueOnce({ data: {} });
    fireEvent.click(screen.getByRole('button', { name: /^Revoke$/i }));
    fireEvent.click(await screen.findByRole('button', { name: /^Revoke Session$/i }));
    await waitFor(() => {
      expect(mockDelete).toHaveBeenCalledWith('/auth/sessions/s1');
    });

    fireEvent.click(screen.getByRole('button', { name: /^Logout All Devices$/i }));
    const dialogHeading = await screen.findByRole('heading', { name: /^Logout All Devices$/i });
    const logoutDialog = dialogHeading.closest('[role="dialog"]');
    fireEvent.click(within(logoutDialog).getByRole('button', { name: /^Cancel$/i }));
    await waitFor(() => {
      expect(screen.queryByRole('heading', { name: /^Logout All Devices$/i })).not.toBeInTheDocument();
    });
    expect(mockLogoutAll).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: /^Logout All Devices$/i }));
    const confirmLogoutHeading = await screen.findByRole('heading', { name: /^Logout All Devices$/i });
    const confirmLogoutDialog = confirmLogoutHeading.closest('[role="dialog"]');
    fireEvent.click(
      within(confirmLogoutDialog).getByRole('button', { name: /^Logout All Devices$/i })
    );
    await waitFor(() => {
      expect(mockLogoutAll).toHaveBeenCalledTimes(1);
    });
  });

  it('7. Automation page confirms Webhook deletion, exposes carrier provider & webhook events, and validates forms', async () => {
    mockGet.mockImplementation((url) => {
      if (url === '/integrations/webhooks') {
        return Promise.resolve({
          data: {
            webhooks: [
              { _id: 'w1', name: 'ERP Order Sync', url: 'https://erp.example.com/hook', status: 'ACTIVE' },
            ],
          },
        });
      }
      if (url === '/shipments') {
        return Promise.resolve({
          data: { shipments: [{ _id: 'sh1', shipmentNumber: 'SHP-001' }] },
        });
      }
      return Promise.resolve({ data: {} });
    });

    render(<AutomationPage />);

    // Logistics tab exposes provider selector & validates shipment
    fireEvent.click(await screen.findByRole('tab', { name: /Logistics Tracking/i }));
    expect(await screen.findByLabelText(/Tracking provider/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Register Tracker/i }));
    expect(await screen.findByText(/Please select a shipment/i)).toBeInTheDocument();
    expect(mockPost).not.toHaveBeenCalled();

    // Communications tab requires explicit external dispatch checkbox before sending
    fireEvent.click(screen.getByRole('tab', { name: /^Communications$/i }));
    fireEvent.change(await screen.findByLabelText(/Recipient email/i), {
      target: { value: 'buyer@example.com' },
    });
    fireEvent.change(screen.getByLabelText(/Communication subject/i), {
      target: { value: 'Packing List Ready' },
    });
    fireEvent.change(screen.getByLabelText(/Communication body/i), {
      target: { value: 'Attached for review.' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Send Communication/i }));
    expect(
      await screen.findByText(/Please confirm dispatch approval before sending an external message/i)
    ).toBeInTheDocument();
    expect(mockPost).not.toHaveBeenCalled();

    // Webhooks tab exposes event checkboxes, validates URL, and requires confirmation to delete
    fireEvent.click(screen.getByRole('tab', { name: /^Webhooks$/i }));
    expect(await screen.findByText('order.confirmed')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Webhook name/i), { target: { value: 'My Hook' } });
    fireEvent.change(screen.getByLabelText(/Webhook endpoint URL/i), {
      target: { value: 'not-a-url' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Add Webhook/i }));
    expect(
      await screen.findByText(/Enter a valid http:\/\/ or https:\/\/ webhook URL/i)
    ).toBeInTheDocument();
    expect(mockPost).not.toHaveBeenCalled();

    const deleteWebhookBtn = screen.getByRole('button', { name: /Delete webhook ERP Order Sync/i });
    fireEvent.click(deleteWebhookBtn);
    expect(await screen.findByText(/Delete Webhook Endpoint/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Cancel$/i }));
    await waitFor(() => {
      expect(screen.queryByText(/Delete Webhook Endpoint/i)).not.toBeInTheDocument();
    });
    expect(mockDelete).not.toHaveBeenCalled();

    const delDeferred = createDeferred();
    mockDelete.mockReturnValueOnce(delDeferred.promise);
    fireEvent.click(deleteWebhookBtn);
    const confirmWebhookBtn = await screen.findByRole('button', { name: /^Delete Webhook$/i });
    fireEvent.click(confirmWebhookBtn);
    fireEvent.click(confirmWebhookBtn);

    expect(mockDelete).toHaveBeenCalledTimes(1);
    expect(mockDelete).toHaveBeenCalledWith('/integrations/webhooks/w1');
    delDeferred.resolve({ data: {} });
    await waitFor(() => {
      expect(screen.queryByText(/Delete Webhook Endpoint/i)).not.toBeInTheDocument();
    });
  });
});
