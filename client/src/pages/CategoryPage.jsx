import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Search, Package, ArrowRight } from 'lucide-react';
import { formatINR } from '@cobuy/shared';
import { useAppDispatch, useAppSelector } from '../app/hooks.js';
import { fetchProducts } from '../features/catalog/catalogSlice.js';
import { CategoryBadge } from '../components/ui/CategoryBadge.jsx';
import { EmptyState } from '../components/ui/EmptyState.jsx';

export function CategoryPage() {
  const { slug } = useParams();
  const dispatch = useAppDispatch();
  const { products, pagination, status } = useAppSelector((state) => state.catalog);

  const [query, setQuery] = useState('');
  const [sort, setSort] = useState('newest');
  const [page, setPage] = useState(1);

  useEffect(() => {
    dispatch(fetchProducts({ category: slug, q: query || undefined, sort, page, limit: 12 }));
  }, [dispatch, slug, query, sort, page]);

  const title = slug ? slug.charAt(0).toUpperCase() + slug.slice(1) : 'Catalog';

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <CategoryBadge slug={slug} />
          <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-slate-900">
            {title} Catalog
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Browse verified {title.toLowerCase()} items eligible for collaborative offer splitting.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={query}
              onChange={(e) => {
                setPage(1);
                setQuery(e.target.value);
              }}
              placeholder="Search title, brand, mall..."
              className="rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm outline-none focus:border-indigo-500 focus:bg-white"
            />
          </div>
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value)}
            aria-label="Sort products"
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
          >
            <option value="newest">Newest</option>
            <option value="price_asc">Price: Low to High</option>
            <option value="price_desc">Price: High to Low</option>
          </select>
        </div>
      </div>

      {status === 'loading' ? (
        <p className="py-12 text-center text-sm text-slate-500">Loading catalog…</p>
      ) : products.length === 0 ? (
        <EmptyState
          icon={Package}
          title={`No ${title.toLowerCase()} products published yet`}
          description="Admins can add category-validated products from the Admin Catalog Console once MongoDB Atlas is connected."
          action={
            <Link
              to="/calculator"
              className="rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
            >
              Open Deal Calculator
            </Link>
          }
        />
      ) : (
        <>
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {products.map((product) => (
              <article
                key={product._id}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-card transition hover:-translate-y-0.5 hover:shadow-card-hover"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <CategoryBadge slug={product.categorySlug} />
                    <span className="text-xs font-medium text-slate-500">{product.city}</span>
                  </div>
                  <h2 className="mt-3 text-lg font-bold text-slate-900">{product.title}</h2>
                  <p className="mt-1 text-xs font-medium text-slate-500">
                    {product.brand} • {product.retailer}
                    {product.mallOrVenue ? ` • ${product.mallOrVenue}` : ''}
                  </p>
                </div>

                <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-4">
                  <div>
                    <p className="text-[11px] uppercase tracking-wide text-slate-400">Original</p>
                    <p className="text-lg font-extrabold tabular-nums text-slate-900">
                      {formatINR(product.pricePaise, { showPaise: true })}
                    </p>
                  </div>
                  <Link
                    to={`/products/${product.slug || product._id}`}
                    className="inline-flex items-center gap-1 rounded-xl bg-indigo-50 px-3.5 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                  >
                    Details
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>
              </article>
            ))}
          </div>

          {pagination.totalPages > 1 ? (
            <div className="flex items-center justify-center gap-3 pt-4">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm disabled:opacity-40"
              >
                Previous
              </button>
              <span className="text-sm text-slate-600">
                Page {pagination.page} of {pagination.totalPages}
              </span>
              <button
                type="button"
                disabled={page >= pagination.totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm disabled:opacity-40"
              >
                Next
              </button>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
