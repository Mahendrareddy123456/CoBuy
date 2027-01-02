import { useState } from 'react';
import { AlertCircle, Info, XCircle } from 'lucide-react';
import { CANCELLATION_REASONS, formatINR } from '@cobuy/shared';

const REASON_LABELS = {
  [CANCELLATION_REASONS.CHANGED_MIND]: 'Changed my mind',
  [CANCELLATION_REASONS.FOUND_BETTER_DEAL]: 'Found a better deal',
  [CANCELLATION_REASONS.WRONG_ITEM_OR_SIZE]: 'Wrong item / size / variant',
  [CANCELLATION_REASONS.SCHEDULE_CONFLICT]: 'Schedule conflict',
  [CANCELLATION_REASONS.PAYMENT_ISSUE]: 'Payment issue',
  [CANCELLATION_REASONS.DELAYED_FULFILLMENT]: 'Fulfillment delayed',
  [CANCELLATION_REASONS.PARTNER_MISMATCH]: 'Partner mismatch',
  [CANCELLATION_REASONS.INVALID_OFFER]: 'Invalid or expired offer',
  [CANCELLATION_REASONS.POLICY_VIOLATION]: 'Policy violation',
  [CANCELLATION_REASONS.DUPLICATE_SPLIT]: 'Duplicate split',
  [CANCELLATION_REASONS.OTHER]: 'Other reason',
};

export function CancellationModal({
  open,
  title = 'Confirm Cancellation',
  description = '',
  eligibility = null,
  confirmLabel = 'Confirm Cancellation',
  loading = false,
  error = '',
  onClose,
  onConfirm,
}) {
  const [reasonCode, setReasonCode] = useState(CANCELLATION_REASONS.CHANGED_MIND);
  const [reason, setReason] = useState('');
  const [localError, setLocalError] = useState('');

  if (!open) return null;

  const preview = eligibility?.refundPreview;
  const blocked = eligibility && eligibility.allowed === false;

  const handleSubmit = (e) => {
    e.preventDefault();
    const trimmed = reason.trim();
    if (trimmed.length < 3) {
      setLocalError('Please provide a short reason (at least 3 characters).');
      return;
    }
    setLocalError('');
    onConfirm({ reasonCode, reason: trimmed });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="cancellation-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm"
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="cancellation-modal-title" className="text-lg font-bold text-slate-900">
              {title}
            </h2>
            {description ? <p className="mt-1 text-xs text-slate-600">{description}</p> : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <XCircle className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {eligibility?.message ? (
          <div
            className={`flex items-start gap-2 rounded-xl border p-3 text-xs ${
              blocked
                ? 'border-rose-200 bg-rose-50 text-rose-800'
                : eligibility.requiresManualReview
                  ? 'border-amber-200 bg-amber-50 text-amber-900'
                  : 'border-indigo-100 bg-indigo-50 text-indigo-900'
            }`}
          >
            <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{eligibility.message}</span>
          </div>
        ) : null}

        {preview ? (
          <div className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs">
            <p className="font-semibold uppercase tracking-wide text-slate-500">Refund Preview</p>
            <div className="flex justify-between text-slate-700">
              <span>Amount Paid</span>
              <span className="font-semibold tabular-nums">
                {formatINR(preview.paidPaise || 0, { showPaise: true })}
              </span>
            </div>
            {(preview.nonRefundableFeePaise || 0) > 0 ? (
              <div className="flex justify-between text-rose-700">
                <span>Non-refundable Charges</span>
                <span className="font-semibold tabular-nums">
                  -{formatINR(preview.nonRefundableFeePaise, { showPaise: true })}
                </span>
              </div>
            ) : null}
            <div className="flex justify-between border-t border-slate-200 pt-1.5 text-sm font-bold text-emerald-700">
              <span>Expected Refund</span>
              <span className="tabular-nums">
                {formatINR(preview.refundablePaise || 0, { showPaise: true })}
              </span>
            </div>
            {preview.policyNote ? (
              <p className="pt-1 text-[11px] text-slate-500">{preview.policyNote}</p>
            ) : null}
            <p className="text-[11px] text-slate-500">
              Refunds are completed only after Razorpay confirms processing.
            </p>
          </div>
        ) : null}

        {!blocked ? (
          <>
            <div>
              <label htmlFor="cancel-reason-code" className="block text-xs font-semibold text-slate-700">
                Reason Category
              </label>
              <select
                id="cancel-reason-code"
                value={reasonCode}
                onChange={(e) => setReasonCode(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
              >
                {Object.entries(REASON_LABELS).map(([code, label]) => (
                  <option key={code} value={code}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="cancel-reason-text" className="block text-xs font-semibold text-slate-700">
                Details
              </label>
              <textarea
                id="cancel-reason-text"
                rows={2}
                required
                maxLength={400}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Tell us why you are cancelling…"
                className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
              />
            </div>
          </>
        ) : null}

        {localError || error ? (
          <div
            role="alert"
            className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700"
          >
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            {localError || error}
          </div>
        ) : null}

        <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
          <button
            type="button"
            disabled={loading}
            onClick={onClose}
            className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            {blocked ? 'Close' : 'Keep Item'}
          </button>
          {!blocked ? (
            <button
              type="submit"
              disabled={loading}
              className="rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
            >
              {loading
                ? 'Submitting…'
                : eligibility?.requiresManualReview
                  ? 'Submit Cancellation Request'
                  : confirmLabel}
            </button>
          ) : null}
        </div>
      </form>
    </div>
  );
}
