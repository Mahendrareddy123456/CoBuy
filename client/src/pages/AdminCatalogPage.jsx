import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, AlertCircle } from 'lucide-react';
import { useAppDispatch, useAppSelector } from '../app/hooks.js';
import { fetchCategories } from '../features/catalog/catalogSlice.js';
import { apiClient } from '../services/api.js';
import { CategoryProductForm } from '../components/catalog/CategoryProductForm.jsx';

export function AdminCatalogPage() {
  const dispatch = useAppDispatch();
  const categories = useAppSelector((state) => state.catalog.categories);
  const [submitting, setSubmitting] = useState(false);
  const [status, setStatus] = useState({ ok: '', err: '' });

  useEffect(() => {
    dispatch(fetchCategories());
  }, [dispatch]);

  const handleCreateProduct = async (payload) => {
    setSubmitting(true);
    setStatus({ ok: '', err: '' });
    try {
      const res = await apiClient.post('/products', payload);
      setStatus({
        ok: `Created product "${res.data.data.product.title}" (${res.data.data.product.categorySlug}).`,
        err: '',
      });
    } catch (err) {
      setStatus({ ok: '', err: err.message || 'Failed to create product' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-10 sm:px-6 lg:px-8">
      <div>
        <Link
          to="/admin"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-indigo-600 hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to Admin Console
        </Link>
        <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-slate-900">
          Catalog Management
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Create products using dedicated category-specific schemas stored in integer paise.
        </p>
      </div>

      {status.ok ? (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{status.ok}</span>
        </div>
      ) : null}
      {status.err ? (
        <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{status.err}</span>
        </div>
      ) : null}

      <CategoryProductForm
        categories={categories}
        onSubmit={handleCreateProduct}
        submitting={submitting}
      />
    </div>
  );
}
