import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import LandingView from '@/components/landing/LandingView';
import AiAssistantPage from '@/app/ai-assistant/page';
import { ContextualAiButton, ContextualAiModal } from '@/components/ai/ContextualAiPanel';
import { PERMISSIONS } from '@/constants/permissions';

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

  it('supports copy, regenerate, suggested follow-up click, table rendering, and error retry on AI Export Copilot', async () => {
    mockAuthState = {
      ...mockAuthState,
      authenticated: true,
      user: { name: 'Tamanna Ansari', email: 'tamanna@exportmate.test' },
      activeCompanyId: 'c1',
      activeCompany: { _id: 'c1', companyName: 'Green Future Tech', country: 'India' },
      permissions: Object.values(PERMISSIONS),
      can: () => true,
    };

    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });

    const convInitial = {
      _id: 'conv-p4',
      title: 'Compare FOB and CIF',
      lastMessageAt: '2026-12-17T10:00:00Z',
      messages: [
        { role: 'user', content: 'Compare FOB and CIF' },
        {
          role: 'assistant',
          content: 'Comparison:\n\n| Term | Risk Transfer |\n|---|---|\n| FOB | Vessel rail |\n| CIF | Vessel rail |',
          generalExplanation: 'CIF includes seller-paid freight and marine insurance.',
          suggestedQuestions: ['Check my active quotations'],
          provider: 'openai',
          model: 'gpt-4o-mini',
          usageMetrics: { totalTokens: 120 },
        },
      ],
    };

    const convRegen = {
      ...convInitial,
      messages: [
        convInitial.messages[0],
        {
          ...convInitial.messages[1],
          content: 'Regenerated Incoterms comparison for your team.',
        },
      ],
    };

    let regenDone = false;
    mockGet.mockImplementation((url) => {
      if (url === '/intelligence/assistant/conversations/conv-p4') {
        return Promise.resolve({ data: { conversation: regenDone ? convRegen : convInitial } });
      }
      if (url === '/intelligence/assistant/conversations') {
        return Promise.resolve({ data: { conversations: [regenDone ? convRegen : convInitial] } });
      }
      return Promise.resolve({ data: {} });
    });

    mockPost
      .mockRejectedValueOnce(new Error('Temporary OpenAI timeout'))
      .mockResolvedValueOnce({ data: { conversationId: 'conv-p4', answer: convInitial.messages[1].content } })
      .mockImplementation((url) => {
        if (url === '/intelligence/assistant/conversations/conv-p4/regenerate') {
          regenDone = true;
          return Promise.resolve({ data: { conversationId: 'conv-p4', answer: 'Regenerated Incoterms comparison for your team.' } });
        }
        return Promise.resolve({ data: { conversationId: 'conv-p4', answer: 'Follow-up answer' } });
      });

    render(<AiAssistantPage />);

    // Error -> Retry button flow
    fireEvent.click(await screen.findByRole('button', { name: /Compare FOB, CIF, and DDP Incoterms\./i }));
    expect(await screen.findByText(/Temporary OpenAI timeout/i)).toBeInTheDocument();

    fireEvent.click(screen.getAllByRole('button', { name: /Retry/i })[0]);
    expect(await screen.findByText(/CIF includes seller-paid freight/i)).toBeInTheDocument();
    expect(screen.getByRole('table')).toBeInTheDocument();
    expect(screen.getByText(/OpenAI LLM \(gpt-4o-mini\)/i)).toBeInTheDocument();

    // Copy response
    fireEvent.click(screen.getByRole('button', { name: /Copy response/i }));
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));

    // Regenerate response
    fireEvent.click(screen.getByRole('button', { name: /Regenerate response/i }));
    expect(await screen.findByText(/Regenerated Incoterms comparison for your team\./i)).toBeInTheDocument();

    // Follow-up chip click
    fireEvent.click(screen.getByRole('button', { name: /Check my active quotations/i }));
    await waitFor(() => expect(mockPost).toHaveBeenCalledWith('/intelligence/assistant/query', expect.objectContaining({
      question: 'Check my active quotations',
      conversationId: 'conv-p4',
    })));
  });

  it('switches to Document Analyzer tab, runs analysis, renders comparison, and accepts human review corrections', async () => {
    mockAuthState = {
      ...mockAuthState,
      authenticated: true,
      user: { name: 'Tamanna Ansari', email: 'tamanna@exportmate.test' },
      activeCompanyId: 'c1',
      activeCompany: { _id: 'c1', companyName: 'Green Future Tech', country: 'India' },
      permissions: Object.values(PERMISSIONS),
      can: () => true,
    };

    const docs = [
      { _id: 'doc-1', documentTitle: 'Buyer PO #1', originalFileName: 'po.pdf', category: 'PURCHASE_ORDER', status: 'AVAILABLE' },
      { _id: 'doc-2', documentTitle: 'Commercial Invoice #1', originalFileName: 'ci.pdf', category: 'COMMERCIAL_INVOICE', status: 'AVAILABLE' },
    ];

    const analysisResult = {
      analysisId: 'anl-1',
      analysisNumber: 'ANL-2026-00001',
      documentIds: ['doc-1', 'doc-2'],
      severity: 'CRITICAL',
      confidence: 0.88,
      explanation: 'Quantity mismatch found between Buyer PO #1 and Commercial Invoice #1.',
      provider: 'openai',
      model: 'gpt-4o-mini',
      fallbackUsed: false,
      usage: { totalTokens: 190 },
      extractedFields: [
        { documentId: 'doc-1', documentLabel: 'Buyer PO #1', fieldLabel: 'Quantity', value: 100, confidence: 0.95 },
      ],
      missingFields: [
        { documentId: 'doc-2', documentLabel: 'Commercial Invoice #1', fieldLabel: 'HS Code', severity: 'HIGH', reason: 'Missing HS Code' },
      ],
      inconsistencies: [
        {
          affectedDocument: 'Commercial Invoice #1',
          field: 'quantity',
          observedValue: 80,
          expectedOrComparisonValue: 100,
          severity: 'CRITICAL',
          reason: 'Quantity mismatch (80 vs 100)',
          recommendedAction: 'Align quantity to 100',
          isLegitimateVariation: false,
        },
      ],
      crossDocumentComparison: [
        {
          field: 'quantity',
          fieldLabel: 'Quantity',
          status: 'MISMATCH',
          values: [
            { documentId: 'doc-1', documentLabel: 'Buyer PO #1', value: 100 },
            { documentId: 'doc-2', documentLabel: 'Commercial Invoice #1', value: 80 },
          ],
        },
      ],
      recommendedCorrection: [
        {
          _id: 'corr-1',
          documentId: 'doc-2',
          affectedDocument: 'Commercial Invoice #1',
          fieldKey: 'quantity',
          currentValue: 80,
          suggestedValue: 100,
          reason: 'Matches Buyer PO #1',
          reviewStatus: 'PENDING',
        },
      ],
    };

    mockGet.mockImplementation((url) => {
      if (url === '/documents') return Promise.resolve({ data: { documents: docs } });
      if (url === '/intelligence/documents/analyses') return Promise.resolve({ data: { analyses: [] } });
      return Promise.resolve({ data: {} });
    });

    mockPost.mockImplementation((url) => {
      if (url === '/intelligence/documents/analyze') {
        return Promise.resolve({ data: analysisResult });
      }
      if (url === '/intelligence/documents/analyses/anl-1/corrections/corr-1/decision') {
        return Promise.resolve({
          data: {
            analysis: {
              ...analysisResult,
              _id: 'anl-1',
              recommendedCorrection: [{ ...analysisResult.recommendedCorrection[0], reviewStatus: 'ACCEPTED' }],
            },
          },
        });
      }
      return Promise.resolve({ data: {} });
    });

    render(<AiAssistantPage />);

    fireEvent.click(screen.getByRole('button', { name: 'Document Analyzer' }));
    const checkbox1 = await screen.findByLabelText(/Buyer PO #1/i);
    const checkbox2 = await screen.findByLabelText(/Commercial Invoice #1/i);
    fireEvent.click(checkbox1);
    fireEvent.click(checkbox2);

    fireEvent.click(screen.getByRole('button', { name: /Analyze Selected/i }));

    expect(await screen.findByText(/Analysis Report ANL-2026-00001/i)).toBeInTheDocument();
    expect(screen.getByText(/Quantity mismatch \(80 vs 100\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Side-by-Side Document Comparison/i)).toBeInTheDocument();
    expect(screen.getByText(/Missing HS Code/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /^Accept$/i }));
    await waitFor(() =>
      expect(mockPost).toHaveBeenCalledWith(
        '/intelligence/documents/analyses/anl-1/corrections/corr-1/decision',
        { decision: 'ACCEPTED' }
      )
    );
    expect(await screen.findByText(/ACCEPTED/i)).toBeInTheDocument();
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
