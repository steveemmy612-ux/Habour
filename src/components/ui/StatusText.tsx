import React from 'react';
import { X } from 'lucide-react';
import type { DisputeStatus, VerificationOutcome } from '../../types/harbourstone';

/**
 * Unboxed typographic status text (Zero-Pill Discipline — never wrapped in candy capsules).
 * Always pairs accessible semantic color with explicit readable label.
 */
export function VerificationStatusText({ outcome }: { outcome: VerificationOutcome }) {
  const colorMap: Record<VerificationOutcome, string> = {
    VERIFIED: 'text-emerald-700',
    'DISCREPANCY DETECTED': 'text-red-700',
    'REQUIRES REVIEW': 'text-amber-700',
    'INSUFFICIENT EVIDENCE': 'text-slate-600',
    UNVERIFIED: 'text-slate-500',
  };
  const labelMap: Record<VerificationOutcome, string> = {
    VERIFIED: 'Verified',
    'DISCREPANCY DETECTED': 'Discrepancy Detected',
    'REQUIRES REVIEW': 'Requires Review',
    'INSUFFICIENT EVIDENCE': 'Insufficient Evidence',
    UNVERIFIED: 'Unverified',
  };
  return (
    <span className={`text-xs font-semibold whitespace-nowrap ${colorMap[outcome]}`}>
      {labelMap[outcome]}
    </span>
  );
}

export function SeverityText({ severity }: { severity: 'High' | 'Medium' | 'Low' }) {
  const cls =
    severity === 'High'
      ? 'text-red-700 font-semibold'
      : severity === 'Medium'
      ? 'text-amber-700 font-semibold'
      : 'text-slate-600 font-medium';
  return <span className={`text-xs whitespace-nowrap ${cls}`}>{severity} priority</span>;
}

export function DisputeStatusText({ status }: { status: DisputeStatus }) {
  const cls =
    status === 'Resolved' || status === 'Closed'
      ? 'text-emerald-700'
      : status === 'Rejected'
      ? 'text-red-700'
      : status === 'Draft'
      ? 'text-slate-600'
      : 'text-amber-700';
  return <span className={`text-xs font-semibold whitespace-nowrap ${cls}`}>{status}</span>;
}

export function Modal({
  open,
  title,
  subtitle,
  onClose,
  children,
  maxWidth = 'max-w-2xl',
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
  maxWidth?: string;
}) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className={`w-full ${maxWidth} max-h-[90vh] flex flex-col bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xl`}
      >
        <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-slate-200">
          <div className="min-w-0">
            <h3 className="text-base font-semibold text-slate-900 font-display">{title}</h3>
            {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="overflow-y-auto px-6 py-5 flex-1">{children}</div>
      </div>
    </div>
  );
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Confirm Delete',
  destructive = true,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  destructive?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Modal open={open} title={title} onClose={onCancel} maxWidth="max-w-md">
      <p className="text-sm text-slate-600 leading-relaxed">{message}</p>
      <div className="flex items-center justify-end gap-3 mt-6 pt-4 border-t border-slate-100">
        <button
          type="button"
          onClick={onCancel}
          className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={onConfirm}
          className={`px-4 py-2 text-xs font-medium text-white rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            destructive ? 'bg-red-700 hover:bg-red-800' : 'bg-[#0F766E] hover:bg-[#0D9488]'
          }`}
        >
          {confirmLabel}
        </button>
      </div>
    </Modal>
  );
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
}: {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="py-12 px-6 text-center bg-white border border-slate-200 rounded-xl">
      <h3 className="text-sm font-semibold text-slate-900 font-display">{title}</h3>
      <p className="text-xs text-slate-500 mt-1.5 max-w-md mx-auto leading-relaxed">{description}</p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-5 px-4 py-2 text-xs font-medium text-white bg-[#0B192C] rounded-lg hover:bg-[#132842] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-slate-200 mb-6">
      <div>
        <h1 className="text-xl font-semibold text-slate-900 font-display tracking-tight">{title}</h1>
        <p className="text-sm text-slate-500 mt-1">{subtitle}</p>
      </div>
      {actions && <div className="flex items-center gap-2.5 flex-wrap shrink-0">{actions}</div>}
    </div>
  );
}
