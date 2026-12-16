import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import LandingView from '@/components/landing/LandingView';
import AiAssistantPage from '@/app/ai-assistant/page';
import { ContextualAiButton, ContextualAiModal } from '@/components/ai/ContextualAiPanel';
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

let mockAuthState = {
  loading: false,
  authenticated: false,
  user: null,
  memberships: [],
  activeCompanyId: null,
  activeCompany: null,
  activeRole: null,
  permissions: [],
  can: () => false,
  switchCompany: () => {},
  logout: () => {},
  logoutAll: () => {},
};

vi.mock('@/context/AuthContext', () => ({
  useAuth: () => mockAuthState,
}));

const mockToast = { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() };
vi.mock('@/context/ToastContext', () => ({
  useToast: () => mockToast,
}));

describe('Public Landing Page & AI Export Copilot', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthState = {
      loading: false,
      authenticated: false,
      user: null,
      memberships: [],
      activeCompanyId: null,
      activeCompany: null,
      activeRole: null,
      permissions: [],
      can: () => false,
      switchCompany: () => {},
      logout: () => {},
      logoutAll: () => {},
    };
  });

  it('renders public landing page sections, navigation, AI disclaimer, and legal modal', async () => {
    render(<LandingView />);

    expect(
      screen.getByRole('heading', { name: /Your Entire Export Business\. One Intelligent Platform\./i })
    ).toBeInTheDocument();

    ['Home', 'Features', 'How It Works', 'AI Capabilities', 'About', 'Contact'].forEach((label) => {
      expect(screen.getAllByRole('link', { name: label }).length).toBeGreaterThanOrEqual(1);
    });

    expect(screen.getAllByRole('link', { name: /Sign In/i }).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByRole('link', { name: /Get Started/i }).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/Why ExportMate AI/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Privacy Policy/i }));
    expect(await screen.findByText(/Privacy Policy Summary/i)).toBeInTheDocument();
  });

  it('submits grounded queries on the dedicated AI Export Copilot page', async () => {
    mockAuthState = {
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
      activeCompany: { _id: 'c1', companyName: 'Green Future Tech', country: 'India' },
      activeRole: 'COMPANY_OWNER',
      permissions: Object.values(PERMISSIONS),
      can: () => true,
      switchCompany: () => {},
      logout: () => {},
      logoutAll: () => {},
    };

    const conversationObj = {
      _id: 'conv-1',
      title: 'Explain my pending export tasks.',
      lastMessageAt: '2026-12-16T10:00:00Z',
      messages: [
        { role: 'user', content: 'Explain my pending export tasks.' },
        {
          role: 'assistant',
          content: 'You have 1 pending validation finding and 1 draft order awaiting review.',
          aiProviderUsed: 'grounded_context_synthesis',
          structuredBreakdown: {
            missingOrUnavailable: ['HS code unverified for Cotton Yarn SKU-01'],
            recommendedActions: [{ label: 'Open Validation Center', href: '/validations' }],
          },
          citations: [{ label: 'Validation Run #VAL-1', kind: 'validation' }],
        },
      ],
    };

    mockGet.mockImplementation((url) => {
      if (url === '/intelligence/assistant/conversations/conv-1') {
        return Promise.resolve({ data: { conversation: conversationObj } });
      }
      if (url === '/intelligence/assistant/conversations') {
        return Promise.resolve({ data: { conversations: [conversationObj] } });
      }
      return Promise.resolve({ data: {} });
    });

    mockPost.mockResolvedValueOnce({
      data: {
        conversationId: 'conv-1',
        answer: 'You have 1 pending validation finding and 1 draft order awaiting review.',
        aiProviderUsed: 'grounded_context_synthesis',
      },
    });

    render(<AiAssistantPage />);

    const promptBtn = await screen.findByRole('button', { name: /Explain my pending export tasks\./i });
    fireEvent.click(promptBtn);

    await waitFor(() => expect(mockPost).toHaveBeenCalledTimes(1));
    expect(await screen.findByText(/1 pending validation finding/i)).toBeInTheDocument();
    expect(screen.getByText(/grounded_context_synthesis/i)).toBeInTheDocument();
    expect(screen.getByText(/HS code unverified for Cotton Yarn SKU-01/i)).toBeInTheDocument();
    expect(screen.getByText(/Validation Run #VAL-1/i)).toBeInTheDocument();
  });

  it('renders ContextualAiButton only when permitted and answers contextual queries', async () => {
    const { rerender } = render(<ContextualAiButton onClick={() => {}} label="Ask AI" />);
    expect(screen.queryByRole('button', { name: /Ask AI/i })).not.toBeInTheDocument();

    mockAuthState = {
      ...mockAuthState,
      authenticated: true,
      activeCompanyId: 'c1',
      permissions: Object.values(PERMISSIONS),
      can: () => true,
    };

    const handleOpen = vi.fn();
    rerender(<ContextualAiButton onClick={handleOpen} label="Ask AI About Order" />);
    const trigger = screen.getByRole('button', { name: /Ask AI About Order/i });
    fireEvent.click(trigger);
    expect(handleOpen).toHaveBeenCalledTimes(1);

    mockPost.mockResolvedValueOnce({
      data: {
        conversationId: 'conv-ctx-1',
        answer: 'Order ORD-2026-0001 is CONFIRMED with USD 24,500 value.',
        aiProviderUsed: 'grounded_context_synthesis',
        citations: [{ label: 'ORD-2026-0001', kind: 'order' }],
      },
    });

    render(
      <ContextualAiModal
        open={true}
        onClose={() => {}}
        title="Order AI Assistance"
        contextEntityType="ORDER"
        contextEntityId="ord-1"
        contextLabel="ORD-2026-0001"
        suggestedQuestions={['Review this order']}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Review this order' }));
    await waitFor(() => expect(mockPost).toHaveBeenCalledTimes(1));
    expect(await screen.findByText(/Order ORD-2026-0001 is CONFIRMED/i)).toBeInTheDocument();
  });
});
