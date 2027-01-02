import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, Calculator, Lock, Info, Shield } from 'lucide-react';
import { CATEGORY_SLUGS, OFFER_TYPES, USER_ROLES, rupeesToPaise } from '@cobuy/shared';
import { useAppSelector } from '../app/hooks.js';
import { apiClient } from '../services/api.js';
import { POPULAR_LOCATIONS } from '../config/categories.js';
import { EmptyState } from '../components/ui/EmptyState.jsx';

export function PostSplitPage() {
  const user = useAppSelector((state) => state.auth.user);
  const navigate = useNavigate();

  const [reqForm, setReqForm] = useState({
    title: '',
    description: '',
    categorySlug: CATEGORY_SLUGS.EYEWEAR,
    retailer: '',
    brand: '',
    mallOrVenue: '',
    city: 'Hyderabad',
    offerType: OFFER_TYPES.ONE_PLUS_ONE,
    discountPercent: '0',
    itemTitle: '',
    itemPriceRupees: '',
    minParticipants: '2',
    maxParticipants: '2',
    expiresAt: '',
    // Category-specific
    frameShape: 'Rectangle',
    lensType: '',
    fashionType: 'mens_clothing',
    size: 'M',
    color: 'Black',
    movieTitle: '',
    theaterName: '',
    showDate: '',
    showTime: '19:30',
    seatCategory: 'Gold',
  });

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  if (!user) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-12">
        <EmptyState
          icon={Lock}
          title="Sign in to Post a Split"
          description="Creating a collaborative split requirement requires an authenticated customer session."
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

  if ([USER_ROLES.ADMIN, USER_ROLES.SUPER_ADMIN].includes(user.role)) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-12">
        <EmptyState
          icon={Shield}
          title="Customer accounts only"
          description="Administrators can only view and remove splits from the Admin Console. Sign in with a customer account to post a new split."
          action={
            <Link
              to="/admin/splits"
              className="rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-800"
            >
              Manage Splits
            </Link>
          }
        />
      </div>
    );
  }

  const handleRequirementSubmit = async (e) => {
    e.preventDefault();
    setError('');
    const priceNum = Number(reqForm.itemPriceRupees);
    if (!Number.isFinite(priceNum) || priceNum <= 0) {
      setError('Enter a valid positive price in rupees.');
      return;
    }

    const payload = {
      title: reqForm.title.trim(),
      description: reqForm.description.trim(),
      categorySlug: reqForm.categorySlug,
      retailer: reqForm.retailer.trim(),
      brand: reqForm.brand.trim(),
      mallOrVenue: reqForm.mallOrVenue.trim(),
      city: reqForm.city,
      offerType: reqForm.offerType,
      discountPercent: Number(reqForm.discountPercent) || 0,
      itemTitle: reqForm.itemTitle.trim(),
      itemPricePaise: rupeesToPaise(priceNum),
      quantity: 1,
      minParticipants: Number(reqForm.minParticipants) || 2,
      maxParticipants: Number(reqForm.maxParticipants) || 2,
      expiresAt: new Date(reqForm.expiresAt).toISOString(),
    };

    if (reqForm.categorySlug === CATEGORY_SLUGS.EYEWEAR) {
      payload.eyewearDetails = {
        productType: 'eyeglasses',
        frameShape: reqForm.frameShape.trim() || 'Standard',
        lensType: reqForm.lensType.trim(),
        onePlusOneEligible: true,
      };
    } else if (reqForm.categorySlug === CATEGORY_SLUGS.FASHION) {
      payload.fashionDetails = {
        productType: reqForm.fashionType,
        size: reqForm.size.trim() || 'M',
        color: reqForm.color.trim() || 'Black',
      };
    } else if (reqForm.categorySlug === CATEGORY_SLUGS.MOVIES) {
      payload.movieDetails = {
        movieTitle: reqForm.movieTitle.trim() || reqForm.itemTitle.trim(),
        cinemaChain: reqForm.retailer.trim(),
        theaterName: reqForm.theaterName.trim() || reqForm.mallOrVenue.trim() || 'Main Screen',
        showDate: new Date(reqForm.showDate).toISOString(),
        showTime: reqForm.showTime,
        seatCategory: reqForm.seatCategory.trim() || 'Regular',
        bogoEligible: true,
      };
    }

    setSubmitting(true);
    try {
      const res = await apiClient.post('/pools/requirement', payload);
      const created = res.data.data.pool;
      navigate(`/pools/${created.shareCode || created._id}`);
    } catch (err) {
      setError(err.message || 'Unable to post your requirement');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-10 sm:px-6 lg:px-8">
      <div>
        <h1 className="text-3xl font-extrabold tracking-tight text-slate-900">Post a Split</h1>
        <p className="mt-1 text-sm text-slate-600">
          Post your own shopping or movie-ticket requirement directly to find partners nearby.
        </p>
      </div>

      {error ? (
        <div role="alert" className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          {error}
        </div>
      ) : null}

      <form
        onSubmit={handleRequirementSubmit}
        className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-card"
      >
        <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
          <span>
            Your requirement goes live immediately as a <strong>community post</strong> (offer
            marked <code>PENDING_REVIEW</code> until an admin verifies it).
          </span>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="req-category" className="block text-sm font-semibold text-slate-800">
              Category
            </label>
            <select
              id="req-category"
              value={reqForm.categorySlug}
              onChange={(e) => setReqForm({ ...reqForm, categorySlug: e.target.value })}
              className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm"
            >
              <option value={CATEGORY_SLUGS.EYEWEAR}>Eyewear</option>
              <option value={CATEGORY_SLUGS.FASHION}>Fashion</option>
              <option value={CATEGORY_SLUGS.MOVIES}>Movies</option>
              <option value={CATEGORY_SLUGS.OTHERS}>Others</option>
            </select>
          </div>
          <div>
            <label htmlFor="req-offer-type" className="block text-sm font-semibold text-slate-800">
              Offer Type
            </label>
            <select
              id="req-offer-type"
              value={reqForm.offerType}
              onChange={(e) => setReqForm({ ...reqForm, offerType: e.target.value })}
              className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm"
            >
              <option value={OFFER_TYPES.ONE_PLUS_ONE}>1+1 Offer</option>
              <option value={OFFER_TYPES.BUY_1_GET_1}>Buy 1 Get 1 (BOGO)</option>
              <option value={OFFER_TYPES.BUY_2_GET_1}>Buy 2 Get 1</option>
              <option value={OFFER_TYPES.PERCENTAGE_DISCOUNT}>Percentage Discount</option>
              <option value={OFFER_TYPES.FLAT_DISCOUNT}>Flat Discount</option>
              <option value={OFFER_TYPES.THEATER_PROMO}>Theater Promo</option>
            </select>
          </div>
        </div>

        <div>
          <label htmlFor="req-title" className="block text-sm font-semibold text-slate-800">
            Split Headline
          </label>
          <input
            id="req-title"
            type="text"
            required
            value={reqForm.title}
            onChange={(e) => setReqForm({ ...reqForm, title: e.target.value })}
            placeholder="e.g. Need 1 partner for Lenskart 1+1 at Inorbit Mall"
            className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm"
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="req-retailer" className="block text-sm font-semibold text-slate-800">
              Store / Retailer / Cinema
            </label>
            <input
              id="req-retailer"
              type="text"
              required
              value={reqForm.retailer}
              onChange={(e) => setReqForm({ ...reqForm, retailer: e.target.value })}
              placeholder="e.g. Lenskart, Zara, PVR"
              className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm"
            />
          </div>
          <div>
            <label htmlFor="req-city" className="block text-sm font-semibold text-slate-800">
              City
            </label>
            <select
              id="req-city"
              value={reqForm.city}
              onChange={(e) => setReqForm({ ...reqForm, city: e.target.value })}
              className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm"
            >
              {POPULAR_LOCATIONS.filter((c) => c !== 'All Locations').map((city) => (
                <option key={city} value={city}>
                  {city}
                </option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="req-mall" className="block text-sm font-semibold text-slate-800">
              Mall / Theater / Area <span className="font-normal text-slate-400">(optional)</span>
            </label>
            <input
              id="req-mall"
              type="text"
              value={reqForm.mallOrVenue}
              onChange={(e) => setReqForm({ ...reqForm, mallOrVenue: e.target.value })}
              placeholder="e.g. Inorbit Mall, Madhapur"
              className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm"
            />
          </div>
        </div>

        {/* Your Item */}
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="sm:col-span-2">
            <label htmlFor="req-item-title" className="block text-sm font-semibold text-slate-800">
              Your Item / Ticket Name
            </label>
            <input
              id="req-item-title"
              type="text"
              required
              value={reqForm.itemTitle}
              onChange={(e) => setReqForm({ ...reqForm, itemTitle: e.target.value })}
              placeholder="e.g. Blue Cut Frame / Recliner Ticket"
              className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm"
            />
          </div>
          <div>
            <label htmlFor="req-price" className="block text-sm font-semibold text-slate-800">
              Your Price (₹)
            </label>
            <input
              id="req-price"
              type="number"
              min="1"
              step="0.01"
              required
              value={reqForm.itemPriceRupees}
              onChange={(e) => setReqForm({ ...reqForm, itemPriceRupees: e.target.value })}
              placeholder="2500"
              className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm tabular-nums"
            />
          </div>
        </div>

        {/* Category-Specific Quick Fields */}
        {reqForm.categorySlug === CATEGORY_SLUGS.EYEWEAR ? (
          <div className="grid gap-3 rounded-2xl border border-indigo-100 bg-indigo-50/40 p-4 sm:grid-cols-2">
            <input
              type="text"
              required
              placeholder="Frame shape (e.g. Rectangle)"
              aria-label="Frame shape"
              value={reqForm.frameShape}
              onChange={(e) => setReqForm({ ...reqForm, frameShape: e.target.value })}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
            />
            <input
              type="text"
              placeholder="Lens type (e.g. Blue Cut)"
              aria-label="Lens type"
              value={reqForm.lensType}
              onChange={(e) => setReqForm({ ...reqForm, lensType: e.target.value })}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
            />
          </div>
        ) : null}

        {reqForm.categorySlug === CATEGORY_SLUGS.FASHION ? (
          <div className="grid gap-3 rounded-2xl border border-fuchsia-100 bg-fuchsia-50/40 p-4 sm:grid-cols-3">
            <select
              value={reqForm.fashionType}
              onChange={(e) => setReqForm({ ...reqForm, fashionType: e.target.value })}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
            >
              <option value="mens_clothing">Men's Clothing</option>
              <option value="womens_clothing">Women's Clothing</option>
              <option value="shoes">Shoes</option>
              <option value="bags">Bags</option>
              <option value="accessories">Accessories</option>
            </select>
            <input
              type="text"
              required
              placeholder="Size (e.g. M, UK 9)"
              aria-label="Size"
              value={reqForm.size}
              onChange={(e) => setReqForm({ ...reqForm, size: e.target.value })}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
            />
            <input
              type="text"
              required
              placeholder="Color"
              aria-label="Color"
              value={reqForm.color}
              onChange={(e) => setReqForm({ ...reqForm, color: e.target.value })}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
            />
          </div>
        ) : null}

        {reqForm.categorySlug === CATEGORY_SLUGS.MOVIES ? (
          <div className="grid gap-3 rounded-2xl border border-sky-100 bg-sky-50/40 p-4 sm:grid-cols-2">
            <input
              type="text"
              required
              placeholder="Movie title"
              aria-label="Movie title"
              value={reqForm.movieTitle}
              onChange={(e) => setReqForm({ ...reqForm, movieTitle: e.target.value })}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
            />
            <input
              type="text"
              required
              placeholder="Theater / Screen"
              aria-label="Theater name"
              value={reqForm.theaterName}
              onChange={(e) => setReqForm({ ...reqForm, theaterName: e.target.value })}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
            />
            <input
              type="date"
              required
              aria-label="Show date"
              value={reqForm.showDate}
              onChange={(e) => setReqForm({ ...reqForm, showDate: e.target.value })}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="time"
                required
                aria-label="Show time"
                value={reqForm.showTime}
                onChange={(e) => setReqForm({ ...reqForm, showTime: e.target.value })}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
              />
              <input
                type="text"
                required
                placeholder="Seat category"
                aria-label="Seat category"
                value={reqForm.seatCategory}
                onChange={(e) => setReqForm({ ...reqForm, seatCategory: e.target.value })}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
              />
            </div>
          </div>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label htmlFor="req-min" className="block text-sm font-semibold text-slate-800">
              Min Participants
            </label>
            <input
              id="req-min"
              type="number"
              min="2"
              max="50"
              required
              value={reqForm.minParticipants}
              onChange={(e) => setReqForm({ ...reqForm, minParticipants: e.target.value })}
              className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="req-max" className="block text-sm font-semibold text-slate-800">
              Max Participants
            </label>
            <input
              id="req-max"
              type="number"
              min="2"
              max="50"
              required
              value={reqForm.maxParticipants}
              onChange={(e) => setReqForm({ ...reqForm, maxParticipants: e.target.value })}
              className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="req-exp" className="block text-sm font-semibold text-slate-800">
              Expires At
            </label>
            <input
              id="req-exp"
              type="datetime-local"
              required
              value={reqForm.expiresAt}
              onChange={(e) => setReqForm({ ...reqForm, expiresAt: e.target.value })}
              className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-3 pt-2">
          <button
            type="submit"
            disabled={submitting}
            className="rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 px-5 py-3 text-sm font-bold text-white shadow-sm hover:from-indigo-700 hover:to-purple-700 disabled:opacity-50"
          >
            {submitting ? 'Posting Requirement…' : 'Post Live Split Requirement'}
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
