'use client';

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  ArrowRight,
  Bot,
  Check,
  Copy,
  Eraser,
  History,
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
import { AiResponseRenderer } from '@/components/ai/AiResponseRenderer';
import { DocumentAnalyzerSection } from '@/components/ai/DocumentAnalyzerSection';
import { AppShell } from '@/components/layout/AppShell';
import { ConfirmDialog } from '@/components/ui/Modal';
import { ErrorAlert } from '@/components/ui/States';
import { PERMISSIONS } from '@/constants/permissions';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { handleTabListKeyDown, useQueryTab } from '@/hooks/useQueryTab';
import { apiClient } from '@/lib/apiClient';
import { formatDate } from '@/lib/format';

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

function AiAssistantWorkspace() {
  const searchParams = useSearchParams();
  const toast = useToast();
  const { activeCompanyId, activeCompany, can } = useAuth();
  const canRef = useRef(can);
  canRef.current = can;

  const [workspaceTab, setWorkspaceTab] = useQueryTab(['chat', 'analyzer'], 'chat');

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
  const [renameError, setRenameError] = useState('');
  const [renamingSubmitting, setRenamingSubmitting] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deletingConversation, setDeletingConversation] = useState(false);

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
      const hasPerm = canRef.current;
      const settled = await Promise.allSettled([
        hasPerm(PERMISSIONS.INTELLIGENCE_ASSISTANT_USE)
          ? apiClient.get('/intelligence/assistant/conversations', { params: { limit: 25 } })
          : Promise.resolve(null),
        hasPerm(PERMISSIONS.ORDERS_READ)
          ? apiClient.get('/orders', { params: { limit: 25 } })
          : Promise.resolve(null),
        hasPerm(PERMISSIONS.SHIPMENTS_READ)
          ? apiClient.get('/shipments', { params: { limit: 25 } })
          : Promise.resolve(null),
        hasPerm(PERMISSIONS.QUOTATIONS_READ)
          ? apiClient.get('/quotations', { params: { limit: 25 } })
          : Promise.resolve(null),
        hasPerm(PERMISSIONS.DOCUMENTS_VIEW)
          ? apiClient.get('/documents', { params: { limit: 25 } })
          : Promise.resolve(null),
        hasPerm(PERMISSIONS.PRODUCTS_READ)
          ? apiClient.get('/products', { params: { limit: 25 } })
          : Promise.resolve(null),
        hasPerm(PERMISSIONS.VALIDATIONS_VIEW)
          ? apiClient.get('/validations/runs', { params: { limit: 20 } })
          : Promise.resolve(null),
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
  }, [activeCompanyId]);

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
    if (renamingSubmitting) return;
    const nextTitle = renameDraft.trim();
    if (!nextTitle) {
      setRenameError('Conversation title cannot be empty.');
      return;
    }
    if (nextTitle.length > 160) {
      setRenameError('Conversation title cannot exceed 160 characters.');
      return;
    }
    setRenameError('');
    setRenamingSubmitting(true);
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
      setRenameError(err.message || 'Unable to rename conversation');
      toast.error(err.message || 'Unable to rename conversation');
    } finally {
      setRenamingSubmitting(false);
    }
  };

  const confirmDeleteConversation = async () => {
    if (deletingConversation || !deleteTarget) return;
    const targetId = deleteTarget._id;
    setDeletingConversation(true);
    try {
      await apiClient.delete(`/intelligence/assistant/conversations/${targetId}`);
      setConversations((prev) => prev.filter((c) => c._id !== targetId));
      if (activeConversation?._id === targetId) {
        setActiveConversation(null);
      }
      setDeleteTarget(null);
      toast.success('Conversation deleted');
      try {
        const res = await apiClient.get('/intelligence/assistant/conversations', { params: { limit: 25 } });
        const refreshed = res?.data?.conversations || res?.data?.items;
        if (Array.isArray(refreshed)) {
          setConversations(refreshed);
        }
      } catch {
        // Keep optimistic removal if background refresh fails
      }
    } catch (err) {
      toast.error(err.message || 'Unable to delete conversation');
    } finally {
      setDeletingConversation(false);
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
          <div
            role="tablist"
            aria-label="AI workspace mode"
            className="inline-flex rounded-lg border border-surface-border bg-white p-0.5 text-xs"
          >
            <button
              id="ai-ws-tab-chat"
              type="button"
              role="tab"
              aria-selected={workspaceTab === 'chat'}
              aria-controls="ai-ws-tabpanel-chat"
              tabIndex={workspaceTab === 'chat' ? 0 : -1}
              onClick={() => setWorkspaceTab('chat')}
              onKeyDown={(e) => handleTabListKeyDown(e, ['chat', 'analyzer'], workspaceTab, setWorkspaceTab, 'ai-ws-tab')}
              className={`rounded-md px-3 py-1.5 font-semibold transition-colors ${
                workspaceTab === 'chat' ? 'bg-[#082B4C] text-white' : 'text-ink-secondary hover:text-[#082B4C]'
              }`}
            >
              AI Export Chat
            </button>
            <button
              id="ai-ws-tab-analyzer"
              type="button"
              role="tab"
              aria-selected={workspaceTab === 'analyzer'}
              aria-controls="ai-ws-tabpanel-analyzer"
              tabIndex={workspaceTab === 'analyzer' ? 0 : -1}
              onClick={() => setWorkspaceTab('analyzer')}
              onKeyDown={(e) => handleTabListKeyDown(e, ['chat', 'analyzer'], workspaceTab, setWorkspaceTab, 'ai-ws-tab')}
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
                          noValidate
                          onSubmit={(e) => {
                            e.preventDefault();
                            handleRenameSubmit(conv._id);
                          }}
                          className="space-y-1"
                        >
                          <div className="flex items-center gap-1">
                            <input
                              type="text"
                              aria-label="Rename conversation title"
                              maxLength={160}
                              disabled={renamingSubmitting}
                              value={renameDraft}
                              onChange={(e) => {
                                setRenameDraft(e.target.value);
                                if (renameError) setRenameError('');
                              }}
                              className="min-w-0 flex-1 rounded border border-surface-border bg-white px-2 py-1 text-xs disabled:opacity-60"
                            />
                            <button
                              type="submit"
                              aria-label="Save conversation name"
                              disabled={renamingSubmitting}
                              className="rounded p-1 text-[#078F85] hover:bg-white disabled:opacity-50"
                            >
                              <Check className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              aria-label="Cancel rename"
                              disabled={renamingSubmitting}
                              onClick={() => {
                                setRenamingId(null);
                                setRenameError('');
                              }}
                              className="rounded p-1 text-ink-secondary hover:bg-white disabled:opacity-50"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                          {renameError && (
                            <p role="alert" className="text-[11px] font-medium text-rose-600">
                              {renameError}
                            </p>
                          )}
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
                                setRenameError('');
                              }}
                              className="rounded p-1 text-ink-secondary hover:bg-white hover:text-[#082B4C]"
                            >
                              <Pencil className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              aria-label={`Delete ${conv.title || 'conversation'}`}
                              disabled={deletingConversation}
                              onClick={() => setDeleteTarget(conv)}
                              className="rounded p-1 text-ink-secondary hover:bg-white hover:text-red-600 disabled:opacity-50"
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
          <div className="flex min-h-[420px] min-w-0 flex-col overflow-hidden rounded-2xl border border-surface-border bg-white shadow-card lg:col-span-8 lg:h-[calc(100vh-12.5rem)] lg:min-h-[560px] xl:col-span-9">
            {/* Context Scope Header */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-surface-border bg-[#F5F8FA] px-3.5 py-3 sm:px-5">
              <div className="flex items-center gap-2 text-xs">
                <Bot className="h-4 w-4 shrink-0 text-[#08B6A5]" />
                <span className="font-semibold text-[#082B4C]">
                  {activeCompany?.companyName || 'Active Company'} Copilot
                </span>
              </div>

              <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
                <select
                  aria-label="Context entity type"
                  value={scopeType}
                  onChange={(e) => {
                    setScopeType(e.target.value);
                    setScopeId('');
                  }}
                  className="w-full rounded-lg border border-surface-border bg-white px-2.5 py-1.5 text-xs text-ink-primary sm:w-auto"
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
                    className="w-full rounded-lg border border-surface-border bg-white px-2.5 py-1.5 text-xs text-ink-primary sm:max-w-[210px]"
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
            <div className="flex items-center gap-2 border-b border-surface-border bg-[#DDF7F2]/30 px-3.5 py-2 text-[11px] text-[#082B4C] sm:px-5">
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
                  const followUps = msg.suggestedQuestions || [];
                  const isLatestAssistant = !isUser && index === lastAssistantIndex;

                  return (
                    <div
                      key={msg._id || index}
                      className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}
                    >
                      <div
                        className={`min-w-0 max-w-[92%] overflow-x-auto break-words rounded-2xl px-4 py-3 text-xs sm:max-w-[84%] ${
                          isUser
                            ? 'bg-[#082B4C] text-white'
                            : 'border border-surface-border bg-surface-canvas text-ink-primary'
                        }`}
                      >
                        {isUser ? (
                          <p className="whitespace-pre-wrap leading-relaxed">{msg.content}</p>
                        ) : (
                          <AiResponseRenderer
                            response={msg}
                            title="ExportMate Copilot"
                            compact
                            headerActions={
                              <>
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
                              </>
                            }
                          >
                            {isLatestAssistant && followUps.length > 0 && (
                              <div className="border-t border-surface-border pt-2.5">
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
                          </AiResponseRenderer>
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
            <div className="border-t border-surface-border bg-white p-3 sm:p-4">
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
                  aria-label="Ask ExportMate Copilot"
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
                  className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-[#08B6A5] px-3.5 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#078F85] disabled:opacity-60 sm:px-5"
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
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => {
          if (!deletingConversation) setDeleteTarget(null);
        }}
        onConfirm={confirmDeleteConversation}
        title="Delete AI Conversation"
        description={`Delete "${deleteTarget?.title || 'Export Consultation'}"? This permanently deletes the conversation and all of its AI chat history.`}
        confirmLabel="Delete Conversation"
        danger
        loading={deletingConversation}
      />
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
