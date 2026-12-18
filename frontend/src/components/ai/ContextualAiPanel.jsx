'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Bot,
  Loader2,
  Send,
  Sparkles,
} from 'lucide-react';
import { AiResponseRenderer } from '@/components/ai/AiResponseRenderer';
import { Modal } from '@/components/ui/Modal';
import { PERMISSIONS } from '@/constants/permissions';
import { useAuth } from '@/context/AuthContext';
import { apiClient } from '@/lib/apiClient';

export function ContextualAiButton({
  onClick,
  label = 'Ask AI',
  size = 'sm',
  className = '',
}) {
  const { can } = useAuth();
  if (!can(PERMISSIONS.INTELLIGENCE_ASSISTANT_USE)) return null;

  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 rounded-lg border border-[#08B6A5]/45 bg-[#DDF7F2]/60 font-semibold text-[#078F85] transition-colors hover:bg-[#08B6A5] hover:text-white ${
        size === 'xs' ? 'px-2 py-1 text-[11px]' : 'px-3 py-1.5 text-xs'
      } ${className}`}
    >
      <Sparkles className="h-3.5 w-3.5 shrink-0" />
      <span>{label}</span>
    </button>
  );
}

export function ContextualAiModal({
  open,
  onClose,
  title = 'Contextual AI Assistance',
  contextEntityType = '',
  contextEntityId = '',
  contextLabel = '',
  suggestedQuestions = [],
}) {
  const { can } = useAuth();
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);

  useEffect(() => {
    if (!open) {
      setError('');
      setQuestion('');
    }
  }, [open]);

  const ask = async (prompt) => {
    const q = (prompt ?? question).trim();
    if (q.length < 2) return;
    setLoading(true);
    setError('');
    try {
      const payload = {
        question: q,
        ...(contextEntityType && contextEntityId
          ? { contextScope: { entityType: contextEntityType, entityId: String(contextEntityId) } }
          : {}),
      };
      const res = await apiClient.post('/intelligence/assistant/query', payload);
      setResult(res?.data || null);
      if (!prompt) setQuestion('');
    } catch (err) {
      setError(err.message || 'Unable to reach AI Export Copilot');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={title} size="lg">
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#8CE2D6]/70 bg-[#DDF7F2]/35 px-3.5 py-2.5 text-xs">
          <div className="flex items-center gap-2 text-[#082B4C]">
            <Bot className="h-4 w-4 text-[#08B6A5]" />
            <span>
              Scoped to: <strong>{contextLabel || contextEntityType || 'Active Company Context'}</strong>
            </span>
          </div>
          <Link
            href={
              contextEntityType && contextEntityId
                ? `/ai-assistant?entityType=${encodeURIComponent(contextEntityType)}&entityId=${encodeURIComponent(String(contextEntityId))}`
                : '/ai-assistant'
            }
            className="inline-flex items-center gap-1 font-semibold text-[#078F85] hover:underline"
          >
            Full Copilot
            <ArrowRight className="h-3 w-3" />
          </Link>
        </div>

        {!can(PERMISSIONS.INTELLIGENCE_ASSISTANT_USE) ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
            Your current role does not include AI Assistant access permissions (`INTELLIGENCE_ASSISTANT_USE`).
          </div>
        ) : (
          <>
            {suggestedQuestions.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {suggestedQuestions.map((sq) => (
                  <button
                    key={sq}
                    type="button"
                    disabled={loading}
                    onClick={() => ask(sq)}
                    className="rounded-full border border-surface-border bg-surface-canvas px-3 py-1 text-left text-[11px] font-medium text-ink-primary transition-colors hover:border-[#08B6A5] hover:bg-[#DDF7F2]/40 disabled:opacity-60"
                  >
                    {sq}
                  </button>
                ))}
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                ask();
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="Ask a question about this record..."
                className="flex-1 rounded-lg border border-surface-border px-3 py-2 text-xs text-ink-primary"
              />
              <button
                type="submit"
                disabled={loading || question.trim().length < 2}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#08B6A5] px-4 py-2 text-xs font-semibold text-white hover:bg-[#078F85] disabled:opacity-60"
              >
                {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                Ask
              </button>
            </form>

            {error && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                {error}
              </div>
            )}

            {result && (
              <div className="rounded-xl border border-surface-border bg-surface-canvas p-4">
                <AiResponseRenderer
                  response={result}
                  title="Grounded Copilot Guidance"
                  compact
                  disclaimer="Advisory only. Authorized users must review and confirm before modifying commercial or compliance records."
                />
              </div>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
