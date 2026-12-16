'use client';

const VARIANT_CLASSES = {
  // Positive / Verified / Active (Mint / Teal / Emerald)
  ACTIVE: { badge: 'bg-[#DDF7F2] text-[#078F85] ring-[#08B6A5]/30', dot: 'bg-[#08B6A5]' },
  APPROVED: { badge: 'bg-[#DDF7F2] text-[#078F85] ring-[#08B6A5]/30', dot: 'bg-[#08B6A5]' },
  VERIFIED: { badge: 'bg-[#DDF7F2] text-[#078F85] ring-[#08B6A5]/30', dot: 'bg-[#08B6A5]' },
  CONFIRMED: { badge: 'bg-[#DDF7F2] text-[#078F85] ring-[#08B6A5]/30', dot: 'bg-[#08B6A5]' },
  AVAILABLE: { badge: 'bg-[#DDF7F2] text-[#078F85] ring-[#08B6A5]/30', dot: 'bg-[#08B6A5]' },
  COMPLETED: { badge: 'bg-[#DDF7F2] text-[#078F85] ring-[#08B6A5]/30', dot: 'bg-[#08B6A5]' },
  DELIVERED: { badge: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20', dot: 'bg-emerald-500' },
  PASSED: { badge: 'bg-[#DDF7F2] text-[#078F85] ring-[#08B6A5]/30', dot: 'bg-[#08B6A5]' },
  MATCH: { badge: 'bg-[#DDF7F2] text-[#078F85] ring-[#08B6A5]/30', dot: 'bg-[#08B6A5]' },
  ACCEPTED: { badge: 'bg-[#DDF7F2] text-[#078F85] ring-[#08B6A5]/30', dot: 'bg-[#08B6A5]' },
  APPLICABLE: { badge: 'bg-[#DDF7F2] text-[#078F85] ring-[#08B6A5]/30', dot: 'bg-[#08B6A5]' },
  CONNECTED: { badge: 'bg-[#DDF7F2] text-[#078F85] ring-[#08B6A5]/30', dot: 'bg-[#08B6A5]' },
  CUSTOMS_CLEARED: { badge: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20', dot: 'bg-emerald-500' },

  // Transit / Active Execution (Navy / Sky)
  SENT: { badge: 'bg-[#082B4C]/10 text-[#082B4C] ring-[#082B4C]/20', dot: 'bg-[#082B4C]' },
  IN_TRANSIT: { badge: 'bg-sky-50 text-sky-700 ring-sky-600/20', dot: 'bg-sky-500' },
  DISPATCHED: { badge: 'bg-sky-50 text-sky-700 ring-sky-600/20', dot: 'bg-sky-500' },
  ARRIVED: { badge: 'bg-teal-50 text-teal-800 ring-teal-600/20', dot: 'bg-teal-500' },
  BOOKED: { badge: 'bg-[#082B4C]/10 text-[#082B4C] ring-[#082B4C]/20', dot: 'bg-[#082B4C]' },
  CUSTOMS_PROCESSING: { badge: 'bg-amber-50 text-amber-800 ring-amber-600/20', dot: 'bg-amber-500' },
  READY_FOR_SHIPMENT: { badge: 'bg-sky-50 text-sky-700 ring-sky-600/20', dot: 'bg-sky-500' },
  READY_FOR_DISPATCH: { badge: 'bg-sky-50 text-sky-700 ring-sky-600/20', dot: 'bg-sky-500' },
  PROCESSING: { badge: 'bg-sky-50 text-sky-700 ring-sky-600/20', dot: 'bg-sky-500' },
  OCR_PROCESSING: { badge: 'bg-sky-50 text-sky-700 ring-sky-600/20', dot: 'bg-sky-500' },
  AI_EXTRACTING: { badge: 'bg-sky-50 text-sky-700 ring-sky-600/20', dot: 'bg-sky-500' },
  VALIDATING: { badge: 'bg-sky-50 text-sky-700 ring-sky-600/20', dot: 'bg-sky-500' },
  REVIEW_REQUIRED: { badge: 'bg-amber-50 text-amber-800 ring-amber-600/25', dot: 'bg-amber-500' },

  // Pending / Draft / Review (Amber / Neutral)
  DRAFT: { badge: 'bg-slate-100 text-[#172B43] ring-[#E5EDF2]', dot: 'bg-slate-400' },
  UNREAD: { badge: 'bg-[#DDF7F2] text-[#078F85] ring-[#08B6A5]/30', dot: 'bg-[#08B6A5]' },
  READ: { badge: 'bg-slate-100 text-[#718096] ring-[#E5EDF2]', dot: 'bg-slate-400' },
  NEW: { badge: 'bg-[#DDF7F2]/70 text-[#082B4C] ring-[#08B6A5]/25', dot: 'bg-[#08B6A5]' },
  PLANNED: { badge: 'bg-slate-100 text-[#718096] ring-[#E5EDF2]', dot: 'bg-slate-400' },
  PENDING: { badge: 'bg-amber-50 text-amber-800 ring-amber-600/20', dot: 'bg-amber-500' },
  PENDING_REVIEW: { badge: 'bg-amber-50 text-amber-800 ring-amber-600/20', dot: 'bg-amber-500' },
  UNDER_REVIEW: { badge: 'bg-amber-50 text-amber-800 ring-amber-600/20', dot: 'bg-amber-500' },
  NEEDS_INFORMATION: { badge: 'bg-amber-50 text-amber-800 ring-amber-600/20', dot: 'bg-amber-500' },
  UPLOAD_PENDING: { badge: 'bg-amber-50 text-amber-800 ring-amber-600/20', dot: 'bg-amber-500' },
  POTENTIALLY_APPLICABLE: { badge: 'bg-amber-50 text-amber-800 ring-amber-600/20', dot: 'bg-amber-500' },
  WARNING: { badge: 'bg-amber-50 text-amber-800 ring-amber-600/20', dot: 'bg-amber-500' },
  MEDIUM: { badge: 'bg-amber-50 text-amber-800 ring-amber-600/20', dot: 'bg-amber-500' },
  WAIVED: { badge: 'bg-indigo-50 text-indigo-700 ring-indigo-600/20', dot: 'bg-indigo-500' },
  CONVERTED_TO_ORDER: { badge: 'bg-[#082B4C]/10 text-[#082B4C] ring-[#082B4C]/20', dot: 'bg-[#082B4C]' },
  QUOTATION_CREATED: { badge: 'bg-[#082B4C]/10 text-[#082B4C] ring-[#082B4C]/20', dot: 'bg-[#082B4C]' },

  // Alerts / Discrepancies / Critical (Rose / Orange)
  REJECTED: { badge: 'bg-rose-50 text-rose-700 ring-rose-600/20', dot: 'bg-rose-500' },
  FAILED: { badge: 'bg-rose-50 text-rose-700 ring-rose-600/20', dot: 'bg-rose-500' },
  CANCELLED: { badge: 'bg-rose-50 text-rose-700 ring-rose-600/20', dot: 'bg-rose-500' },
  CRITICAL: { badge: 'bg-rose-50 text-rose-700 ring-rose-600/20', dot: 'bg-rose-500' },
  HIGH: { badge: 'bg-orange-50 text-orange-700 ring-orange-600/20', dot: 'bg-orange-500' },
  MISMATCH: { badge: 'bg-rose-50 text-rose-700 ring-rose-600/20', dot: 'bg-rose-500' },
  QUARANTINED: { badge: 'bg-rose-50 text-rose-700 ring-rose-600/20', dot: 'bg-rose-500' },
  SUSPENDED: { badge: 'bg-rose-50 text-rose-700 ring-rose-600/20', dot: 'bg-rose-500' },
  INACTIVE: { badge: 'bg-slate-100 text-[#718096] ring-[#E5EDF2]', dot: 'bg-slate-400' },
  ARCHIVED: { badge: 'bg-slate-100 text-[#718096] ring-[#E5EDF2]', dot: 'bg-slate-400' },
  LOW: { badge: 'bg-slate-100 text-[#718096] ring-[#E5EDF2]', dot: 'bg-slate-400' },
};

export function StatusBadge({ value, className = '' }) {
  const raw = String(value || 'UNKNOWN').toUpperCase();
  const label = raw.replace(/_/g, ' ');
  const style = VARIANT_CLASSES[raw] || {
    badge: 'bg-slate-100 text-[#718096] ring-[#E5EDF2]',
    dot: 'bg-slate-400',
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
