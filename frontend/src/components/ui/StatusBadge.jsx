'use client';

const VARIANT_CLASSES = {
  // Positive / Verified / Active (Mint / Teal / Emerald — >=4.5:1 AA contrast)
  ACTIVE: { badge: 'bg-[#DDF7F2] text-[#056962] ring-[#08B6A5]/35', dot: 'bg-[#08B6A5]' },
  APPROVED: { badge: 'bg-[#DDF7F2] text-[#056962] ring-[#08B6A5]/35', dot: 'bg-[#08B6A5]' },
  VERIFIED: { badge: 'bg-[#DDF7F2] text-[#056962] ring-[#08B6A5]/35', dot: 'bg-[#08B6A5]' },
  CONFIRMED: { badge: 'bg-[#DDF7F2] text-[#056962] ring-[#08B6A5]/35', dot: 'bg-[#08B6A5]' },
  AVAILABLE: { badge: 'bg-[#DDF7F2] text-[#056962] ring-[#08B6A5]/35', dot: 'bg-[#08B6A5]' },
  COMPLETED: { badge: 'bg-[#DDF7F2] text-[#056962] ring-[#08B6A5]/35', dot: 'bg-[#08B6A5]' },
  DELIVERED: { badge: 'bg-emerald-50 text-emerald-800 ring-emerald-600/25', dot: 'bg-emerald-600' },
  PASSED: { badge: 'bg-[#DDF7F2] text-[#056962] ring-[#08B6A5]/35', dot: 'bg-[#08B6A5]' },
  MATCH: { badge: 'bg-[#DDF7F2] text-[#056962] ring-[#08B6A5]/35', dot: 'bg-[#08B6A5]' },
  ACCEPTED: { badge: 'bg-[#DDF7F2] text-[#056962] ring-[#08B6A5]/35', dot: 'bg-[#08B6A5]' },
  APPLICABLE: { badge: 'bg-[#DDF7F2] text-[#056962] ring-[#08B6A5]/35', dot: 'bg-[#08B6A5]' },
  CONNECTED: { badge: 'bg-[#DDF7F2] text-[#056962] ring-[#08B6A5]/35', dot: 'bg-[#08B6A5]' },
  CUSTOMS_CLEARED: { badge: 'bg-emerald-50 text-emerald-800 ring-emerald-600/25', dot: 'bg-emerald-600' },

  // Transit / Active Execution (Navy / Sky)
  SENT: { badge: 'bg-[#082B4C]/10 text-[#082B4C] ring-[#082B4C]/20', dot: 'bg-[#082B4C]' },
  IN_TRANSIT: { badge: 'bg-sky-50 text-sky-800 ring-sky-600/25', dot: 'bg-sky-600' },
  DISPATCHED: { badge: 'bg-sky-50 text-sky-800 ring-sky-600/25', dot: 'bg-sky-600' },
  ARRIVED: { badge: 'bg-teal-50 text-teal-800 ring-teal-600/25', dot: 'bg-teal-600' },
  BOOKED: { badge: 'bg-[#082B4C]/10 text-[#082B4C] ring-[#082B4C]/20', dot: 'bg-[#082B4C]' },
  CUSTOMS_PROCESSING: { badge: 'bg-amber-50 text-amber-900 ring-amber-600/25', dot: 'bg-amber-600' },
  READY_FOR_REVIEW: { badge: 'bg-sky-50 text-sky-800 ring-sky-600/25', dot: 'bg-sky-600' },
  READY_FOR_SHIPMENT: { badge: 'bg-sky-50 text-sky-800 ring-sky-600/25', dot: 'bg-sky-600' },
  READY_FOR_DISPATCH: { badge: 'bg-sky-50 text-sky-800 ring-sky-600/25', dot: 'bg-sky-600' },
  PARTIALLY_SHIPPED: { badge: 'bg-sky-50 text-sky-800 ring-sky-600/25', dot: 'bg-sky-600' },
  SHIPPED: { badge: 'bg-sky-50 text-sky-800 ring-sky-600/25', dot: 'bg-sky-600' },
  PROCUREMENT: { badge: 'bg-amber-50 text-amber-900 ring-amber-600/25', dot: 'bg-amber-600' },
  PO_RECEIVED: { badge: 'bg-[#DDF7F2]/80 text-[#082B4C] ring-[#08B6A5]/30', dot: 'bg-[#08B6A5]' },
  DOCUMENTATION_PENDING: { badge: 'bg-amber-50 text-amber-900 ring-amber-600/25', dot: 'bg-amber-600' },
  NEEDS_CLARIFICATION: { badge: 'bg-amber-50 text-amber-900 ring-amber-600/25', dot: 'bg-amber-600' },
  ON_HOLD: { badge: 'bg-orange-50 text-orange-800 ring-orange-600/25', dot: 'bg-orange-600' },
  PROCESSING: { badge: 'bg-sky-50 text-sky-800 ring-sky-600/25', dot: 'bg-sky-600' },
  OCR_PROCESSING: { badge: 'bg-sky-50 text-sky-800 ring-sky-600/25', dot: 'bg-sky-600' },
  AI_EXTRACTING: { badge: 'bg-sky-50 text-sky-800 ring-sky-600/25', dot: 'bg-sky-600' },
  VALIDATING: { badge: 'bg-sky-50 text-sky-800 ring-sky-600/25', dot: 'bg-sky-600' },
  REVIEW_REQUIRED: { badge: 'bg-amber-50 text-amber-900 ring-amber-600/25', dot: 'bg-amber-600' },

  // Pending / Draft / Review (Amber / Neutral)
  DRAFT: { badge: 'bg-slate-100 text-[#172B43] ring-[#CBD5E1]', dot: 'bg-slate-500' },
  UNREAD: { badge: 'bg-[#DDF7F2] text-[#056962] ring-[#08B6A5]/35', dot: 'bg-[#08B6A5]' },
  READ: { badge: 'bg-slate-100 text-slate-700 ring-[#CBD5E1]', dot: 'bg-slate-500' },
  NEW: { badge: 'bg-[#DDF7F2]/80 text-[#082B4C] ring-[#08B6A5]/30', dot: 'bg-[#08B6A5]' },
  PLANNED: { badge: 'bg-slate-100 text-slate-700 ring-[#CBD5E1]', dot: 'bg-slate-500' },
  PENDING: { badge: 'bg-amber-50 text-amber-900 ring-amber-600/25', dot: 'bg-amber-600' },
  PENDING_REVIEW: { badge: 'bg-amber-50 text-amber-900 ring-amber-600/25', dot: 'bg-amber-600' },
  UNDER_REVIEW: { badge: 'bg-amber-50 text-amber-900 ring-amber-600/25', dot: 'bg-amber-600' },
  NEEDS_INFORMATION: { badge: 'bg-amber-50 text-amber-900 ring-amber-600/25', dot: 'bg-amber-600' },
  UPLOAD_PENDING: { badge: 'bg-amber-50 text-amber-900 ring-amber-600/25', dot: 'bg-amber-600' },
  POTENTIALLY_APPLICABLE: { badge: 'bg-amber-50 text-amber-900 ring-amber-600/25', dot: 'bg-amber-600' },
  WARNING: { badge: 'bg-amber-50 text-amber-900 ring-amber-600/25', dot: 'bg-amber-600' },
  MEDIUM: { badge: 'bg-amber-50 text-amber-900 ring-amber-600/25', dot: 'bg-amber-600' },
  WAIVED: { badge: 'bg-indigo-50 text-indigo-800 ring-indigo-600/25', dot: 'bg-indigo-600' },
  CONVERTED_TO_ORDER: { badge: 'bg-[#082B4C]/10 text-[#082B4C] ring-[#082B4C]/20', dot: 'bg-[#082B4C]' },
  QUOTATION_CREATED: { badge: 'bg-[#082B4C]/10 text-[#082B4C] ring-[#082B4C]/20', dot: 'bg-[#082B4C]' },

  // Alerts / Discrepancies / Critical (Rose / Orange)
  REJECTED: { badge: 'bg-rose-50 text-rose-800 ring-rose-600/25', dot: 'bg-rose-600' },
  FAILED: { badge: 'bg-rose-50 text-rose-800 ring-rose-600/25', dot: 'bg-rose-600' },
  CANCELLED: { badge: 'bg-rose-50 text-rose-800 ring-rose-600/25', dot: 'bg-rose-600' },
  CRITICAL: { badge: 'bg-rose-50 text-rose-800 ring-rose-600/25', dot: 'bg-rose-600' },
  HIGH: { badge: 'bg-orange-50 text-orange-800 ring-orange-600/25', dot: 'bg-orange-600' },
  MISMATCH: { badge: 'bg-rose-50 text-rose-800 ring-rose-600/25', dot: 'bg-rose-600' },
  QUARANTINED: { badge: 'bg-rose-50 text-rose-800 ring-rose-600/25', dot: 'bg-rose-600' },
  SUSPENDED: { badge: 'bg-rose-50 text-rose-800 ring-rose-600/25', dot: 'bg-rose-600' },
  INACTIVE: { badge: 'bg-slate-100 text-slate-700 ring-[#CBD5E1]', dot: 'bg-slate-500' },
  ARCHIVED: { badge: 'bg-slate-100 text-slate-700 ring-[#CBD5E1]', dot: 'bg-slate-500' },
  LOW: { badge: 'bg-slate-100 text-slate-700 ring-[#CBD5E1]', dot: 'bg-slate-500' },
};

export function StatusBadge({ value, className = '' }) {
  const raw = String(value || 'UNKNOWN').toUpperCase();
  const label = raw.replace(/_/g, ' ');
  const style = VARIANT_CLASSES[raw] || {
    badge: 'bg-slate-100 text-slate-700 ring-[#CBD5E1]',
    dot: 'bg-slate-500',
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${style.badge} ${className}`}
    >
      <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${style.dot}`} aria-hidden="true" />
      {label}
    </span>
  );
}
