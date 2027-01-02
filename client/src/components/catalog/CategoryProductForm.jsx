import { useState } from 'react';
import { CATEGORY_SLUGS, rupeesToPaise } from '@cobuy/shared';
import { POPULAR_LOCATIONS } from '../../config/categories.js';

/**
 * Reusable product creation form rendering dedicated validated fieldsets
 * per category (Eyewear, Fashion, Movies, and extensible future categories).
 */
export function CategoryProductForm({ onSubmit, submitting = false, categories = [] }) {
  const categoryOptions =
    categories.length > 0
      ? categories
      : [
          { slug: CATEGORY_SLUGS.EYEWEAR, name: 'Eyewear' },
          { slug: CATEGORY_SLUGS.FASHION, name: 'Fashion' },
          { slug: CATEGORY_SLUGS.MOVIES, name: 'Movies' },
          { slug: CATEGORY_SLUGS.OTHERS, name: 'Others' },
        ];

  const [categorySlug, setCategorySlug] = useState(CATEGORY_SLUGS.EYEWEAR);
  const [base, setBase] = useState({
    title: '',
    description: '',
    brand: '',
    retailer: '',
    mallOrVenue: '',
    city: 'Hyderabad',
    priceRupees: '',
    stockQuantity: '10',
  });

  const [eyewear, setEyewear] = useState({
    productType: 'eyeglasses',
    frameShape: '',
    frameMaterial: '',
    frameSize: 'Medium',
    lensType: '',
    lensPowerSupported: true,
    onePlusOneEligible: true,
  });

  const [fashion, setFashion] = useState({
    productType: 'mens_clothing',
    size: '',
    color: '',
    material: '',
    gender: 'unisex',
    sku: '',
  });

  const [movie, setMovie] = useState({
    movieTitle: '',
    cinemaChain: '',
    theaterName: '',
    screen: '',
    showDate: '',
    showTime: '',
    seatCategory: '',
    language: '',
    format: '2D',
    bogoEligible: true,
    bookingExpiresAt: '',
  });

  const [customNotes, setCustomNotes] = useState('');
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    const priceNum = Number(base.priceRupees);
    if (!Number.isFinite(priceNum) || priceNum < 0) {
      setError('Enter a valid non-negative price in rupees.');
      return;
    }

    const payload = {
      title: base.title.trim(),
      description: base.description.trim(),
      categorySlug,
      brand: base.brand.trim(),
      retailer: base.retailer.trim(),
      mallOrVenue: base.mallOrVenue.trim(),
      city: base.city.trim(),
      pricePaise: rupeesToPaise(priceNum),
      stockQuantity: Math.max(0, Number.parseInt(base.stockQuantity, 10) || 0),
    };

    if (categorySlug === CATEGORY_SLUGS.EYEWEAR) {
      payload.eyewearDetails = { ...eyewear };
    } else if (categorySlug === CATEGORY_SLUGS.FASHION) {
      payload.fashionDetails = { ...fashion };
    } else if (categorySlug === CATEGORY_SLUGS.MOVIES) {
      payload.movieDetails = {
        ...movie,
        showDate: new Date(movie.showDate).toISOString(),
        bookingExpiresAt: new Date(movie.bookingExpiresAt).toISOString(),
      };
    } else {
      payload.extensibleAttributes = customNotes ? { notes: customNotes } : {};
    }

    await onSubmit(payload);
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-card">
      {error ? (
        <p role="alert" className="rounded-xl bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
          {error}
        </p>
      ) : null}

      {/* Category Switcher */}
      <div>
        <label htmlFor="prod-category" className="block text-sm font-semibold text-slate-800">
          Category
        </label>
        <select
          id="prod-category"
          value={categorySlug}
          onChange={(e) => setCategorySlug(e.target.value)}
          className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-medium"
        >
          {categoryOptions.map((c) => (
            <option key={c.slug} value={c.slug}>
              {c.name}
            </option>
          ))}
        </select>
      </div>

      {/* Common Fields */}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label htmlFor="prod-title" className="block text-sm font-semibold text-slate-800">
            Product / Ticket Title
          </label>
          <input
            id="prod-title"
            type="text"
            required
            value={base.title}
            onChange={(e) => setBase({ ...base, title: e.target.value })}
            className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm"
          />
        </div>
        <div>
          <label htmlFor="prod-brand" className="block text-sm font-semibold text-slate-800">
            Brand / Studio
          </label>
          <input
            id="prod-brand"
            type="text"
            required
            value={base.brand}
            onChange={(e) => setBase({ ...base, brand: e.target.value })}
            className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm"
          />
        </div>
        <div>
          <label htmlFor="prod-retailer" className="block text-sm font-semibold text-slate-800">
            Retailer / Cinema
          </label>
          <input
            id="prod-retailer"
            type="text"
            required
            value={base.retailer}
            onChange={(e) => setBase({ ...base, retailer: e.target.value })}
            className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm"
          />
        </div>
        <div>
          <label htmlFor="prod-mall" className="block text-sm font-semibold text-slate-800">
            Mall / Venue
          </label>
          <input
            id="prod-mall"
            type="text"
            value={base.mallOrVenue}
            onChange={(e) => setBase({ ...base, mallOrVenue: e.target.value })}
            className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm"
          />
        </div>
        <div>
          <label htmlFor="prod-city" className="block text-sm font-semibold text-slate-800">
            City
          </label>
          <select
            id="prod-city"
            value={base.city}
            onChange={(e) => setBase({ ...base, city: e.target.value })}
            className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm"
          >
            {POPULAR_LOCATIONS.filter((c) => c !== 'All Locations').map((city) => (
              <option key={city} value={city}>
                {city}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="prod-price" className="block text-sm font-semibold text-slate-800">
            Original Price (₹)
          </label>
          <input
            id="prod-price"
            type="number"
            min="0"
            step="0.01"
            required
            value={base.priceRupees}
            onChange={(e) => setBase({ ...base, priceRupees: e.target.value })}
            className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm tabular-nums"
          />
        </div>
        <div>
          <label htmlFor="prod-stock" className="block text-sm font-semibold text-slate-800">
            Available Stock / Tickets
          </label>
          <input
            id="prod-stock"
            type="number"
            min="0"
            required
            value={base.stockQuantity}
            onChange={(e) => setBase({ ...base, stockQuantity: e.target.value })}
            className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm tabular-nums"
          />
        </div>
      </div>

      {/* Category-Specific Fieldsets */}
      {categorySlug === CATEGORY_SLUGS.EYEWEAR ? (
        <fieldset className="space-y-4 rounded-2xl border border-indigo-100 bg-indigo-50/40 p-4">
          <legend className="px-2 text-xs font-bold uppercase tracking-wide text-indigo-700">
            Eyewear Specifications
          </legend>
          <div className="grid gap-3 sm:grid-cols-2">
            <select
              aria-label="Eyewear product type"
              value={eyewear.productType}
              onChange={(e) => setEyewear({ ...eyewear, productType: e.target.value })}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
            >
              <option value="eyeglasses">Eyeglasses</option>
              <option value="sunglasses">Sunglasses</option>
              <option value="computer_glasses">Computer Glasses</option>
              <option value="frames">Frames</option>
              <option value="lens">Lens Products</option>
            </select>
            <input
              type="text"
              required
              placeholder="Frame shape (e.g. Rectangle)"
              aria-label="Frame shape"
              value={eyewear.frameShape}
              onChange={(e) => setEyewear({ ...eyewear, frameShape: e.target.value })}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
            />
            <input
              type="text"
              placeholder="Frame material (e.g. Acetate)"
              aria-label="Frame material"
              value={eyewear.frameMaterial}
              onChange={(e) => setEyewear({ ...eyewear, frameMaterial: e.target.value })}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
            />
            <input
              type="text"
              placeholder="Lens type (e.g. Blue Cut)"
              aria-label="Lens type"
              value={eyewear.lensType}
              onChange={(e) => setEyewear({ ...eyewear, lensType: e.target.value })}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
            />
          </div>
          <label className="inline-flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={eyewear.onePlusOneEligible}
              onChange={(e) => setEyewear({ ...eyewear, onePlusOneEligible: e.target.checked })}
            />
            Eligible for 1+1 offer
          </label>
        </fieldset>
      ) : null}

      {categorySlug === CATEGORY_SLUGS.FASHION ? (
        <fieldset className="space-y-4 rounded-2xl border border-fuchsia-100 bg-fuchsia-50/40 p-4">
          <legend className="px-2 text-xs font-bold uppercase tracking-wide text-fuchsia-700">
            Fashion Variant Details
          </legend>
          <div className="grid gap-3 sm:grid-cols-2">
            <select
              aria-label="Fashion product type"
              value={fashion.productType}
              onChange={(e) => setFashion({ ...fashion, productType: e.target.value })}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
            >
              <option value="mens_clothing">Men's Clothing</option>
              <option value="womens_clothing">Women's Clothing</option>
              <option value="shoes">Shoes</option>
              <option value="bags">Bags</option>
              <option value="accessories">Accessories</option>
            </select>
            <select
              aria-label="Gender"
              value={fashion.gender}
              onChange={(e) => setFashion({ ...fashion, gender: e.target.value })}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
            >
              <option value="unisex">Unisex</option>
              <option value="men">Men</option>
              <option value="women">Women</option>
            </select>
            <input
              type="text"
              required
              placeholder="Size (e.g. M, L, UK 9)"
              aria-label="Size"
              value={fashion.size}
              onChange={(e) => setFashion({ ...fashion, size: e.target.value })}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
            />
            <input
              type="text"
              required
              placeholder="Color"
              aria-label="Color"
              value={fashion.color}
              onChange={(e) => setFashion({ ...fashion, color: e.target.value })}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
            />
            <input
              type="text"
              placeholder="SKU (optional)"
              aria-label="SKU"
              value={fashion.sku}
              onChange={(e) => setFashion({ ...fashion, sku: e.target.value })}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm sm:col-span-2"
            />
          </div>
        </fieldset>
      ) : null}

      {categorySlug === CATEGORY_SLUGS.MOVIES ? (
        <fieldset className="space-y-4 rounded-2xl border border-sky-100 bg-sky-50/40 p-4">
          <legend className="px-2 text-xs font-bold uppercase tracking-wide text-sky-700">
            Movie & Showtime Details
          </legend>
          <div className="grid gap-3 sm:grid-cols-2">
            <input
              type="text"
              required
              placeholder="Movie title"
              aria-label="Movie title"
              value={movie.movieTitle}
              onChange={(e) => setMovie({ ...movie, movieTitle: e.target.value })}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
            />
            <input
              type="text"
              required
              placeholder="Cinema chain (e.g. PVR)"
              aria-label="Cinema chain"
              value={movie.cinemaChain}
              onChange={(e) => setMovie({ ...movie, cinemaChain: e.target.value })}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
            />
            <input
              type="text"
              required
              placeholder="Theater / Screen name"
              aria-label="Theater name"
              value={movie.theaterName}
              onChange={(e) => setMovie({ ...movie, theaterName: e.target.value })}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
            />
            <input
              type="text"
              required
              placeholder="Seat category (e.g. Recliner)"
              aria-label="Seat category"
              value={movie.seatCategory}
              onChange={(e) => setMovie({ ...movie, seatCategory: e.target.value })}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
            />
            <input
              type="date"
              required
              aria-label="Show date"
              value={movie.showDate}
              onChange={(e) => setMovie({ ...movie, showDate: e.target.value })}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
            />
            <input
              type="time"
              required
              aria-label="Show time"
              value={movie.showTime}
              onChange={(e) => setMovie({ ...movie, showTime: e.target.value })}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
            />
            <div className="sm:col-span-2">
              <label htmlFor="booking-exp" className="block text-xs font-semibold text-slate-600">
                Booking expiration
              </label>
              <input
                id="booking-exp"
                type="datetime-local"
                required
                value={movie.bookingExpiresAt}
                onChange={(e) => setMovie({ ...movie, bookingExpiresAt: e.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
              />
            </div>
          </div>
          <label className="inline-flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={movie.bogoEligible}
              onChange={(e) => setMovie({ ...movie, bogoEligible: e.target.checked })}
            />
            BOGO ticket eligible
          </label>
        </fieldset>
      ) : null}

      {![CATEGORY_SLUGS.EYEWEAR, CATEGORY_SLUGS.FASHION, CATEGORY_SLUGS.MOVIES].includes(
        categorySlug
      ) ? (
        <fieldset className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
          <legend className="px-2 text-xs font-bold uppercase tracking-wide text-slate-600">
            Extensible Category Notes
          </legend>
          <textarea
            rows={3}
            value={customNotes}
            onChange={(e) => setCustomNotes(e.target.value)}
            placeholder="Category-specific metadata for future categories..."
            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
          />
        </fieldset>
      ) : null}

      <button
        type="submit"
        disabled={submitting}
        className="w-full rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 px-5 py-3 text-sm font-bold text-white shadow-sm hover:from-indigo-700 hover:to-purple-700 disabled:opacity-60"
      >
        {submitting ? 'Saving Product…' : 'Save Catalog Product'}
      </button>
    </form>
  );
}
