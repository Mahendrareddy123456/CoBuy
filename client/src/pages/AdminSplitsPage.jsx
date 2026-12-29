import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, ExternalLink, Search, Trash2, Layers } from 'lucide-react';
import { POOL_STATUSES, formatINR } from '@cobuy/shared';
import { apiClient } from '../services/api.js';
import { CategoryBadge } from '../components/ui/CategoryBadge.jsx';
import { StatusPill } from '../components/ui/StatusPill.jsx';
import { EmptyState } from '../components/ui/EmptyState.jsx';

const STATUS_TONES = {
  OPEN: 'success',
  FULL: 'info',
  AWAITING_PAYMENT: 'warning',
  CONFIRMED: 'success',
  IN_FULFILLMENT: 'info',
  COMPLETED: 'success',
  CANCELLED: 'danger',
  EXPIRED: 'neutral',
};

export function AdminSplitsPage() {
  const [pools, setPools] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [busyId, setBusyId] = useState('');
  const [feedback, setFeedback] = useState({ ok: '', err: '' });

  const loadPools = useCallback(async () => {
    setLoading(true);
    try {
      const params = {};
      if (statusFilter !== 'all') params.status = statusFilter;
      if (query.trim()) params.q = query.trim();
      const res = await apiClient.get('/admin/pools', { params });
      setPools(res.data.data.pools || []);
    } catch (err) {
      setFeedback({ ok: '', err: err.message || 'Unable to load splits' });
    } finally {
      setLoading(false);
    }
  }, [statusFilter, query]);

  useEffect(() => {
    loadPools();
  }, [loadPools]);

  const handleRemove = async (pool) => {
    const confirmed = window.confirm(
      `Remove split "${pool.title}" (${pool.shareCode})? Participants will be notified and any associated order/payment records will remain preserved for audit.`
    );
    if (!confirmed) return;

    setBusyId(pool._id);
    setFeedback({ ok: '', err: '' });
    try {
      await apiClient.delete(`/admin/pools/${pool._id}`);
      setPools((prev) => prev.filter((item) => item._id !== pool._id));
      setFeedback({ ok: `Removed split "${pool.title}".`, err: '' });
    } catch (err) {
      setFeedback({ ok: '', err: err.message || 'Failed to remove split' });
    } finally {
      setBusyId('');
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <StatusPill tone="info">View & Remove Only</StatusPill>
          <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-slate-900">
            Manage Splits
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Admins can inspect and remove customer splits. Only customers can create or join splits.
            Completed splits are automatically removed after fulfillment.
          </p>
        </div>
        <Link
          to="/admin"
          className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
        >
          ← Back to Admin Console
        </Link>
      </div>

      {feedback.err ? (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700"
        >
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          {feedback.err}
        </div>
      ) : null}
      {feedback.ok ? (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
          {feedback.ok}
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-card">
        <div className="relative flex-1 min-w-[200px]">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by title, retailer, city, or share code"
            className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          aria-label="Filter by status"
          className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-700"
        >
          <option value="all">All Statuses</option>
          {Object.values(POOL_STATUSES).map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </div>

      {loading ? (
        <p className="py-12 text-center text-sm text-slate-500">Loading splits…</p>
      ) : pools.length === 0 ? (
        <EmptyState
          icon={Layers}
          title="No splits found"
          description="Active and pending customer splits will appear here for moderation."
        />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-card">
          <table className="min-w-full divide-y divide-slate-100 text-sm">
            <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Split</th>
                <th className="px-4 py-3">Creator</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Slots</th>
                <th className="px-4 py-3 text-right">Est. Value</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {pools.map((pool) => (
                <tr key={pool._id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <CategoryBadge category={pool.categorySlug} />
                      <span className="font-mono text-[11px] text-slate-500">{pool.shareCode}</span>
                    </div>
                    <p className="mt-1 font-semibold text-slate-900">{pool.title}</p>
                    <p className="text-xs text-slate-500">
                      {pool.retailer} • {pool.city}
                    </p>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600">
                    <p className="font-semibold text-slate-800">{pool.creator?.name || 'Customer'}</p>
                    <p>{pool.creator?.email || '—'}</p>
                  </td>
                  <td className="px-4 py-3">
                    <StatusPill tone={STATUS_TONES[pool.status] || 'neutral'}>
                      {pool.status}
                    </StatusPill>
                  </td>
                  <td className="px-4 py-3 text-right font-medium tabular-nums text-slate-700">
                    {pool.currentParticipants}/{pool.maxParticipants}
                  </td>
                  <td className="px-4 py-3 text-right font-medium tabular-nums text-slate-800">
                    {formatINR(pool.estimatedOriginalTotalPaise || 0)}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-end gap-2">
                      <Link
                        to={`/pools/${pool.shareCode || pool._id}`}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                      >
                        <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                        View
                      </Link>
                      <button
                        type="button"
                        disabled={busyId === pool._id}
                        onClick={() => handleRemove(pool)}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        {busyId === pool._id ? 'Removing…' : 'Remove'}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
