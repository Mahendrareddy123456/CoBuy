import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, XCircle, Tag } from 'lucide-react';
import { CATEGORY_SLUGS, OFFER_TYPES, OFFER_VERIFICATION_STATUSES } from '@cobuy/shared';
import { useAppDispatch, useAppSelector } from '../app/hooks.js';
import {
  createOfferAction,
  fetchAdminOffers,
  verifyOfferAction,
} from '../features/offers/offerSlice.js';
import { StatusPill } from '../components/ui/StatusPill.jsx';
import { CategoryBadge } from '../components/ui/CategoryBadge.jsx';

export function AdminOffersPage() {
  const dispatch = useAppDispatch();
  const { items: offers, status, error } = useAppSelector((state) => state.offers);
  const [filterStatus, setFilterStatus] = useState('all');
  const [form, setForm] = useState({
    title: '',
    offerType: OFFER_TYPES.ONE_PLUS_ONE,
    categorySlug: CATEGORY_SLUGS.EYEWEAR,
    retailer: '',
    city: 'Hyderabad',
    discountPercent: '0',
    minParticipants: '2',
    maxParticipants: '2',
    validUntilDays: '14',
  });
  const [feedback, setFeedback] = useState('');

  useEffect(() => {
    dispatch(fetchAdminOffers({ verificationStatus: filterStatus }));
  }, [dispatch, filterStatus]);

  const handleCreate = async (e) => {
    e.preventDefault();
    setFeedback('');
    const days = Math.max(1, Number.parseInt(form.validUntilDays, 10) || 7);
    const result = await dispatch(
      createOfferAction({
        title: form.title,
        offerType: form.offerType,
        categorySlug: form.categorySlug,
        retailer: form.retailer,
        city: form.city,
        discountPercent: Number(form.discountPercent) || 0,
        minParticipants: Number(form.minParticipants) || 2,
        maxParticipants: Number(form.maxParticipants) || 2,
        validFrom: new Date().toISOString(),
        validUntil: new Date(Date.now() + days * 86_400_000).toISOString(),
      })
    );
    if (createOfferAction.fulfilled.match(result)) {
      setFeedback('Offer created in PENDING_REVIEW status. Verify it below to make it live.');
      setForm({ ...form, title: '', retailer: '' });
    }
  };

  const handleVerify = async (id, nextStatus) => {
    await dispatch(verifyOfferAction({ id, status: nextStatus }));
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-10 sm:px-6 lg:px-8">
      <div>
        <Link
          to="/admin"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-indigo-600 hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to Admin Console
        </Link>
        <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-slate-900">
          Offer Management & Verification
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Every offer enters <code>PENDING_REVIEW</code> and requires explicit admin verification
          before appearing publicly.
        </p>
      </div>

      {/* Create Offer Form */}
      <form
        onSubmit={handleCreate}
        className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-card"
      >
        <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
          <Tag className="h-4 w-4 text-indigo-600" aria-hidden="true" />
          Create Promotional Offer
        </h2>
        {feedback ? (
          <p className="rounded-xl bg-emerald-50 px-3.5 py-2 text-sm text-emerald-800">{feedback}</p>
        ) : null}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <input
            type="text"
            required
            placeholder="Offer title (e.g. Lenskart 1+1 Gold)"
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm sm:col-span-2"
          />
          <select
            value={form.offerType}
            onChange={(e) => setForm({ ...form, offerType: e.target.value })}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
          >
            {Object.values(OFFER_TYPES).map((type) => (
              <option key={type} value={type}>
                {type}
              </option>
            ))}
          </select>
          <select
            value={form.categorySlug}
            onChange={(e) => setForm({ ...form, categorySlug: e.target.value })}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
          >
            <option value={CATEGORY_SLUGS.EYEWEAR}>Eyewear</option>
            <option value={CATEGORY_SLUGS.FASHION}>Fashion</option>
            <option value={CATEGORY_SLUGS.MOVIES}>Movies</option>
            <option value={CATEGORY_SLUGS.OTHERS}>Others</option>
          </select>
          <input
            type="text"
            required
            placeholder="Retailer / Cinema"
            value={form.retailer}
            onChange={(e) => setForm({ ...form, retailer: e.target.value })}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
          />
          <input
            type="text"
            placeholder="City"
            value={form.city}
            onChange={(e) => setForm({ ...form, city: e.target.value })}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
          />
        </div>
        <button
          type="submit"
          className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
        >
          Add Offer (Pending Review)
        </button>
      </form>

      {/* Filter & Verification Queue */}
      <div className="flex flex-wrap items-center gap-2">
        {['all', 'PENDING_REVIEW', 'VERIFIED', 'REJECTED'].map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setFilterStatus(s)}
            className={`rounded-full px-3.5 py-1.5 text-xs font-semibold ${
              filterStatus === s
                ? 'bg-slate-900 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            {s === 'all' ? 'All Offers' : s}
          </button>
        ))}
      </div>

      {error ? <p className="text-sm text-rose-700">{error}</p> : null}

      {status === 'loading' ? (
        <p className="text-sm text-slate-500">Loading offers…</p>
      ) : offers.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 p-8 text-center text-sm text-slate-600">
          No offers found for this filter.
        </p>
      ) : (
        <div className="space-y-3">
          {offers.map((offer) => (
            <article
              key={offer._id}
              className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-card"
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <CategoryBadge slug={offer.categorySlug} />
                  <StatusPill tone="info">{offer.offerType}</StatusPill>
                  <StatusPill
                    tone={
                      offer.verificationStatus === OFFER_VERIFICATION_STATUSES.VERIFIED
                        ? 'success'
                        : offer.verificationStatus === OFFER_VERIFICATION_STATUSES.REJECTED
                        ? 'neutral'
                        : 'warning'
                    }
                  >
                    {offer.verificationStatus}
                  </StatusPill>
                </div>
                <h3 className="text-base font-bold text-slate-900">{offer.title}</h3>
                <p className="text-xs text-slate-500">
                  {offer.retailer} {offer.city ? `• ${offer.city}` : ''}
                </p>
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => handleVerify(offer._id, OFFER_VERIFICATION_STATUSES.VERIFIED)}
                  className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Verify
                </button>
                <button
                  type="button"
                  onClick={() => handleVerify(offer._id, OFFER_VERIFICATION_STATUSES.REJECTED)}
                  className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                >
                  <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                  Reject
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
