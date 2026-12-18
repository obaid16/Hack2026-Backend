import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { AiResponseRenderer, normalizeAiResponse } from '@/components/ai/AiResponseRenderer';
import { ContextualAiModal } from '@/components/ai/ContextualAiPanel';
import { PERMISSIONS } from '@/constants/permissions';

const mockPost = vi.fn();
vi.mock('@/lib/apiClient', () => ({
  apiClient: {
    post: (...args) => mockPost(...args),
  },
}));

vi.mock('@/context/AuthContext', () => ({
  useAuth: () => ({
    can: (perm) => perm === PERMISSIONS.INTELLIGENCE_ASSISTANT_USE,
  }),
}));

describe('Phase 10 Stage 3 Task 2 - Unified AI Response Renderer', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('renders rich Markdown safely (headings, lists, code blocks, tables) without injecting raw HTML', () => {
    const markdown = [
      '# Export Summary',
      '',
      'Use **FOB** with code `INCOTERM-FOB`. Raw <script>alert("xss")</script> stays text.',
      '',
      '- Verify Commercial Invoice',
      '- Verify Packing List',
      '',
      '1. Confirm HS Code',
      '2. Approve Draft',
      '',
      '| Field | Value |',
      '|---|---|',
      '| Currency | USD |',
      '',
      '```json',
      '{"incoterm":"FOB"}',
      '```',
    ].join('\n');

    const { container } = render(
      <AiResponseRenderer
        response={{
          answer: markdown,
          provider: 'openai',
          model: 'gpt-4o-mini',
        }}
      />
    );

    expect(screen.getByRole('heading', { name: 'Export Summary' })).toBeInTheDocument();
    expect(screen.getByText('FOB')).toHaveClass('font-semibold');
    expect(screen.getByText('INCOTERM-FOB').tagName.toLowerCase()).toBe('code');
    expect(screen.getByText(/<script>alert\("xss"\)<\/script>/i)).toBeInTheDocument();
    expect(container.querySelector('script')).toBeNull();
    expect(screen.getByRole('table')).toBeInTheDocument();
    expect(screen.getByText('{"incoterm":"FOB"}')).toBeInTheDocument();
  });

  it('sanitizes external citation URLs and inline Markdown links against XSS protocols', () => {
    render(
      <AiResponseRenderer
        response={{
          answer: 'Check [Safe Portal](https://www.wcoomd.org/) and [Bad Link](javascript:alert(1)).',
          provider: 'openai',
          citations: [
            { label: 'WCO Tariff', url: 'https://www.wcoomd.org/en.aspx' },
            { label: 'Evil JS Source', url: 'javascript:alert(99)' },
            { label: 'Evil Data Source', sourceUrl: 'data:text/html,<script>1</script>' },
          ],
        }}
      />
    );

    const safeInline = screen.getByRole('link', { name: /Safe Portal/i });
    expect(safeInline).toHaveAttribute('href', 'https://www.wcoomd.org/');
    expect(safeInline).toHaveAttribute('rel', 'noopener noreferrer');

    const safeCitation = screen.getByRole('link', { name: /WCO Tariff/i });
    expect(safeCitation).toHaveAttribute('href', 'https://www.wcoomd.org/en.aspx');

    // Unsafe URLs must render as plain text, not anchor links
    expect(screen.getByText(/Bad Link/i)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Bad Link/i })).not.toBeInTheDocument();
    expect(screen.getByText('Evil JS Source')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Evil JS Source/i })).not.toBeInTheDocument();
    expect(screen.getByText('Evil Data Source')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Evil Data Source/i })).not.toBeInTheDocument();
  });

  it('renders fallback notices accurately and omits them for live openai responses', () => {
    const { rerender } = render(
      <AiResponseRenderer
        response={{
          answer: 'Fallback content',
          provider: 'grounded_context_synthesis_fallback',
          fallbackUsed: true,
          fallbackReason: 'OpenAI timeout',
        }}
      />
    );

    expect(screen.getByRole('status')).toHaveTextContent(/OpenAI request encountered an issue \(OpenAI timeout\)/i);

    rerender(
      <AiResponseRenderer
        response={{
          answer: 'Microservice offline fallback',
          provider: 'UNAVAILABLE',
          fallbackUsed: true,
        }}
      />
    );
    expect(screen.getByRole('status')).toHaveTextContent(/Python AI microservice was unreachable/i);

    rerender(
      <AiResponseRenderer
        response={{
          answer: 'Live OpenAI answer',
          provider: 'openai',
          model: 'gpt-4o-mini',
          fallbackUsed: false,
        }}
      />
    );
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('renders missing-data warnings, verified facts, and recommendations in distinct sections without fabricating optional metadata', () => {
    render(
      <AiResponseRenderer
        response={{
          answer: 'Transaction summary.',
          provider: 'openai',
          structuredBreakdown: {
            verifiedFacts: [{ sourceLabel: 'Order #ORD-1', summary: 'Confirmed USD 15,000' }],
            missingOrUnavailable: ['HS code unverified for product Cotton Yarn'],
            recommendedActions: [{ label: 'Review Orders', href: '/orders' }],
          },
          missingDataWarnings: ['HS code unverified for product Cotton Yarn', 'Country of origin certificate missing'],
        }}
      />
    );

    // Verified facts vs recommendations separation
    expect(screen.getByText(/Verified Company Records \(1\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Order #ORD-1:/i)).toBeInTheDocument();
    expect(screen.getByText(/Recommended Next Actions/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Review Orders/i })).toHaveAttribute('href', '/orders');

    // Deduplicated missing warnings
    expect(screen.getAllByText('HS code unverified for product Cotton Yarn')).toHaveLength(1);
    expect(screen.getByText('Country of origin certificate missing')).toBeInTheDocument();

    // Confidence was omitted in payload -> must NOT invent a confidence badge
    expect(screen.queryByTestId('ai-confidence-badge')).not.toBeInTheDocument();
  });

  it('normalizes disparate schemas across ExportMate AI modules cleanly', () => {
    const insightsNorm = normalizeAiResponse({
      executiveSummary: 'Insights summary',
      confidence: 0.85,
      dataLimitations: ['Internal data only'],
      recommendedActions: ['Verify late shipment'],
    });
    expect(insightsNorm.content).toBe('Insights summary');
    expect(insightsNorm.confidencePercent).toBe(85);
    expect(insightsNorm.missingWarnings).toEqual(['Internal data only']);
    expect(insightsNorm.recommendations).toEqual(['Verify late shipment']);

    const docNorm = normalizeAiResponse({
      explanation: 'Quantity mismatch',
      confidence: 0.92,
      provider: 'openai',
    });
    expect(docNorm.content).toBe('Quantity mismatch');
    expect(docNorm.confidencePercent).toBe(92);

    const hsNorm = normalizeAiResponse({
      classificationReasoning: { summary: 'Compare 610910 vs 610990' },
      officialSources: [{ title: 'WCO HS', url: 'https://www.wcoomd.org/' }],
      missingInformation: ['compositionRatio'],
    });
    expect(hsNorm.content).toBe('Compare 610910 vs 610990');
    expect(hsNorm.citations[0].url).toBe('https://www.wcoomd.org/');
    expect(hsNorm.missingWarnings).toEqual(['compositionRatio']);
  });

  it('supports loading, error + retry, empty states, and responsive wrapping classes', () => {
    const onRetry = vi.fn();
    const { container, rerender } = render(<AiResponseRenderer loading loadingLabel="Analyzing documents..." />);
    expect(screen.getByText('Analyzing documents...')).toBeInTheDocument();

    rerender(<AiResponseRenderer error="AI service timeout" onRetry={onRetry} />);
    expect(screen.getByRole('alert')).toHaveTextContent('AI service timeout');
    fireEvent.click(screen.getByRole('button', { name: /Retry/i }));
    expect(onRetry).toHaveBeenCalledTimes(1);

    rerender(<AiResponseRenderer response={{}} emptyMessage="No AI output available yet." />);
    expect(screen.getByText('No AI output available yet.')).toBeInTheDocument();

    rerender(
      <AiResponseRenderer
        response={{
          answer: '| Col A | Col B |\n|---|---|\n| 1 | 2 |',
          provider: 'openai',
        }}
      />
    );
    const root = container.firstElementChild;
    expect(root.className).toContain('min-w-0');
    expect(root.className).toContain('break-words');
    const tableWrapper = screen.getByRole('table').closest('div');
    expect(tableWrapper.className).toContain('overflow-x-auto');
  });

  it('renders grounded Markdown guidance and safe citations inside ContextualAiModal', async () => {
    mockPost.mockResolvedValueOnce({
      data: {
        answer: '## Shipment Advice\n\n- Confirm **Bill of Lading** draft.',
        aiProviderUsed: 'grounded_context_synthesis',
        citations: [{ label: 'Shipment SHP-100', kind: 'shipment', url: 'https://example.com/shp' }],
        structuredBreakdown: {
          missingOrUnavailable: ['Missing HS code on line item 1'],
        },
      },
    });

    render(
      <ContextualAiModal
        open
        onClose={vi.fn()}
        contextEntityType="SHIPMENT"
        contextEntityId="shp-1"
        suggestedQuestions={['Check shipment readiness']}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Check shipment readiness' }));

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Shipment Advice' })).toBeInTheDocument();
    });
    expect(screen.getByText('Bill of Lading')).toHaveClass('font-semibold');
    expect(screen.getByText('Missing HS code on line item 1')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Shipment SHP-100/i })).toHaveAttribute('href', 'https://example.com/shp');
  });
});
