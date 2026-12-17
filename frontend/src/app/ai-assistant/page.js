'use client';

import { Fragment, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Bot,
  Check,
  Copy,
  Eraser,
  FileCheck2,
  History,
  Info,
  Loader2,
  MessageSquarePlus,
  Pencil,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { ErrorAlert } from '@/components/ui/States';
import { PERMISSIONS } from '@/constants/permissions';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { apiClient } from '@/lib/apiClient';
import { formatDate } from '@/lib/format';
import { DocumentAnalyzerSection } from '@/components/ai/DocumentAnalyzerSection';

const SUGGESTED_QUESTIONS = [
  'Explain my pending export tasks.',
  'Explain the export documentation process.',
  'Compare FOB, CIF, and DDP Incoterms.',
  'Help me create a quotation.',
  'Find discrepancies in my documents.',
  'How do I calculate export costs?',
  'Help me understand an HS code.',
  'Summarize my active shipments.',
];

const CONTEXT_TYPES = [
  { value: '', label: 'All Company Context' },
  { value: 'ORDER', label: 'Specific Order' },
  { value: 'SHIPMENT', label: 'Specific Shipment' },
  { value: 'QUOTATION', label: 'Specific Quotation' },
  { value: 'DOCUMENT', label: 'Specific Document' },
  { value: 'PRODUCT', label: 'Specific Product' },
  { value: 'VALIDATION', label: 'Validation Run' },
];

function renderInlineMarkdown(text) {
  const tokens = String(text || '').split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return tokens.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-[#082B4C]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code key={idx} className="rounded bg-white/80 px-1 py-0.5 font-mono text-[11px] text-[#082B4C]">
          {part.slice(1, -1)}
        </code>
      );
    }
    return <Fragment key={idx}>{part}</Fragment>;
  });
}

