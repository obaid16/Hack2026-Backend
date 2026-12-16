'use client';

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  AlertTriangle,
  ArrowRight,
  Bot,
  FileCheck2,
  History,
  Info,
  Loader2,
  MessageSquarePlus,
  Send,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { ErrorAlert } from '@/components/ui/States';
import { PERMISSIONS } from '@/constants/permissions';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { apiClient } from '@/lib/apiClient';
import { formatDate } from '@/lib/format';

const SUGGESTED_QUESTIONS = [
  'Explain my pending export tasks.',
  'Help me create a quotation.',
  'Explain this export document.',
  'Find discrepancies in my documents.',
  'How do I calculate export costs?',
  'Help me understand an HS code.',
  'Summarize my active shipments.',
  'Explain destination compliance requirements.',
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

function AiAssistantWorkspace() {
  const searchParams = useSearchParams();
  const toast = useToast();
  const { activeCompanyId, activeCompany, can } = useAuth();

  const [conversations, setConversations] = useState([]);
  const [activeConversation, setActiveConversation] = useState(null);
  const [loadingList, setLoadingList] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [question, setQuestion] = useState(searchParams.get('q') || '');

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
  }, [activeConversation?.messages?.length]);

  const openConversation = async (convId) => {
    try {
      const res = await apiClient.get(`/intelligence/assistant/conversations/${convId}`);
      const conv = res?.data?.conversation || null;
      setActiveConversation(conv);
      if (conv?.contextScope?.entityType) {
        setScopeType(conv.contextScope.entityType);
        setScopeId(conv.contextScope.entityId || '');
      }
    } catch (err) {
      toast.error(err.message || 'Unable to load conversation thread');
    }
  };

  const startNewConversation = () => {
    setActiveConversation(null);
    setError('');
  };

  const sendQuestion = async (promptOverride) => {
    const q = (promptOverride ?? question).trim();
    if (q.length < 2) return;
    setSending(true);
    setError('');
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
      const listRes = await apiClient.get('/intelligence/assistant/conversations', { params: { limit: 25 } });
      setConversations(listRes?.data?.conversations || listRes?.data?.items || []);
    } catch (err) {
      setError(err.message || 'AI assistant request failed');
      toast.error(err.message || 'AI assistant request failed');
    } finally {
      setSending(false);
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

  const messages = activeConversation?.messages || [];

  return (
    <AppShell
      title="AI Export Copilot"
      subtitle="Grounded trade assistance scoped strictly to your authorized company records"
      actions={
        <button
          type="button"
          onClick={startNewConversation}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#08B6A5] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#078F85]"
        >
          <MessageSquarePlus className="h-4 w-4" />
          New Conversation
        </button>
      }
    >
      <ErrorAlert message={error} onRetry={loadWorkspace} />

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
              <p className="py-8 text-center text-xs text-ink-secondary">Loading history...</p>
            ) : conversations.length === 0 ? (
              <div className="rounded-xl border border-dashed border-surface-border bg-surface-canvas p-4 text-center text-xs text-ink-secondary">
                No conversations yet. Choose a suggested question or ask about your company operations.
              </div>
            ) : (
              <div className="flex-1 space-y-1.5 overflow-y-auto pr-1 max-h-[260px] lg:max-h-none">
                {conversations.map((conv) => {
                  const selected = activeConversation?._id === conv._id;
                  return (
                    <button
                      key={conv._id}
                      type="button"
                      onClick={() => openConversation(conv._id)}
                      className={`w-full rounded-xl border px-3 py-2.5 text-left text-xs transition-colors ${
                        selected
                          ? 'border-[#08B6A5] bg-[#DDF7F2]/50 text-[#082B4C]'
                          : 'border-surface-border bg-surface-canvas/50 text-ink-primary hover:border-[#08B6A5]/60 hover:bg-white'
                      }`}
                    >
                      <p className="truncate font-semibold">{conv.title || 'Export Consultation'}</p>
                      <p className="mt-0.5 text-[11px] text-ink-secondary">
                        {formatDate(conv.lastMessageAt || conv.createdAt, true)}
                      </p>
                    </button>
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
                Strictly scoped to verified company records. Never alters approvals automatically or invents tariffs/compliance rulings.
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
                      Ask ExportMate AI About Your Operations
                    </h2>
                    <p className="text-xs leading-relaxed text-ink-secondary">
                      Query active shipments, open validation discrepancies, draft quotations, document extractions, export costing, or destination requirements.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 gap-2 text-left sm:grid-cols-2">
                    {SUGGESTED_QUESTIONS.map((sq) => (
                      <button
                        key={sq}
                        type="button"
                        disabled={sending}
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
                  const missingList = breakdown.missingOrUnavailable || [];
                  const estimates = breakdown.estimatedCalculations || [];
                  const actions = breakdown.recommendedActions || [];

                  return (
                    <div
                      key={index}
                      className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}
                    >
                      <div
                        className={`max-w-[90%] rounded-2xl px-4 py-3 text-xs sm:max-w-[82%] ${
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
                            {msg.aiProviderUsed && (
                              <span className="inline-flex items-center gap-1.5 rounded-full border border-surface-border bg-white px-2 py-0.5 text-[10px] font-semibold text-ink-secondary">
                                <span>
                                  {msg.aiProviderUsed === 'openai'
                                    ? 'OpenAI LLM'
                                    : `Grounded Synthesis (${msg.aiProviderUsed})`}
                                </span>
                                {msg.usageMetrics?.totalTokens > 0 && (
                                  <span className="border-l border-surface-border pl-1.5 text-[#078F85]">
                                    {msg.usageMetrics.totalTokens} tokens
                                  </span>
                                )}
                              </span>
                            )}
                          </div>
                        )}

                        {!isUser && msg.aiProviderUsed && msg.aiProviderUsed !== 'openai' && (
                          <div className="mb-2.5 flex items-start gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1.5 text-[11px] text-sky-900">
                            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-600" />
                            <span>
                              {msg.aiProviderUsed === 'UNAVAILABLE' || msg.aiProviderUsed === 'AI_SERVICE_UNAVAILABLE'
                                ? 'Python AI microservice was unreachable; showing verified database summary.'
                                : msg.aiProviderUsed === 'grounded_context_synthesis_fallback'
                                  ? 'External OpenAI request failed or timed out; safely fell back to verified database-grounded synthesis.'
                                  : 'External OpenAI key is not configured (`OPENAI_API_KEY` missing); showing real database-grounded synthesis from your authorized records.'}
                            </span>
                          </div>
                        )}

                        <p className="whitespace-pre-wrap leading-relaxed">{msg.content}</p>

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
                              Missing or Unverified Information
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
            </div>

            {/* Quick Prompt Strip + Input Composer */}
            <div className="border-t border-surface-border bg-white p-4">
              {messages.length > 0 && (
                <div className="mb-2.5 flex gap-1.5 overflow-x-auto pb-1">
                  {SUGGESTED_QUESTIONS.slice(0, 4).map((sq) => (
                    <button
                      key={sq}
                      type="button"
                      disabled={sending}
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
                  placeholder="Ask ExportMate Copilot about orders, shipments, documents, HS codes, or compliance..."
                  className="min-w-0 flex-1 rounded-xl border border-surface-border bg-surface-canvas px-3.5 py-2.5 text-sm text-ink-primary placeholder:text-ink-secondary focus:bg-white"
                />
                <button
                  type="submit"
                  disabled={sending || question.trim().length < 2}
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
