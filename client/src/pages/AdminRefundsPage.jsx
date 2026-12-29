import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, XCircle, AlertCircle } from 'lucide-react';
import { formatINR } from '@cobuy/shared';
import { apiClient } from '../services/api.js';
import { StatusPill } from '../components/ui/StatusPill.jsx';

export function AdminRefundsPage() {
  const [refunds, setRefunds] = useState([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState({ ok: '', err: '' });

  const loadRefunds = () => {
    setLoading(true);
    apiClient
      .get('/admin/refunds')
      .then((res) => setRefunds(res.data.data.refunds || []))
      .catch((err) => setMsg({ ok: '', err: err.message }))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadRefunds();
  }, []);

  const process = async (refundId, action) => {
    setMsg({ ok: '', err: '' });
    try {
      await apiClient.patch(`/payments/refunds/${refundId}/process`, { action });
      setMsg({ ok: `Refund ${action === 'REJECT' ? 'rejected' : 'processed via Razorpay'}.`, err: '' });
      loadRefunds();
    } catch (err) {
      setMsg({ ok: '', err: err.message });
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-10 sm:px-6 lg:px-8">
      <div>
        <Link to="/admin" className="inline-flex items-center gap-1.5 text-sm font-semibold text-indigo-600 hover:underline">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to Admin Console
        </Link>
        <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-slate-900">
          Refund Management
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Approving executes a Razorpay test-mode refund when configured (returns 503 otherwise).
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

      {loading ? (
        <p className="text-sm text-slate-500">Loading refunds…</p>
      ) : refunds.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 p-8 text-center text-sm text-slate-600">
          No refund requests recorded.
        </p>
      ) : (
        <div className="space-y-3">
          {refunds.map((r) => (
            <article key={r._id} className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-card">
              <div>
                <p className="text-lg font-extrabold tabular-nums text-slate-900">
                  {formatINR(r.amountPaise || 0, { showPaise: true })}
                </p>
                <p className="text-xs text-slate-600">{r.reason}</p>
              </div>
              <div className="flex items-center gap-2">
                <StatusPill tone={r.status === 'COMPLETED' ? 'success' : r.status === 'REJECTED' ? 'neutral' : 'warning'}>
                  {r.status}
                </StatusPill>
                {r.status === 'REQUESTED' ? (
                  <>
                    <button
                      type="button"
                      onClick={() => process(r._id, 'APPROVE_AND_REFUND')}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Approve & Refund
                    </button>
                    <button
                      type="button"
                      onClick={() => process(r._id, 'REJECT')}
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      Reject
                    </button>
                  </>
                ) : null}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
