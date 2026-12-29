import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, Calculator, Lock } from 'lucide-react';
import { formatINR } from '@cobuy/shared';
import { useAppSelector } from '../app/hooks.js';
import { apiClient } from '../services/api.js';
import { EmptyState } from '../components/ui/EmptyState.jsx';

export function PostSplitPage() {
  const user = useAppSelector((state) => state.auth.user);
  const navigate = useNavigate();

  const [offers, setOffers] = useState([]);
  const [products, setProducts] = useState([]);
  const [form, setForm] = useState({
    title: '',
    description: '',
    offerId: '',
    productId: '',
    minParticipants: '2',
    maxParticipants: '2',
    expiresAt: '',
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    apiClient
      .get('/offers', { params: { limit: 50 } })
      .then((res) => {
        const list = res.data.data.offers || [];
        setOffers(list);
        if (list.length > 0) setForm((prev) => ({ ...prev, offerId: list[0]._id }));
      })
      .catch(() => {});
  }, []);

  const selectedOffer = offers.find((o) => o._id === form.offerId);

  useEffect(() => {
    if (!selectedOffer?.categorySlug) return;
    apiClient
      .get('/products', { params: { category: selectedOffer.categorySlug, limit: 50 } })
      .then((res) => {
        const list = res.data.data.products || [];
        setProducts(list);
        if (list.length > 0) setForm((prev) => ({ ...prev, productId: list[0]._id }));
      })
      .catch(() => {});
  }, [selectedOffer?.categorySlug]);

  if (!user) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-12">
        <EmptyState
          icon={Lock}
          title="Sign in to Post a Split"
          description="Creating a collaborative pool requires a verified customer session."
          action={
            <Link
              to="/login"
              className="rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
            >
              Sign In
            </Link>
          }
        />
      </div>
    );
  }

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await apiClient.post('/pools', {
        title: form.title,
        description: form.description,
        offerId: form.offerId,
        productId: form.productId,
        minParticipants: Number(form.minParticipants) || 2,
        maxParticipants: Number(form.maxParticipants) || 2,
        expiresAt: new Date(form.expiresAt).toISOString(),
      });
      const created = res.data.data.pool;
      navigate(`/pools/${created.shareCode || created._id}`);
    } catch (err) {
      setError(err.message || 'Unable to create pool');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-10 sm:px-6 lg:px-8">
      <div>
        <h1 className="text-3xl font-extrabold tracking-tight text-slate-900">Post a Split</h1>
        <p className="mt-1 text-sm text-slate-600">
          Choose a verified promotional offer and your eligible product/ticket. Pricing snapshots
          are calculated server-side in integer paise.
        </p>
      </div>

      {error ? (
        <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          {error}
        </div>
      ) : null}

      <form
        onSubmit={handleSubmit}
        className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-card"
      >
        <div>
          <label htmlFor="pool-title" className="block text-sm font-semibold text-slate-800">
            Split Title
          </label>
          <input
            id="pool-title"
            type="text"
            required
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
            placeholder="e.g. Lenskart 1+1 Blue-Cut Pair at Inorbit"
            className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm"
          />
        </div>

        <div>
          <label htmlFor="pool-offer" className="block text-sm font-semibold text-slate-800">
            Verified Offer
          </label>
          <select
            id="pool-offer"
            required
            value={form.offerId}
            onChange={(e) => setForm({ ...form, offerId: e.target.value })}
            className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm"
          >
            {offers.length === 0 ? (
              <option value="">No verified offers available yet</option>
            ) : (
              offers.map((offer) => (
                <option key={offer._id} value={offer._id}>
                  [{offer.categorySlug.toUpperCase()}] {offer.title} ({offer.offerType})
                </option>
              ))
            )}
          </select>
        </div>

        <div>
          <label htmlFor="pool-product" className="block text-sm font-semibold text-slate-800">
            Your Product / Ticket
          </label>
          <select
            id="pool-product"
            required
            value={form.productId}
            onChange={(e) => setForm({ ...form, productId: e.target.value })}
            className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm"
          >
            {products.length === 0 ? (
              <option value="">No matching category products found</option>
            ) : (
              products.map((prod) => (
                <option key={prod._id} value={prod._id}>
                  {prod.title} — {formatINR(prod.pricePaise)}
                </option>
              ))
            )}
          </select>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label htmlFor="pool-min" className="block text-sm font-semibold text-slate-800">
              Min Participants
            </label>
            <input
              id="pool-min"
              type="number"
              min="2"
              max="50"
              required
              value={form.minParticipants}
              onChange={(e) => setForm({ ...form, minParticipants: e.target.value })}
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="pool-max" className="block text-sm font-semibold text-slate-800">
              Max Participants
            </label>
            <input
              id="pool-max"
              type="number"
              min="2"
              max="50"
              required
              value={form.maxParticipants}
              onChange={(e) => setForm({ ...form, maxParticipants: e.target.value })}
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="pool-exp" className="block text-sm font-semibold text-slate-800">
              Expires At
            </label>
            <input
              id="pool-exp"
              type="datetime-local"
              required
              value={form.expiresAt}
              onChange={(e) => setForm({ ...form, expiresAt: e.target.value })}
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-3 pt-2">
          <button
            type="submit"
            disabled={submitting || !form.offerId || !form.productId}
            className="rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 px-5 py-3 text-sm font-bold text-white shadow-sm hover:from-indigo-700 hover:to-purple-700 disabled:opacity-50"
          >
            {submitting ? 'Creating Pool…' : 'Create Live Split'}
          </button>
          <Link
            to="/calculator"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-4 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Calculator className="h-4 w-4" aria-hidden="true" />
            Estimate First
          </Link>
        </div>
      </form>
    </div>
  );
}
