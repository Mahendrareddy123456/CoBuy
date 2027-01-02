import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, XCircle, AlertCircle, RotateCcw } from 'lucide-react';
import { formatINR } from '@cobuy/shared';
import { apiClient } from '../services/api.js';
import { StatusPill } from '../components/ui/StatusPill.jsx';

export function AdminRefundsPage() {
  const [refunds, setRefunds] = useState([]);
  const [cancellations, setCancellations] = useState([]);
  const [retailerRefs, setRetailerRefs] = useState({});
  const [retailerChecks, setRetailerChecks] = useState({});
  const [reviewNotes, setReviewNotes] = useState({});
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState({ ok: '', err: '' });

  const loadAll = () => {
    setLoading(true);
    Promise.all([
      apiClient.get('/admin/refunds'),
      apiClient.get('/admin/cancellations').catch(() => ({ data: { data: { cancellations: [] } } })),
    ])
      .then(([refRes, canRes]) => {
        setRefunds(refRes.data.data.refunds || []);
        setCancellations(canRes.data.data.cancellations || []);
      })
      .catch((err) => setMsg({ ok: '', err: err.message }))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadAll();
  }, []);

  const processRefund = async (refundId, action) => {
    setMsg({ ok: '', err: '' });
    try {
      await apiClient.patch(`/payments/refunds/${refundId}/process`, { action });
      setMsg({
        ok:
          action === 'REJECT'
            ? 'Refund rejected.'
            : 'Refund submitted to Razorpay. Status updates upon provider confirmation.',
        err: '',
      });
      loadAll();
    } catch (err) {
      setMsg({ ok: '', err: err.message });
    }
  };

  const retryFailedRefund = async (refundId) => {
    setMsg({ ok: '', err: '' });
    try {
      await apiClient.post(`/payments/refunds/${refundId}/retry`);
      setMsg({ ok: 'Refund retry submitted to Razorpay.', err: '' });
      loadAll();
    } catch (err) {
      setMsg({ ok: '', err: err.message });
    }
  };

  const reviewCancellation = async (cReq, action) => {
    setMsg({ ok: '', err: '' });
    try {
      await apiClient.patch(`/admin/cancellations/${cReq._id}/review`, {
        action,
        reviewNote: reviewNotes[cReq._id] || '',
        retailerCancellationVerified: Boolean(retailerChecks[cReq._id]),
        retailerCancellationRef: (retailerRefs[cReq._id] || '').trim(),
      });
      setMsg({
        ok: `Cancellation request ${action === 'APPROVE' ? 'approved' : 'rejected'}.`,
        err: '',
      });
      loadAll();
    } catch (err) {
      setMsg({ ok: '', err: err.message });
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-10 sm:px-6 lg:px-8">
      <div>
        <Link
          to="/admin"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-indigo-600 hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to Admin Console
        </Link>
        <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-slate-900">
          Cancellations & Refund Management
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Admins cannot alter customer payment amounts or mark refunds completed without Razorpay
          confirmation. Retailer-confirmed orders require cancellation verification before refund.
        </p>
      </div>

      {msg.ok ? (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-sm text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          {msg.ok}
        </div>
      ) : null}
      {msg.err ? (
        <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          {msg.err}
        </div>
      ) : null}

      {/* Cancellation Requests Review */}
      <section className="space-y-3">
        <h2 className="text-xl font-bold text-slate-900">Cancellation Requests</h2>
        {loading ? (
          <p className="text-sm text-slate-500">Loading cancellation requests…</p>
        ) : cancellations.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center text-sm text-slate-600">
            No cancellation requests recorded.
          </p>
        ) : (
          <div className="space-y-3">
            {cancellations.map((c) => (
              <article
                key={c._id}
                className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-card"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold uppercase text-slate-500">
                      {c.targetType} • {c.reasonCode}
                    </p>
                    <p className="mt-1 text-sm font-bold text-slate-900">{c.reason}</p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Requested by: {c.requester?.name || 'Customer'} ({c.requester?.email || '—'})
                    </p>
                    <p className="mt-1 text-xs tabular-nums text-slate-700">
                      Paid: {formatINR(c.pricingSnapshot?.paidPaise || 0, { showPaise: true })} •
                      Refundable:{' '}
                      <strong>
                        {formatINR(c.pricingSnapshot?.refundablePaise || 0, { showPaise: true })}
                      </strong>
                    </p>
                  </div>
                  <StatusPill
                    tone={
                      c.status === 'COMPLETED' || c.status === 'APPROVED'
                        ? 'success'
                        : c.status === 'REJECTED' || c.status === 'FAILED'
                          ? 'danger'
                          : 'warning'
                    }
                  >
                    {c.status}
                  </StatusPill>
                </div>

                {c.status === 'PENDING_REVIEW' ? (
                  <div className="space-y-2 border-t border-slate-100 pt-3">
                    {c.retailerCancellationRequired ? (
                      <div className="flex flex-wrap items-center gap-3 text-xs">
                        <label className="inline-flex items-center gap-1.5 font-medium text-slate-700">
                          <input
                            type="checkbox"
                            checked={Boolean(retailerChecks[c._id])}
                            onChange={(e) =>
                              setRetailerChecks((prev) => ({
                                ...prev,
                                [c._id]: e.target.checked,
                              }))
                            }
                          />
                          Retailer/cinema cancellation verified
                        </label>
                        <input
                          type="text"
                          placeholder="Retailer cancel ref..."
                          value={retailerRefs[c._id] || ''}
                          onChange={(e) =>
                            setRetailerRefs((prev) => ({ ...prev, [c._id]: e.target.value }))
                          }
                          className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs"
                        />
                      </div>
                    ) : null}
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        placeholder="Review note (optional)"
                        value={reviewNotes[c._id] || ''}
                        onChange={(e) =>
                          setReviewNotes((prev) => ({ ...prev, [c._id]: e.target.value }))
                        }
                        className="min-w-[200px] flex-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => reviewCancellation(c, 'APPROVE')}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => reviewCancellation(c, 'REJECT')}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        Reject
                      </button>
                    </div>
                  </div>
                ) : null}
              </article>
            ))}
          </div>
        )}
      </section>

      {/* Refund Queue */}
      <section className="space-y-3">
        <h2 className="text-xl font-bold text-slate-900">Refund Queue</h2>
        {loading ? (
          <p className="text-sm text-slate-500">Loading refunds…</p>
        ) : refunds.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 p-8 text-center text-sm text-slate-600">
            No refund requests recorded.
          </p>
        ) : (
          <div className="space-y-3">
            {refunds.map((r) => (
              <article
                key={r._id}
                className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-card"
              >
                <div>
                  <p className="text-lg font-extrabold tabular-nums text-slate-900">
                    {formatINR(r.amountPaise || 0, { showPaise: true })}
                  </p>
                  <p className="text-xs text-slate-600">{r.reason}</p>
                  {r.failureReason ? (
                    <p className="mt-1 text-xs font-medium text-rose-700">
                      Failure: {r.failureReason} (Retries: {r.retryCount || 0})
                    </p>
                  ) : null}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <StatusPill
                    tone={
                      r.status === 'COMPLETED'
                        ? 'success'
                        : r.status === 'FAILED'
                          ? 'danger'
                          : r.status === 'REJECTED'
                            ? 'neutral'
                            : 'warning'
                    }
                  >
                    {r.status}
                  </StatusPill>
                  {r.status === 'REQUESTED' || r.status === 'APPROVED' ? (
                    <>
                      <button
                        type="button"
                        onClick={() => processRefund(r._id, 'APPROVE_AND_REFUND')}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Approve & Refund
                      </button>
                      <button
                        type="button"
                        onClick={() => processRefund(r._id, 'REJECT')}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        Reject
                      </button>
                    </>
                  ) : null}
                  {r.status === 'FAILED' ? (
                    <button
                      type="button"
                      onClick={() => retryFailedRefund(r._id)}
                      className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Retry Refund
                    </button>
                  ) : null}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
