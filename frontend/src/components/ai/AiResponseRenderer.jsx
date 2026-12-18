'use client';

import { Fragment } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Bot,
  CheckCircle2,
  ExternalLink,
  FileCheck2,
  Info,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { LoadingSpinner } from '@/components/ui/States';
import { formatDate, safeExternalUrl } from '@/lib/format';

/**
 * Safely renders inline Markdown tokens (**bold**, `code`, and [label](url) links).
 * Never injects raw HTML; external URLs are sanitized via safeExternalUrl().
 */
export function renderInlineMarkdown(text) {
  const input = String(text ?? '');
  if (!input) return null;

  const tokenRegex = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/g;
  const parts = input.split(tokenRegex);

  return parts.map((part, idx) => {
    if (!part) return null;

    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-[#082B4C]">
          {part.slice(2, -2)}
        </strong>
      );
    }

    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={idx}
          className="rounded border border-surface-border/70 bg-white/90 px-1 py-0.5 font-mono text-[11px] text-[#082B4C]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }

    const linkMatch = part.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
    if (linkMatch) {
      const label = linkMatch[1];
      const safeHref = safeExternalUrl(linkMatch[2]);
      if (safeHref) {
        return (
          <a
            key={idx}
            href={safeHref}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-0.5 font-medium text-[#078F85] underline decoration-[#08B6A5]/50 hover:text-[#082B4C]"
          >
            <span>{label}</span>
            <ExternalLink className="h-2.5 w-2.5 shrink-0" />
          </a>
        );
      }
      return <Fragment key={idx}>{label}</Fragment>;
    }

    return <Fragment key={idx}>{part}</Fragment>;
  });
}

/**
 * Safely renders multi-block Markdown content:
 * fenced code blocks, headings (#-####), bullet lists, numbered lists,
 * pipe tables, and wrapped paragraphs.
 */
