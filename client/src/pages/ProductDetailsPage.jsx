import { useEffect } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Calculator, MapPin, Store } from 'lucide-react';
import { formatINR } from '@cobuy/shared';
import { useAppDispatch, useAppSelector } from '../app/hooks.js';
import { clearSelectedProduct, fetchProductDetail } from '../features/catalog/catalogSlice.js';
import { CategoryBadge } from '../components/ui/CategoryBadge.jsx';
import { StatusPill } from '../components/ui/StatusPill.jsx';

export function ProductDetailsPage() {
  const { idOrSlug } = useParams();
  const dispatch = useAppDispatch();
  const { selectedProduct: product, detailStatus, error } = useAppSelector(
    (state) => state.catalog
  );

  useEffect(() => {
    dispatch(fetchProductDetail(idOrSlug));
    return () => dispatch(clearSelectedProduct());
  }, [dispatch, idOrSlug]);

  if (detailStatus === 'loading' || detailStatus === 'idle') {
    return <p className="py-20 text-center text-sm text-slate-500">Loading product…</p>;
  }

  if (!product || detailStatus === 'failed') {
    return (
      <div className="mx-auto max-w-lg px-4 py-20 text-center">
        <h1 className="text-2xl font-bold text-slate-900">Product not found</h1>
        <p className="mt-2 text-sm text-slate-600">{error}</p>
        <Link
          to="/"
          className="mt-6 inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Return Home
        </Link>
      </div>
    );
  }

  const specs = product.eyewearDetails || product.fashionDetails || product.movieDetails || null;

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-10 sm:px-6 lg:px-8">
      <Link
        to={`/categories/${product.categorySlug}`}
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-indigo-600 hover:underline"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Back to {product.categorySlug}
      </Link>

      <div className="rounded-3xl border border-slate-200 bg-white p-8 shadow-card">
        <div className="flex flex-wrap items-center gap-2">
          <CategoryBadge slug={product.categorySlug} />
          <StatusPill tone={product.stockQuantity > 0 ? 'success' : 'warning'}>
            {product.stockQuantity > 0 ? `${product.stockQuantity} available` : 'Out of stock'}
          </StatusPill>
        </div>

        <h1 className="mt-4 text-3xl font-extrabold tracking-tight text-slate-900">
          {product.title}
        </h1>
        <div className="mt-2 flex flex-wrap gap-4 text-sm text-slate-600">
          <span className="inline-flex items-center gap-1">
            <Store className="h-4 w-4 text-slate-400" aria-hidden="true" />
            {product.brand} • {product.retailer}
          </span>
          <span className="inline-flex items-center gap-1">
            <MapPin className="h-4 w-4 text-slate-400" aria-hidden="true" />
            {product.mallOrVenue ? `${product.mallOrVenue}, ` : ''}
            {product.city}
          </span>
        </div>

        <p className="mt-6 text-3xl font-extrabold tabular-nums text-indigo-700">
          {formatINR(product.pricePaise, { showPaise: true })}
        </p>

        {product.description ? (
          <p className="mt-4 text-sm leading-relaxed text-slate-600">{product.description}</p>
        ) : null}

        {specs ? (
          <div className="mt-6 rounded-2xl border border-slate-100 bg-slate-50 p-5">
            <h2 className="text-sm font-bold text-slate-900">Category-Specific Specifications</h2>
            <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
              {Object.entries(specs).map(([key, value]) => (
                <div key={key} className="flex justify-between gap-2 border-b border-slate-200/70 pb-1.5">
                  <dt className="font-medium capitalize text-slate-500">
                    {key.replace(/([A-Z])/g, ' $1')}
                  </dt>
                  <dd className="font-semibold text-slate-800">{String(value)}</dd>
                </div>
              ))}
            </dl>
          </div>
        ) : null}

        <div className="mt-8 flex flex-wrap gap-3">
          <Link
            to="/calculator"
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-3 text-sm font-bold text-white hover:bg-indigo-700"
          >
            <Calculator className="h-4 w-4" aria-hidden="true" />
            Estimate Split
          </Link>
          <Link
            to="/post-split"
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-5 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Post Split (Phase 5)
          </Link>
        </div>
      </div>
    </div>
  );
}
