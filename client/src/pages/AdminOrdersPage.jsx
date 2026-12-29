import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, PackageCheck, CheckCircle2, AlertCircle } from 'lucide-react';
import { formatINR } from '@cobuy/shared';
import { apiClient } from '../services/api.js';
import { StatusPill } from '../components/ui/StatusPill.jsx';

export function AdminOrdersPage() {
  const [orders, setOrders] = useState([]);
  const [poolId, setPoolId] = useState('');
  const [confirmRefs, setConfirmRefs] = useState({});
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState({ ok: '', err: '' });

  const loadOrders = () => {
    setLoading(true);
    apiClient
      .get('/orders')
      .then((res) => setOrders(res.data.data.orders || []))
      .catch((err) => setMsg({ ok: '', err: err.message }))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadOrders();
  }, []);

  const handleGenerateOrder = async (e) => {
    e.preventDefault();
    setMsg({ ok: '', err: '' });
    try {
      const res = await apiClient.post(`/orders/from-pool/${poolId.trim()}`);
      setMsg({
        ok: `Master order ${res.data.data.order.orderNumber} created (ADMIN_MANUAL adapter).`,
        err: '',
      });
      setPoolId('');
      loadOrders();
    } catch (err) {
      setMsg({ ok: '', err: err.message });
    }
  };

  const handleRetailerConfirm = async (orderId) => {
    const ref = (confirmRefs[orderId] || '').trim();
    if (!ref) return;
    setMsg({ ok: '', err: '' });
    try {
      await apiClient.patch(`/orders/${orderId}/retailer-confirmation`, {
        externalRetailerOrderRef: ref,
      });
      setMsg({ ok: `Retailer confirmation recorded (${ref}).`, err: '' });
      loadOrders();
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
          Master Orders & Fulfillment
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          MVP uses the <code>ADMIN_MANUAL</code> adapter. Never confirm external orders or tickets
          without a verified retailer reference.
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

      <form onSubmit={handleGenerateOrder} className="flex flex-wrap gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-card">
        <input
          type="text"
          required
          value={poolId}
          onChange={(e) => setPoolId(e.target.value)}
          placeholder="Confirmed Pool ObjectId..."
          className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm font-mono"
        />
        <button
          type="submit"
          className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
        >
          <PackageCheck className="h-4 w-4" />
          Create Master Order
        </button>
      </form>

      {loading ? (
        <p className="text-sm text-slate-500">Loading master orders…</p>
      ) : orders.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 p-8 text-center text-sm text-slate-600">
          No master orders created yet.
        </p>
      ) : (
        <div className="space-y-3">
          {orders.map((order) => (
            <article key={order._id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-card">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-mono text-sm font-bold text-slate-900">{order.orderNumber}</p>
                  <p className="text-xs text-slate-500">
                    {order.retailer} • Adapter: {order.adapterType}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <StatusPill tone={order.status === 'FULFILLED' ? 'success' : 'warning'}>
                    {order.status}
                  </StatusPill>
                  <span className="text-sm font-extrabold tabular-nums text-indigo-700">
                    {formatINR(order.totalPayablePaise || 0, { showPaise: true })}
                  </span>
                </div>
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                {order.externalRetailerOrderRef ? (
                  <span className="text-xs font-medium text-emerald-700">
                    Verified Retailer Ref: <code>{order.externalRetailerOrderRef}</code>
                  </span>
                ) : (
                  <>
                    <input
                      type="text"
                      value={confirmRefs[order._id] || ''}
                      onChange={(e) =>
                        setConfirmRefs((prev) => ({ ...prev, [order._id]: e.target.value }))
                      }
                      placeholder="External retailer order ref..."
                      className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => handleRetailerConfirm(order._id)}
                      className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                    >
                      Record Confirmation
                    </button>
                  </>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