export function AiMarkdownContent({ content, className = '' }) {
  const raw = String(content ?? '').trim();
  if (!raw) return null;

  const lines = raw.split(/\r?\n/);
  const blocks = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Fenced code block (```lang ... ```)
    if (trimmed.startsWith('```')) {
      const lang = trimmed.slice(3).trim();
      const codeLines = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length && lines[i].trim().startsWith('```')) {
        i += 1;
      }
      blocks.push({ type: 'code', lang, code: codeLines.join('\n') });
      continue;
    }

    // Markdown table detection
    if (
      trimmed.startsWith('|') &&
      i + 1 < lines.length &&
      /^\|?[\s:-]+\|/.test(lines[i + 1].trim())
    ) {
      const parseRow = (rowStr) =>
        rowStr
          .trim()
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((cell) => cell.trim());

      const headers = parseRow(trimmed);
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        rows.push(parseRow(lines[i]));
        i += 1;
      }
      blocks.push({ type: 'table', headers, rows });
      continue;
    }

    // Unordered list
    if (/^[-*•]\s+/.test(trimmed)) {
      const items = [];
      while (i < lines.length && /^[-*•]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*•]\s+/, ''));
        i += 1;
      }
      blocks.push({ type: 'ul', items });
      continue;
    }

    // Ordered list
    if (/^\d+\.\s+/.test(trimmed)) {
      const items = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ''));
        i += 1;
      }
      blocks.push({ type: 'ol', items });
      continue;
    }

    // Headings
    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      blocks.push({ type: 'heading', level: headingMatch[1].length, text: headingMatch[2] });
      i += 1;
      continue;
    }

    // Paragraph
    const paraLines = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !lines[i].trim().startsWith('```') &&
      !/^[-*•]\s+/.test(lines[i].trim()) &&
      !/^\d+\.\s+/.test(lines[i].trim()) &&
      !/^#{1,4}\s+/.test(lines[i].trim()) &&
      !(lines[i].trim().startsWith('|') && i + 1 < lines.length && /^\|?[\s:-]+\|/.test(lines[i + 1].trim()))
    ) {
      paraLines.push(lines[i].trim());
      i += 1;
    }
    blocks.push({ type: 'p', text: paraLines.join(' ') });
  }

  return (
    <div className={`min-w-0 space-y-2.5 leading-relaxed ${className}`}>
      {blocks.map((block, idx) => {
        if (block.type === 'code') {
          return (
            <div key={idx} className="overflow-hidden rounded-lg border border-surface-border bg-[#082B4C] text-slate-100">
              {block.lang && (
                <div className="border-b border-white/10 bg-[#061D35] px-3 py-1 font-mono text-[10px] uppercase tracking-wider text-slate-300">
                  {block.lang}
                </div>
              )}
              <pre className="max-w-full overflow-x-auto p-3 font-mono text-[11px] leading-relaxed">
                <code>{block.code}</code>
              </pre>
            </div>
          );
        }

        if (block.type === 'heading') {
          const sizeClass =
            block.level === 1
              ? 'text-sm font-bold'
              : block.level === 2
                ? 'text-[13px] font-bold'
                : 'text-xs font-bold';
          return (
            <h4 key={idx} className={`pt-1 break-words text-[#082B4C] ${sizeClass}`}>
              {renderInlineMarkdown(block.text)}
            </h4>
          );
        }

        if (block.type === 'ul') {
          return (
            <ul key={idx} className="list-disc space-y-1 pl-4 text-xs text-ink-primary">
              {block.items.map((item, j) => (
                <li key={j} className="break-words">
                  {renderInlineMarkdown(item)}
                </li>
              ))}
            </ul>
          );
        }

        if (block.type === 'ol') {
          return (
            <ol key={idx} className="list-decimal space-y-1 pl-4 text-xs text-ink-primary">
              {block.items.map((item, j) => (
                <li key={j} className="break-words">
                  {renderInlineMarkdown(item)}
                </li>
              ))}
            </ol>
          );
        }

        if (block.type === 'table') {
          return (
            <div key={idx} className="max-w-full overflow-x-auto rounded-lg border border-surface-border bg-white">
              <table className="min-w-full divide-y divide-surface-border text-left text-[11px]">
                <thead className="bg-[#F5F8FA] text-[#082B4C]">
                  <tr>
                    {block.headers.map((h, hi) => (
                      <th key={hi} className="whitespace-nowrap px-2.5 py-1.5 font-semibold">
                        {renderInlineMarkdown(h)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-surface-border">
                  {block.rows.map((row, ri) => (
                    <tr key={ri}>
                      {block.headers.map((_, ci) => (
                        <td key={ci} className="px-2.5 py-1.5 text-ink-primary">
                          {renderInlineMarkdown(row[ci] || '')}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }

        return (
          <p key={idx} className="whitespace-pre-wrap break-words text-xs text-ink-primary">
            {renderInlineMarkdown(block.text)}
          </p>
        );
      })}
    </div>
  );
}

function dedupeStrings(items = []) {
  const seen = new Set();
  const out = [];
  for (const item of items) {
    const str = String(item ?? '').trim();
    if (!str || seen.has(str)) continue;
    seen.add(str);
    out.push(str);
  }
  return out;
}

/**
 * Normalizes disparate ExportMate AI backend payloads into a unified display shape
 * without inventing confidence, facts, or missing metadata.
 */
export function normalizeAiResponse(response) {
  if (!response || typeof response !== 'object') {
    return null;
  }

  const breakdown = response.structuredBreakdown || {};
  const content =
    response.answer ??
    response.content ??
    response.reply ??
    response.executiveSummary ??
    response.explanation ??
    response.summary ??
    response.classificationReasoning?.summary ??
    '';

  const provider = String(response.provider || response.aiProviderUsed || '').trim();
  const model = String(response.model || '').trim();
  const usageTokensRaw = response.usageMetrics?.totalTokens ?? response.usage?.totalTokens;
  const totalTokens =
    typeof usageTokensRaw === 'number' && Number.isFinite(usageTokensRaw) && usageTokensRaw > 0
      ? usageTokensRaw
      : null;

  let confidencePercent = null;
  if (typeof response.confidence === 'number' && Number.isFinite(response.confidence)) {
    const pct = response.confidence <= 1 ? response.confidence * 100 : response.confidence;
    confidencePercent = Math.round(pct);
  }

  const isFallback =
    Boolean(response.fallbackUsed) ||
    Boolean(provider && provider !== 'openai');

  const missingWarnings = dedupeStrings([
    ...(Array.isArray(response.missingDataWarnings) ? response.missingDataWarnings : []),
    ...(Array.isArray(breakdown.missingOrUnavailable) ? breakdown.missingOrUnavailable : []),
    ...(Array.isArray(response.missingInformation) ? response.missingInformation : []),
    ...(Array.isArray(response.dataLimitations) ? response.dataLimitations : []),
  ]);

  const verifiedFacts = Array.isArray(breakdown.verifiedFacts)
    ? breakdown.verifiedFacts
    : Array.isArray(response.verifiedFacts)
      ? response.verifiedFacts
      : [];

  const estimatedCalculations = Array.isArray(breakdown.estimatedCalculations)
    ? breakdown.estimatedCalculations
    : [];

  const rawRecommendations =
    response.recommendedActions ??
    breakdown.recommendedActions ??
    response.recommendations ??
    [];
  const recommendations = Array.isArray(rawRecommendations) ? rawRecommendations : [];

  const rawCitations = Array.isArray(response.citations)
    ? response.citations
    : Array.isArray(response.officialSources)
      ? response.officialSources
      : [];

  const citations = rawCitations
    .map((c) => {
      if (typeof c === 'string') {
        return { label: c, kind: '', url: null, verifiedDate: null };
      }
      if (!c || typeof c !== 'object') return null;
      return {
        label: c.label || c.title || c.sourceName || c.kind || 'Reference Source',
        kind: c.kind || '',
        url: safeExternalUrl(c.url || c.sourceUrl),
        verifiedDate: c.lastVerifiedDate || null,
      };
    })
    .filter(Boolean);

  return {
    content: typeof content === 'string' ? content : String(content || ''),
    generalExplanation: response.generalExplanation ? String(response.generalExplanation) : '',
    provider,
    model,
    totalTokens,
    confidencePercent,
    uncertaintyLevel: response.uncertainty?.level || '',
    isFallback,
    explicitFallbackUsed: Boolean(response.fallbackUsed),
    fallbackReason: response.fallbackReason ? String(response.fallbackReason) : '',
    missingWarnings,
    verifiedFacts,
    estimatedCalculations,
    recommendations,
    citations,
  };
}

function isSafeInternalHref(href) {
  return typeof href === 'string' && href.startsWith('/') && !href.startsWith('//');
}

export function AiResponseRenderer({
  response = null,
  content = undefined,
  title = 'ExportMate Copilot',
  subtitle = '',
  compact = false,
  loading = false,
  loadingLabel = 'Generating grounded AI guidance...',
  error = '',
  onRetry = null,
  emptyMessage = '',
  headerActions = null,
  headerBadges = null,
  showHeader = true,
  showFallbackNotice = true,
  showVerifiedFacts = true,
  showMissingWarnings = true,
  showRecommendations = true,
  showCitations = true,
  missingTitle = 'Missing or Requires Verification',
  recommendationsTitle = 'Recommended Next Actions',
  citationsTitle = 'Sources & Citations',
  disclaimer = '',
  children = null,
  className = '',
}) {
  if (loading && !response) {
    return (
      <div className={`rounded-2xl border border-surface-border bg-white p-4 shadow-card ${className}`}>
        <LoadingSpinner label={loadingLabel} />
      </div>
    );
  }

  if (error && !response) {
    return (
      <div
        role="alert"
        className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800 ${className}`}
      >
        <span>{error}</span>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex items-center gap-1 rounded-lg border border-rose-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100"
          >
            <RefreshCw className="h-3 w-3" />
            Retry
          </button>
        )}
      </div>
    );
  }

  const normalized = normalizeAiResponse(response);
  const bodyContent =
    content === false
      ? ''
      : typeof content === 'string'
        ? content
        : normalized?.content || '';

  const hasRenderableData =
    Boolean(bodyContent) ||
    Boolean(normalized?.generalExplanation) ||
    Boolean(showVerifiedFacts && normalized?.verifiedFacts?.length) ||
    Boolean(normalized?.estimatedCalculations?.length) ||
    Boolean(showMissingWarnings && normalized?.missingWarnings?.length) ||
    Boolean(showRecommendations && normalized?.recommendations?.length) ||
    Boolean(showCitations && normalized?.citations?.length) ||
    Boolean(children);

  if (!normalized || !hasRenderableData) {
    if (!emptyMessage) return null;
    return (
      <div className={`rounded-xl border border-dashed border-surface-border bg-surface-canvas px-4 py-3 text-xs text-ink-secondary ${className}`}>
        {emptyMessage}
      </div>
    );
  }

  const isOpenAi = normalized.provider === 'openai';
  const showFallback =
    showFallbackNotice &&
    (normalized.explicitFallbackUsed || (Boolean(normalized.provider) && !isOpenAi));

  return (
    <div
      className={`min-w-0 space-y-3 break-words ${
        compact ? 'text-xs' : 'text-xs'
      } ${className}`}
    >
      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800"
        >
          <span>{error}</span>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex items-center gap-1 rounded-md border border-rose-300 bg-white px-2 py-0.5 text-[11px] font-semibold text-rose-700 hover:bg-rose-100"
            >
              <RefreshCw className="h-3 w-3" />
              Retry
            </button>
          )}
        </div>
      )}

      {showHeader && (
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <Bot className="h-3.5 w-3.5 shrink-0 text-[#08B6A5]" />
              <span className="font-bold text-[#082B4C]">{title}</span>
              {subtitle && (
                <span className="rounded bg-[#DDF7F2] px-2 py-0.5 text-[10px] font-semibold text-[#082B4C]">
                  {subtitle}
                </span>
              )}
              {headerBadges}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {normalized.confidencePercent !== null && (
              <span
                className="rounded-full border border-surface-border bg-white px-2 py-0.5 text-[10px] font-semibold text-[#082B4C]"
                data-testid="ai-confidence-badge"
              >
                Confidence: {normalized.confidencePercent}%
                {normalized.uncertaintyLevel ? ` (${normalized.uncertaintyLevel} Uncertainty)` : ''}
              </span>
            )}

            {normalized.provider && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-surface-border bg-white px-2 py-0.5 text-[10px] font-semibold text-ink-secondary">
                <span>
                  {isOpenAi
                    ? `OpenAI LLM${normalized.model ? ` (${normalized.model})` : ''}`
                    : `Grounded Synthesis (${normalized.provider})`}
                </span>
                {normalized.totalTokens !== null && (
                  <span className="border-l border-surface-border pl-1.5 text-[#078F85]">
                    {normalized.totalTokens} tokens
                  </span>
                )}
              </span>
            )}

            {headerActions}
          </div>
        </div>
      )}

      {showFallback && (
        <div
          role="status"
          className="flex items-start gap-2 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-2 text-[11px] text-sky-900"
        >
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-600" />
          <span>
            {normalized.provider === 'UNAVAILABLE' || normalized.provider === 'AI_SERVICE_UNAVAILABLE'
              ? 'Python AI microservice was unreachable; showing verified database fallback summary.'
              : normalized.provider === 'grounded_context_synthesis_fallback'
                ? `OpenAI request encountered an issue (${normalized.fallbackReason || 'fallback'}); safely fell back to verified database-grounded synthesis.`
                : normalized.fallbackReason
                  ? `Deterministic fallback active (${normalized.fallbackReason}).`
                  : 'OpenAI LLM is not configured or unavailable; showing grounded deterministic synthesis from authorized records.'}
          </span>
        </div>
      )}

      {bodyContent && <AiMarkdownContent content={bodyContent} />}

      {normalized.generalExplanation && (
        <div className="rounded-xl border border-surface-border bg-white p-2.5 text-[11px]">
          <p className="mb-1 flex items-center gap-1 font-semibold text-[#082B4C]">
            <BookOpen className="h-3.5 w-3.5 shrink-0 text-[#08B6A5]" />
            General Export Explanation
          </p>
          <AiMarkdownContent content={normalized.generalExplanation} className="text-ink-secondary" />
        </div>
      )}

      {showVerifiedFacts && normalized.verifiedFacts.length > 0 && (
        <div className="rounded-xl border border-[#8CE2D6]/70 bg-white p-2.5 text-[11px]">
          <p className="mb-1 flex items-center gap-1 font-semibold text-[#082B4C]">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#078F85]" />
            Verified Company Records ({normalized.verifiedFacts.length})
          </p>
          <ul className="space-y-0.5 text-ink-secondary">
            {normalized.verifiedFacts.slice(0, compact ? 4 : 8).map((vf, vi) => (
              <li key={vi} className="break-words">
                {typeof vf === 'string' ? (
                  vf
                ) : (
                  <>
                    {vf.sourceLabel && <strong className="text-[#082B4C]">{vf.sourceLabel}: </strong>}
                    {vf.summary}
                  </>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {normalized.estimatedCalculations.length > 0 && (
        <div className="rounded-xl border border-surface-border bg-white p-2.5 text-[11px]">
          <p className="font-semibold text-[#082B4C]">Deterministic Cost Estimates</p>
          {normalized.estimatedCalculations.map((est, ei) => (
            <p key={ei} className="mt-0.5 break-words text-ink-secondary">
              {est.estimateNumber && <strong>{est.estimateNumber}: </strong>}
              {est.summary}
            </p>
          ))}
        </div>
      )}

      {showMissingWarnings && normalized.missingWarnings.length > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50/75 p-2.5 text-[11px] text-amber-900">
          <p className="mb-1 flex items-center gap-1 font-semibold">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600" />
            {missingTitle}
          </p>
          <ul className="list-disc space-y-0.5 pl-4">
            {normalized.missingWarnings.slice(0, compact ? 5 : 10).map((m, mi) => (
              <li key={mi} className="break-words">
                {m}
              </li>
            ))}
          </ul>
        </div>
      )}

      {showRecommendations && normalized.recommendations.length > 0 && (
        <div className="rounded-xl border border-surface-border bg-white p-2.5 text-[11px]">
          <p className="mb-1.5 flex items-center gap-1 font-semibold text-[#082B4C]">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#08B6A5]" />
            {recommendationsTitle}
          </p>
          {normalized.recommendations.every((item) => item && typeof item === 'object' && item.href) ? (
            <div className="flex flex-wrap gap-2">
              {normalized.recommendations.map((act, idx) => {
                const safeExt = safeExternalUrl(act.href);
                if (isSafeInternalHref(act.href)) {
                  return (
                    <Link
                      key={act.href || idx}
                      href={act.href}
                      className="inline-flex items-center gap-1 rounded-lg bg-[#082B4C] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#102B50]"
                    >
                      {act.label}
                      <ArrowRight className="h-3 w-3 text-[#5CE8D5]" />
                    </Link>
                  );
                }
                if (safeExt) {
                  return (
                    <a
                      key={safeExt || idx}
                      href={safeExt}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg bg-[#082B4C] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#102B50]"
                    >
                      {act.label}
                      <ExternalLink className="h-3 w-3 text-[#5CE8D5]" />
                    </a>
                  );
                }
                return (
                  <span key={idx} className="rounded-lg border border-surface-border px-2 py-0.5 text-ink-secondary">
                    {act.label || String(act)}
                  </span>
                );
              })}
            </div>
          ) : (
            <ul className="list-disc space-y-1 pl-4 text-ink-primary">
              {normalized.recommendations.map((act, idx) => (
                <li key={idx} className="break-words">
                  {typeof act === 'string' ? act : act?.label || JSON.stringify(act)}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {showCitations && normalized.citations.length > 0 && (
        <div className="space-y-1 pt-0.5">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-ink-secondary">
            {citationsTitle}
          </p>
          <div className="flex flex-wrap gap-1.5">
            {normalized.citations.slice(0, compact ? 6 : 12).map((c, ci) =>
              c.url ? (
                <a
                  key={ci}
                  href={c.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-full border border-surface-border bg-white px-2.5 py-0.5 text-[10px] font-medium text-[#078F85] transition-colors hover:border-[#08B6A5] hover:underline"
                >
                  <FileCheck2 className="h-3 w-3 shrink-0 text-[#08B6A5]" />
                  <span>{c.label}</span>
                  {c.verifiedDate && (
                    <span className="text-ink-secondary">({formatDate(c.verifiedDate)})</span>
                  )}
                  <ExternalLink className="h-2.5 w-2.5 shrink-0" />
                </a>
              ) : (
                <span
                  key={ci}
                  className="inline-flex items-center gap-1 rounded-full border border-surface-border bg-white px-2.5 py-0.5 text-[10px] font-medium text-[#082B4C]"
                >
                  <FileCheck2 className="h-3 w-3 shrink-0 text-[#08B6A5]" />
                  <span>{c.label}</span>
                  {c.verifiedDate && (
                    <span className="text-ink-secondary">({formatDate(c.verifiedDate)})</span>
                  )}
                </span>
              )
            )}
          </div>
        </div>
      )}

      {children}

      {disclaimer && (
        <p className="flex items-center gap-1.5 border-t border-surface-border pt-2 text-[10px] text-ink-secondary">
          <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#08B6A5]" />
          <span>{disclaimer}</span>
        </p>
      )}
    </div>
  );
}
