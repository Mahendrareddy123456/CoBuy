import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CreditCard, ShieldCheck, RotateCcw } from 'lucide-react';
import { formatINR } from '@cobuy/shared';
import { apiClient } from '../services/api.js';
import { StatusPill } from '../components/ui/StatusPill.jsx';
import { EmptyState } from '../components/ui/EmptyState.jsx';

export function PaymentsPage() {
  const [payments, setPayments] = useState([]);
  const [refunds, setRefunds] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    apiClient
      .get('/payments/my')
      .then((res) => {
        setPayments(res.data.data.payments || []);
        setRefunds(res.data.data.refunds || []);
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-10 sm:px-6 lg:px-8">
      <div>
        <StatusPill tone="info">Razorpay Test Mode • Server-Verified Signatures</StatusPill>
        <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-slate-900">
          My Payments & Refunds
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          <ShieldCheck className="mr-1 inline h-4 w-4 text-emerald-600" />
          All contributions are locked to server-side pricing snapshots and verified via HMAC
          signatures and webhooks. No unregulated wallet or escrow balances are held.
        </p>
      </div>

      {error ? <p className="text-sm text-rose-700">{error}</p> : null}

      {loading ? (
        <p className="py-12 text-center text-sm text-slate-500">Loading payment history…</p>
      ) : payments.length === 0 ? (
        <EmptyState
          icon={CreditCard}
          title="No payments recorded yet"
          description="When a pool you join is locked for payment, your server-verified contribution records will appear here."
          action={
            <Link
              to="/my-splits"
              className="rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
            >
              View My Splits
            </Link>
          }
        />
      ) : (
        <div className="space-y-3">
          {payments.map((payment) => (
            <div
              key={payment._id}
              className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-card"
            >
              <div>
                <p className="font-mono text-xs text-slate-500">{payment.razorpayOrderId}</p>
                <p className="mt-1 text-lg font-extrabold tabular-nums text-slate-900">
                  {formatINR(payment.amountPaise, { showPaise: true })}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <StatusPill
                  tone={
                    payment.status === 'CAPTURED'
                      ? 'success'
                      : payment.status === 'FAILED'
                      ? 'neutral'
                      : 'warning'
                  }
                >
                  {payment.status}
                </StatusPill>
                {payment.signatureVerified ? (
                  <StatusPill tone="success">Signature Verified</StatusPill>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      )}

      {refunds.length > 0 ? (
        <section className="space-y-3 pt-4">
          <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
            <RotateCcw className="h-4 w-4 text-indigo-600" aria-hidden="true" />
            Refund Requests
          </h2>
          {refunds.map((refund) => (
            <div
              key={refund._id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-sm"
            >
              <div>
                <p className="font-bold tabular-nums text-slate-900">
                  {formatINR(refund.amountPaise, { showPaise: true })}
                </p>
                <p className="text-xs text-slate-600">{refund.reason}</p>
              </div>
              <StatusPill tone={refund.status === 'COMPLETED' ? 'success' : 'warning'}>
                {refund.status}
              </StatusPill>
            </div>
          ))}
        </section>
      ) : null}
    </div>
  );
}
