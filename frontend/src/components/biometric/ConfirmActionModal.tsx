// src/components/biometric/ConfirmActionModal.tsx
import React, { useEffect } from 'react';
import { FiAlertTriangle, FiShield, FiX } from 'react-icons/fi';

export interface ConfirmActionModalProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  tone?: 'danger' | 'warning' | 'info';
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmActionModal: React.FC<ConfirmActionModalProps> = ({
  open,
  title,
  description,
  confirmLabel,
  tone = 'danger',
  busy = false,
  onConfirm,
  onCancel,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) {
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, busy, onCancel]);

  if (!open) return null;

  const toneStyles =
    tone === 'danger'
      ? {
          iconWrap: 'bg-rose-100 text-rose-600',
          btn: 'bg-rose-600 hover:bg-rose-700 text-white focus:ring-rose-500',
          Icon: FiAlertTriangle,
        }
      : tone === 'warning'
        ? {
            iconWrap: 'bg-amber-100 text-amber-700',
            btn: 'bg-amber-600 hover:bg-amber-700 text-white focus:ring-amber-500',
            Icon: FiAlertTriangle,
          }
        : {
            iconWrap: 'bg-indigo-100 text-indigo-600',
            btn: 'bg-indigo-600 hover:bg-indigo-700 text-white focus:ring-indigo-500',
            Icon: FiShield,
          };

  const Icon = toneStyles.Icon;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="biometric-confirm-title"
    >
      <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full border border-slate-200 p-6 space-y-4">
        <div className="flex items-start gap-3">
          <div className={`h-10 w-10 rounded-xl flex items-center justify-center shrink-0 ${toneStyles.iconWrap}`}>
            <Icon className="h-5 w-5" />
          </div>
          <div className="flex-1 min-w-0">
            <h3 id="biometric-confirm-title" className="text-base font-bold text-slate-900">
              {title}
            </h3>
            <p className="text-xs text-slate-600 mt-1.5 leading-relaxed whitespace-pre-line">
              {description}
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 disabled:opacity-40"
            aria-label="Close confirmation dialog"
          >
            <FiX className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-3 border-t border-slate-100">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className={`rounded-xl px-4 py-2 text-xs font-semibold shadow-xs focus:outline-none focus:ring-2 disabled:opacity-50 ${toneStyles.btn}`}
          >
            {busy ? 'Processing...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