function FormattedAiContent({ content }) {
  const lines = String(content || '').split(/\r?\n/);
  const blocks = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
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
      i += 2; // Skip header and separator row
      const rows = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        rows.push(parseRow(lines[i]));
        i += 1;
      }
      blocks.push({ type: 'table', headers, rows });
      continue;
    }

    // Bullet list
    if (/^[-*•]\s+/.test(trimmed)) {
      const items = [];
      while (i < lines.length && /^[-*•]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*•]\s+/, ''));
        i += 1;
      }
      blocks.push({ type: 'ul', items });
      continue;
    }

    // Numbered list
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
      !/^[-*•]\s+/.test(lines[i].trim()) &&
      !/^\d+\.\s+/.test(lines[i].trim()) &&
      !/^#{1,4}\s+/.test(lines[i].trim()) &&
      !lines[i].trim().startsWith('|')
    ) {
      paraLines.push(lines[i].trim());
      i += 1;
    }
    blocks.push({ type: 'p', text: paraLines.join(' ') });
  }

  return (
    <div className="space-y-2.5 leading-relaxed">
      {blocks.map((block, idx) => {
        if (block.type === 'heading') {
          return (
            <p key={idx} className="pt-1 text-xs font-bold text-[#082B4C]">
              {renderInlineMarkdown(block.text)}
            </p>
          );
        }
        if (block.type === 'ul') {
          return (
            <ul key={idx} className="list-disc space-y-1 pl-4 text-xs text-ink-primary">
              {block.items.map((item, j) => (
                <li key={j}>{renderInlineMarkdown(item)}</li>
              ))}
            </ul>
          );
        }
        if (block.type === 'ol') {
          return (
            <ol key={idx} className="list-decimal space-y-1 pl-4 text-xs text-ink-primary">
              {block.items.map((item, j) => (
                <li key={j}>{renderInlineMarkdown(item)}</li>
              ))}
            </ol>
          );
        }
        if (block.type === 'table') {
          return (
            <div key={idx} className="overflow-x-auto rounded-lg border border-surface-border bg-white">
              <table className="min-w-full divide-y divide-surface-border text-left text-[11px]">
                <thead className="bg-[#F5F8FA] text-[#082B4C]">
                  <tr>
                    {block.headers.map((h, hi) => (
                      <th key={hi} className="px-2.5 py-1.5 font-semibold">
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
          <p key={idx} className="whitespace-pre-wrap text-xs text-ink-primary">
            {renderInlineMarkdown(block.text)}
          </p>
        );
      })}
    </div>
  );
}

function AiAssistantWorkspace() {
  const searchParams = useSearchParams();
  const toast = useToast();
  const { activeCompanyId, activeCompany, can } = useAuth();

  const [workspaceTab, setWorkspaceTab] = useState(
    searchParams.get('tab') === 'analyzer' ? 'analyzer' : 'chat'
  );

  const [conversations, setConversations] = useState([]);
  const [activeConversation, setActiveConversation] = useState(null);
  const [loadingList, setLoadingList] = useState(true);
  const [sending, setSending] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const [error, setError] = useState('');
  const [lastFailedAction, setLastFailedAction] = useState(null);
  const [question, setQuestion] = useState(searchParams.get('q') || '');
  const [copiedIndex, setCopiedIndex] = useState(null);
  const [renamingId, setRenamingId] = useState(null);
  const [renameDraft, setRenameDraft] = useState('');

  const [scopeType, setScopeType] = useState(searchParams.get('entityType') || '');
  const [scopeId, setScopeId] = useState(searchParams.get('entityId') || '');
  const [scopeEntities, setScopeEntities] = useState({
    ORDER: [],
    SHIPMENT: [],
    QUOTATION: [],
    DOCUMENT: [],
    PRODUCT: [],
    VALIDATION: [],
  });

  const messagesContainerRef = useRef(null);

  const loadWorkspace = useCallback(async () => {
    if (!activeCompanyId) {
      setLoadingList(false);
      return;
    }
    setLoadingList(true);
    setError('');
    try {
      const settled = await Promise.allSettled([
        can(PERMISSIONS.INTELLIGENCE_ASSISTANT_USE)
          ? apiClient.get('/intelligence/assistant/conversations', { params: { limit: 25 } })
          : Promise.resolve(null),
        apiClient.get('/orders', { params: { limit: 25 } }),
        apiClient.get('/shipments', { params: { limit: 25 } }),
        apiClient.get('/quotations', { params: { limit: 25 } }),
        apiClient.get('/documents', { params: { limit: 25 } }),
        apiClient.get('/products', { params: { limit: 25 } }),
        apiClient.get('/validations/runs', { params: { limit: 20 } }),
      ]);

      if (settled[0].status === 'fulfilled' && settled[0].value) {
        const items = settled[0].value?.data?.conversations || settled[0].value?.data?.items || [];
        setConversations(items);
      }
      setScopeEntities({
        ORDER: (settled[1].status === 'fulfilled' ? settled[1].value?.data?.orders : []) || [],
        SHIPMENT: (settled[2].status === 'fulfilled' ? settled[2].value?.data?.shipments : []) || [],
        QUOTATION: (settled[3].status === 'fulfilled' ? settled[3].value?.data?.quotations : []) || [],
        DOCUMENT: (settled[4].status === 'fulfilled' ? settled[4].value?.data?.documents : []) || [],
        PRODUCT: (settled[5].status === 'fulfilled' ? settled[5].value?.data?.products : []) || [],
        VALIDATION:
          (settled[6].status === 'fulfilled' ? settled[6].value?.data?.validationRuns : []) || [],
      });
    } catch (err) {
      setError(err.message || 'Unable to load AI Export Copilot workspace');
    } finally {
      setLoadingList(false);
    }
  }, [activeCompanyId, can]);

  useEffect(() => {
    loadWorkspace();
  }, [loadWorkspace]);

  useEffect(() => {
    const el = messagesContainerRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [activeConversation?.messages?.length, sending, regenerating]);

  const refreshConversationList = useCallback(async () => {
    const listRes = await apiClient.get('/intelligence/assistant/conversations', { params: { limit: 25 } });
    setConversations(listRes?.data?.conversations || listRes?.data?.items || []);
  }, []);

  const openConversation = async (convId) => {
    try {
      const res = await apiClient.get(`/intelligence/assistant/conversations/${convId}`);
      const conv = res?.data?.conversation || null;
      setActiveConversation(conv);
      setError('');
      setLastFailedAction(null);
      if (conv?.contextScope?.entityType) {
        setScopeType(conv.contextScope.entityType);
        setScopeId(conv.contextScope.entityId || '');
      }
    } catch (err) {
      toast.error(err.message || 'Unable to load conversation thread');
    }
  };

  const clearConversationView = () => {
    setActiveConversation(null);
    setError('');
    setLastFailedAction(null);
    setCopiedIndex(null);
  };

  const sendQuestion = async (promptOverride) => {
    const q = (promptOverride ?? question).trim();
    if (q.length < 2) return;
    setSending(true);
    setError('');
    setLastFailedAction(null);
    try {
      const payload = {
        question: q,
        ...(activeConversation?._id ? { conversationId: activeConversation._id } : {}),
        ...(scopeType && scopeId
          ? { contextScope: { entityType: scopeType, entityId: scopeId } }
          : {}),
      };
      const res = await apiClient.post('/intelligence/assistant/query', payload);
      const convId = res?.data?.conversationId;
      if (!promptOverride) setQuestion('');

      if (convId) {
        await openConversation(convId);
      }
      await refreshConversationList();
    } catch (err) {
      const msg = err.message || 'AI assistant request failed';
      setError(msg);
      setLastFailedAction(() => () => sendQuestion(q));
      toast.error(msg);
    } finally {
      setSending(false);
    }
  };

  const regenerateLatest = async () => {
    if (!activeConversation?._id || sending || regenerating) return;
    setRegenerating(true);
    setError('');
    setLastFailedAction(null);
    try {
      await apiClient.post(`/intelligence/assistant/conversations/${activeConversation._id}/regenerate`, {});
      await openConversation(activeConversation._id);
      await refreshConversationList();
      toast.success('Response regenerated');
    } catch (err) {
      const msg = err.message || 'Unable to regenerate AI response';
      setError(msg);
      setLastFailedAction(() => () => regenerateLatest());
      toast.error(msg);
    } finally {
      setRegenerating(false);
    }
  };

  const handleRenameSubmit = async (convId) => {
    const nextTitle = renameDraft.trim();
    if (!nextTitle) return;
    try {
      const res = await apiClient.patch(`/intelligence/assistant/conversations/${convId}`, { title: nextTitle });
      const updated = res?.data?.conversation;
      setConversations((prev) => prev.map((c) => (c._id === convId ? { ...c, title: updated?.title || nextTitle } : c)));
      if (activeConversation?._id === convId) {
        setActiveConversation((prev) => (prev ? { ...prev, title: updated?.title || nextTitle } : prev));
      }
      setRenamingId(null);
      setRenameDraft('');
      toast.success('Conversation renamed');
    } catch (err) {
      toast.error(err.message || 'Unable to rename conversation');
    }
  };

  const handleDeleteConversation = async (convId) => {
    try {
      await apiClient.delete(`/intelligence/assistant/conversations/${convId}`);
      setConversations((prev) => prev.filter((c) => c._id !== convId));
      if (activeConversation?._id === convId) {
        setActiveConversation(null);
      }
      toast.success('Conversation deleted');
    } catch (err) {
      toast.error(err.message || 'Unable to delete conversation');
    }
  };

  const handleCopyMessage = async (text, index) => {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(String(text || ''));
      }
      setCopiedIndex(index);
      toast.success('Response copied to clipboard');
      setTimeout(() => setCopiedIndex((cur) => (cur === index ? null : cur)), 2000);
    } catch {
      toast.error('Clipboard copy unavailable in this browser');
    }
  };

  const currentScopeOptions = useMemo(() => {
    const list = scopeEntities[scopeType] || [];
    return list.map((item) => ({
      id: item._id,
      label:
        item.orderNumber ||
        item.shipmentNumber ||
        item.quotationNumber ||
        item.documentTitle ||
        item.originalFileName ||
        item.productName ||
        item.validationNumber ||
        item._id.slice(-8),
    }));
  }, [scopeEntities, scopeType]);

  const messages = useMemo(() => activeConversation?.messages || [], [activeConversation?.messages]);
  const lastAssistantIndex = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      if (messages[i]?.role === 'assistant') return i;
    }
    return -1;
  }, [messages]);

  return (
    <AppShell
      title="AI Export Copilot"
      subtitle="Grounded trade assistance powered by OpenAI Responses API and your authorized company records"
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-surface-border bg-white p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setWorkspaceTab('chat')}
              className={`rounded-md px-3 py-1.5 font-semibold transition-colors ${
                workspaceTab === 'chat' ? 'bg-[#082B4C] text-white' : 'text-ink-secondary hover:text-[#082B4C]'
              }`}
            >
              AI Export Chat
            </button>
            <button
              type="button"
              onClick={() => setWorkspaceTab('analyzer')}
              className={`rounded-md px-3 py-1.5 font-semibold transition-colors ${
                workspaceTab === 'analyzer' ? 'bg-[#082B4C] text-white' : 'text-ink-secondary hover:text-[#082B4C]'
              }`}
            >
              Document Analyzer
            </button>
          </div>
          {workspaceTab === 'chat' && activeConversation && (
            <button
              type="button"
              onClick={clearConversationView}
              className="inline-flex items-center gap-1.5 rounded-lg border border-surface-border bg-white px-3 py-2 text-xs font-semibold text-[#082B4C] hover:bg-surface-canvas"
            >
              <Eraser className="h-3.5 w-3.5" />
              Clear Conversation
            </button>
          )}
          {workspaceTab === 'chat' && (
            <button
              type="button"
              onClick={clearConversationView}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#08B6A5] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#078F85]"
            >
              <MessageSquarePlus className="h-4 w-4" />
              New Conversation
            </button>
          )}
        </div>
      }
    >
      {workspaceTab === 'analyzer' ? (
        !activeCompanyId ? (
          <div className="rounded-2xl border border-[#8CE2D6] bg-white p-6 shadow-card">
            <h2 className="text-base font-bold text-[#082B4C]">Set Up Your Company Workspace First</h2>
            <p className="mt-1.5 max-w-xl text-sm text-ink-secondary">
              Create or select a company workspace before analyzing uploaded export documents.
            </p>
          </div>
        ) : (
          <DocumentAnalyzerSection />
        )
      ) : (
      <>
      <ErrorAlert
        message={error}
        onRetry={lastFailedAction || loadWorkspace}
      />

      {!activeCompanyId ? (
        <div className="rounded-2xl border border-[#8CE2D6] bg-white p-6 shadow-card">
          <h2 className="text-base font-bold text-[#082B4C]">Set Up Your Company Workspace First</h2>
          <p className="mt-1.5 max-w-xl text-sm text-ink-secondary">
            ExportMate AI Copilot scopes every response to a verified company workspace. Create or select a company to unlock AI-assisted trade guidance.
          </p>
          <div className="mt-4 flex flex-wrap gap-2.5">
            <Link
              href="/company"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#08B6A5] px-4 py-2 text-xs font-semibold text-white hover:bg-[#078F85]"
            >
              Create Company Workspace
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-1.5 rounded-lg border border-surface-border bg-surface-canvas px-4 py-2 text-xs font-semibold text-[#082B4C] hover:bg-white"
            >
              Back to Dashboard
            </Link>
          </div>
        </div>
      ) : !can(PERMISSIONS.INTELLIGENCE_ASSISTANT_USE) ? (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-900">
          Your role does not include `INTELLIGENCE_ASSISTANT_USE`. Ask a Company Admin to enable AI Export Copilot access.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left: Persistent Conversation History */}
          <aside className="flex flex-col rounded-2xl border border-surface-border bg-white p-4 shadow-card lg:col-span-4 lg:h-[calc(100vh-12.5rem)] lg:min-h-[560px] xl:col-span-3">
            <div className="mb-3 flex items-center justify-between border-b border-surface-border pb-2.5">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#082B4C]">
                <History className="h-3.5 w-3.5 text-[#08B6A5]" />
                Conversations
              </span>
              <span className="text-[11px] text-ink-secondary">{conversations.length}</span>
            </div>

            {loadingList ? (
              <div className="space-y-2 py-2" aria-label="Loading conversations">
                {[1, 2, 3, 4].map((row) => (
                  <div key={row} className="h-14 animate-pulse rounded-xl bg-surface-canvas" />
                ))}
              </div>
            ) : conversations.length === 0 ? (
              <div className="rounded-xl border border-dashed border-surface-border bg-surface-canvas p-4 text-center text-xs text-ink-secondary">
                No conversations yet. Choose a suggested question or ask about export trade and your company operations.
              </div>
            ) : (
              <div className="flex-1 space-y-1.5 overflow-y-auto pr-1 max-h-[260px] lg:max-h-none">
                {conversations.map((conv) => {
                  const selected = activeConversation?._id === conv._id;
                  const isRenaming = renamingId === conv._id;

                  return (
                    <div
                      key={conv._id}
                      className={`group rounded-xl border p-2.5 text-xs transition-colors ${
                        selected
                          ? 'border-[#08B6A5] bg-[#DDF7F2]/50 text-[#082B4C]'
                          : 'border-surface-border bg-surface-canvas/50 text-ink-primary hover:border-[#08B6A5]/60 hover:bg-white'
                      }`}
                    >
                      {isRenaming ? (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            handleRenameSubmit(conv._id);
                          }}
                          className="flex items-center gap-1"
                        >
                          <input
                            type="text"
                            aria-label="Rename conversation title"
                            value={renameDraft}
                            onChange={(e) => setRenameDraft(e.target.value)}
                            className="min-w-0 flex-1 rounded border border-surface-border bg-white px-2 py-1 text-xs"
                          />
                          <button
                            type="submit"
                            aria-label="Save conversation name"
                            className="rounded p-1 text-[#078F85] hover:bg-white"
                          >
                            <Check className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            aria-label="Cancel rename"
                            onClick={() => setRenamingId(null)}
                            className="rounded p-1 text-ink-secondary hover:bg-white"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </form>
                      ) : (
                        <div className="flex items-start justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => openConversation(conv._id)}
                            className="min-w-0 flex-1 text-left"
                          >
                            <p className="truncate font-semibold">{conv.title || 'Export Consultation'}</p>
                            <p className="mt-0.5 text-[11px] text-ink-secondary">
                              {formatDate(conv.lastMessageAt || conv.createdAt, true)}
                            </p>
                          </button>
                          <div className="flex shrink-0 items-center gap-0.5 opacity-80 group-hover:opacity-100">
                            <button
                              type="button"
                              aria-label={`Rename ${conv.title || 'conversation'}`}
                              onClick={() => {
                                setRenamingId(conv._id);
                                setRenameDraft(conv.title || '');
                              }}
                              className="rounded p-1 text-ink-secondary hover:bg-white hover:text-[#082B4C]"
                            >
                              <Pencil className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              aria-label={`Delete ${conv.title || 'conversation'}`}
                              onClick={() => handleDeleteConversation(conv._id)}
                              className="rounded p-1 text-ink-secondary hover:bg-white hover:text-red-600"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </aside>

          {/* Right: Chat Canvas */}
          <div className="flex min-h-[540px] flex-col overflow-hidden rounded-2xl border border-surface-border bg-white shadow-card lg:col-span-8 lg:h-[calc(100vh-12.5rem)] lg:min-h-[560px] xl:col-span-9">
            {/* Context Scope Header */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-surface-border bg-[#F5F8FA] px-5 py-3">
              <div className="flex items-center gap-2 text-xs">
                <Bot className="h-4 w-4 text-[#08B6A5]" />
                <span className="font-semibold text-[#082B4C]">
                  {activeCompany?.companyName || 'Active Company'} Copilot
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Context entity type"
                  value={scopeType}
                  onChange={(e) => {
                    setScopeType(e.target.value);
                    setScopeId('');
                  }}
                  className="rounded-lg border border-surface-border bg-white px-2.5 py-1.5 text-xs text-ink-primary"
                >
                  {CONTEXT_TYPES.map((ct) => (
                    <option key={ct.value || 'all'} value={ct.value}>
                      {ct.label}
                    </option>
                  ))}
                </select>

                {scopeType && (
                  <select
                    aria-label="Target entity record"
                    value={scopeId}
                    onChange={(e) => setScopeId(e.target.value)}
                    className="max-w-[210px] rounded-lg border border-surface-border bg-white px-2.5 py-1.5 text-xs text-ink-primary"
                  >
                    <option value="">Select {scopeType.toLowerCase()}...</option>
                    {currentScopeOptions.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </div>

            {/* Governance Boundary Strip */}
            <div className="flex items-center gap-2 border-b border-surface-border bg-[#DDF7F2]/30 px-5 py-2 text-[11px] text-[#082B4C]">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#08B6A5]" />
              <span>
                Strictly scoped to your company records. Distinguishes verified records, official sources, and general trade guidance — never alters approvals automatically.
              </span>
            </div>

            {/* Messages Thread */}
            <div ref={messagesContainerRef} className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-5">
              {messages.length === 0 ? (
                <div className="mx-auto max-w-2xl space-y-6 py-6 text-center">
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#082B4C] text-[#5CE8D5] shadow-sm">
                    <Sparkles className="h-6 w-6" />
                  </div>
                  <div className="space-y-1.5">
                    <h2 className="text-lg font-bold text-[#082B4C]">
                      Ask ExportMate AI About Trade or Your Operations
                    </h2>
                    <p className="text-xs leading-relaxed text-ink-secondary">
                      Ask general international trade questions (Incoterms, export docs, customs, IEC, payments) or query your active orders, shipments, documents, and validation checks.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 gap-2 text-left sm:grid-cols-2">
                    {SUGGESTED_QUESTIONS.map((sq) => (
                      <button
                        key={sq}
                        type="button"
                        disabled={sending || regenerating}
                        onClick={() => sendQuestion(sq)}
                        className="flex items-center justify-between gap-2 rounded-xl border border-surface-border bg-surface-canvas px-3.5 py-2.5 text-xs font-medium text-ink-primary transition-all hover:border-[#08B6A5] hover:bg-[#DDF7F2]/35"
                      >
                        <span>{sq}</span>
                        <ArrowRight className="h-3.5 w-3.5 shrink-0 text-[#08B6A5]" />
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                messages.map((msg, index) => {
                  const isUser = msg.role === 'user';
                  const breakdown = msg.structuredBreakdown || {};
                  const missingList = msg.missingDataWarnings || breakdown.missingOrUnavailable || [];
                  const verifiedFacts = breakdown.verifiedFacts || [];
                  const estimates = breakdown.estimatedCalculations || [];
                  const actions = breakdown.recommendedActions || [];
                  const followUps = msg.suggestedQuestions || [];
                  const providerName = msg.provider || msg.aiProviderUsed || '';
                  const isOpenAi = providerName === 'openai';
                  const isLatestAssistant = !isUser && index === lastAssistantIndex;

                  return (
                    <div
                      key={msg._id || index}
                      className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}
                    >
                      <div
                        className={`max-w-[92%] rounded-2xl px-4 py-3 text-xs sm:max-w-[84%] ${
                          isUser
                            ? 'bg-[#082B4C] text-white'
                            : 'border border-surface-border bg-surface-canvas text-ink-primary'
                        }`}
                      >
                        {!isUser && (
                          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 font-bold text-[#082B4C]">
                              <Bot className="h-3.5 w-3.5 text-[#08B6A5]" />
                              ExportMate Copilot
                            </span>
                            <div className="flex flex-wrap items-center gap-1.5">
                              {providerName && (
                                <span className="inline-flex items-center gap-1.5 rounded-full border border-surface-border bg-white px-2 py-0.5 text-[10px] font-semibold text-ink-secondary">
                                  <span>
                                    {isOpenAi
                                      ? `OpenAI LLM${msg.model ? ` (${msg.model})` : ''}`
                                      : `Grounded Synthesis (${providerName})`}
                                  </span>
                                  {msg.usageMetrics?.totalTokens > 0 && (
                                    <span className="border-l border-surface-border pl-1.5 text-[#078F85]">
                                      {msg.usageMetrics.totalTokens} tokens
                                    </span>
                                  )}
                                </span>
                              )}

                              <button
                                type="button"
                                aria-label="Copy response"
                                onClick={() => handleCopyMessage(msg.content, index)}
                                className="inline-flex items-center gap-1 rounded-full border border-surface-border bg-white px-2 py-0.5 text-[10px] font-medium text-[#082B4C] hover:border-[#08B6A5]"
                              >
                                {copiedIndex === index ? (
                                  <>
                                    <Check className="h-3 w-3 text-[#078F85]" />
                                    Copied
                                  </>
                                ) : (
                                  <>
                                    <Copy className="h-3 w-3" />
                                    Copy
                                  </>
                                )}
                              </button>

                              {isLatestAssistant && (
                                <button
                                  type="button"
                                  aria-label="Regenerate response"
                                  disabled={sending || regenerating}
                                  onClick={regenerateLatest}
                                  className="inline-flex items-center gap-1 rounded-full border border-surface-border bg-white px-2 py-0.5 text-[10px] font-medium text-[#082B4C] hover:border-[#08B6A5] disabled:opacity-50"
                                >
                                  <RotateCcw className={`h-3 w-3 ${regenerating ? 'animate-spin' : ''}`} />
                                  Regenerate
                                </button>
                              )}
                            </div>
                          </div>
                        )}

                        {!isUser && providerName && !isOpenAi && (
                          <div className="mb-2.5 flex items-start gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1.5 text-[11px] text-sky-900">
                            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-600" />
                            <span>
                              {providerName === 'UNAVAILABLE' || providerName === 'AI_SERVICE_UNAVAILABLE'
                                ? 'Python AI microservice was unreachable; showing verified database fallback summary.'
                                : providerName === 'grounded_context_synthesis_fallback'
                                  ? `OpenAI request encountered an issue (${msg.fallbackReason || 'fallback'}); safely fell back to verified database-grounded synthesis.`
                                  : 'OpenAI API key is not configured or disabled; showing real database-grounded synthesis from your authorized records.'}
                            </span>
                          </div>
                        )}

                        {isUser ? (
                          <p className="whitespace-pre-wrap leading-relaxed">{msg.content}</p>
                        ) : (
                          <FormattedAiContent content={msg.content} />
                        )}

                        {!isUser && msg.generalExplanation && (
                          <div className="mt-3 rounded-xl border border-surface-border bg-white p-2.5 text-[11px]">
                            <p className="mb-1 flex items-center gap-1 font-semibold text-[#082B4C]">
                              <BookOpen className="h-3.5 w-3.5 text-[#08B6A5]" />
                              General Export Explanation
                            </p>
                            <p className="text-ink-secondary leading-relaxed">{msg.generalExplanation}</p>
                          </div>
                        )}

                        {!isUser && verifiedFacts.length > 0 && (
                          <div className="mt-3 rounded-xl border border-[#8CE2D6]/70 bg-white p-2.5 text-[11px]">
                            <p className="mb-1 flex items-center gap-1 font-semibold text-[#082B4C]">
                              <ShieldCheck className="h-3.5 w-3.5 text-[#078F85]" />
                              Verified Company Records ({verifiedFacts.length})
                            </p>
                            <ul className="space-y-0.5 text-ink-secondary">
                              {verifiedFacts.slice(0, 4).map((vf, vi) => (
                                <li key={vi}>
                                  <strong className="text-[#082B4C]">{vf.sourceLabel}:</strong> {vf.summary}
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}

                        {!isUser && estimates.length > 0 && (
                          <div className="mt-3 rounded-xl border border-surface-border bg-white p-2.5 text-[11px]">
                            <p className="font-semibold text-[#082B4C]">Deterministic Cost Estimates</p>
                            {estimates.map((est, ei) => (
                              <p key={ei} className="mt-0.5 text-ink-secondary">
                                <strong>{est.estimateNumber}:</strong> {est.summary}
                              </p>
                            ))}
                          </div>
                        )}

                        {!isUser && missingList.length > 0 && (
                          <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50/75 p-2.5 text-[11px] text-amber-900">
                            <p className="mb-1 flex items-center gap-1 font-semibold">
                              <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
                              Missing or Requires Verification
                            </p>
                            <ul className="list-disc space-y-0.5 pl-4">
                              {missingList.slice(0, 5).map((m, mi) => (
                                <li key={mi}>{m}</li>
                              ))}
                            </ul>
                          </div>
                        )}

                        {!isUser && Array.isArray(msg.citations) && msg.citations.length > 0 && (
                          <div className="mt-3 flex flex-wrap gap-1.5">
                            {msg.citations.slice(0, 6).map((c, ci) => (
                              <span
                                key={ci}
                                className="inline-flex items-center gap-1 rounded-full border border-surface-border bg-white px-2.5 py-0.5 text-[10px] font-medium text-[#082B4C]"
                              >
                                <FileCheck2 className="h-3 w-3 text-[#08B6A5]" />
                                {c.label || c.kind}
                              </span>
                            ))}
                          </div>
                        )}

                        {!isUser && isLatestAssistant && followUps.length > 0 && (
                          <div className="mt-3 border-t border-surface-border pt-2.5">
                            <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wide text-ink-secondary">
                              Suggested Follow-Ups
                            </p>
                            <div className="flex flex-wrap gap-1.5">
                              {followUps.map((fq) => (
                                <button
                                  key={fq}
                                  type="button"
                                  disabled={sending || regenerating}
                                  onClick={() => sendQuestion(fq)}
                                  className="rounded-full border border-[#08B6A5]/45 bg-white px-2.5 py-1 text-[11px] font-medium text-[#078F85] hover:bg-[#DDF7F2]/50"
                                >
                                  {fq}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}

                        {!isUser && actions.length > 0 && (
                          <div className="mt-3 flex flex-wrap gap-2 border-t border-surface-border pt-2.5">
                            {actions.map((act) => (
                              <Link
                                key={act.href}
                                href={act.href}
                                className="inline-flex items-center gap-1 rounded-lg bg-[#082B4C] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#102B50]"
                              >
                                {act.label}
                                <ArrowRight className="h-3 w-3 text-[#5CE8D5]" />
                              </Link>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })
              )}

              {(sending || regenerating) && (
                <div className="flex justify-start" aria-label="AI Assistant typing indicator">
                  <div className="inline-flex items-center gap-2 rounded-2xl border border-surface-border bg-surface-canvas px-4 py-2.5 text-xs text-[#082B4C]">
                    <Bot className="h-3.5 w-3.5 text-[#08B6A5]" />
                    <span className="font-medium">
                      {regenerating ? 'Regenerating response...' : 'ExportMate Copilot is thinking...'}
                    </span>
                    <span className="flex gap-1">
                      <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#08B6A5]" />
                      <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#08B6A5] [animation-delay:150ms]" />
                      <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#08B6A5] [animation-delay:300ms]" />
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* Quick Prompt Strip + Input Composer */}
            <div className="border-t border-surface-border bg-white p-4">
              {messages.length > 0 && (
                <div className="mb-2.5 flex gap-1.5 overflow-x-auto pb-1">
                  {SUGGESTED_QUESTIONS.slice(0, 4).map((sq) => (
                    <button
                      key={sq}
                      type="button"
                      disabled={sending || regenerating}
                      onClick={() => sendQuestion(sq)}
                      className="shrink-0 rounded-full border border-surface-border bg-surface-canvas px-2.5 py-1 text-[11px] font-medium text-ink-primary hover:border-[#08B6A5] hover:bg-[#DDF7F2]/35"
                    >
                      {sq}
                    </button>
                  ))}
                </div>
              )}

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  sendQuestion();
                }}
                className="flex gap-2"
              >
                <input
                  type="text"
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  placeholder="Ask ExportMate Copilot about export procedures, Incoterms, shipments, documents, HS codes, or compliance..."
                  className="min-w-0 flex-1 rounded-xl border border-surface-border bg-surface-canvas px-3.5 py-2.5 text-sm text-ink-primary placeholder:text-ink-secondary focus:bg-white"
                />
                {lastFailedAction && (
                  <button
                    type="button"
                    disabled={sending || regenerating}
                    onClick={() => lastFailedAction()}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#08B6A5] bg-white px-3.5 py-2.5 text-xs font-semibold text-[#078F85] hover:bg-[#DDF7F2]/40"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Retry
                  </button>
                )}
                <button
                  type="submit"
                  disabled={sending || regenerating || question.trim().length < 2}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#08B6A5] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#078F85] disabled:opacity-60"
                >
                  {sending ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Thinking...
                    </>
                  ) : (
                    <>
                      <Send className="h-4 w-4" />
                      Send
                    </>
                  )}
                </button>
              </form>
            </div>
          </div>
        </div>
      )}
      </>
      )}
    </AppShell>
  );
}

export default function AiAssistantPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-surface-canvas" />}>
      <AiAssistantWorkspace />
    </Suspense>
  );
}
