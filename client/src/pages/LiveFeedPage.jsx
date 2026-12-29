import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Radio, Plus, Calculator, Shield } from 'lucide-react';
import { USER_ROLES, rupeesToPaise } from '@cobuy/shared';
import { useAppDispatch, useAppSelector } from '../app/hooks.js';
import { fetchLivePools } from '../features/pools/poolSlice.js';
import { FilterToolbar } from '../components/feed/FilterToolbar.jsx';
import { PoolCard } from '../components/feed/PoolCard.jsx';
import { EmptyState } from '../components/ui/EmptyState.jsx';
import { StatusPill } from '../components/ui/StatusPill.jsx';

export function LiveFeedPage() {
  const dispatch = useAppDispatch();
  const ui = useAppSelector((state) => state.ui);
  const { livePools, status } = useAppSelector((state) => state.pools);
  const user = useAppSelector((state) => state.auth.user);
  const isAdmin = user && [USER_ROLES.ADMIN, USER_ROLES.SUPER_ADMIN].includes(user.role);

  useEffect(() => {
    const params = {
      category: ui.selectedCategory !== 'all' ? ui.selectedCategory : undefined,
      city: ui.location !== 'All Locations' ? ui.location : undefined,
      q: ui.searchQuery.trim() || undefined,
      offerType: ui.offerType !== 'all' ? ui.offerType : undefined,
      maxBudgetPaise:
        ui.maxBudgetRupees !== '' && Number(ui.maxBudgetRupees) >= 0
          ? rupeesToPaise(Number(ui.maxBudgetRupees))
          : undefined,
      verifiedOnly: ui.verifiedOnly ? 'true' : undefined,
      availableSlotsOnly: ui.availableSlotsOnly ? 'true' : undefined,
      sort: ui.sortBy,
    };
    dispatch(fetchLivePools(params));
  }, [
    dispatch,
    ui.selectedCategory,
    ui.location,
    ui.searchQuery,
    ui.offerType,
    ui.maxBudgetRupees,
    ui.verifiedOnly,
    ui.availableSlotsOnly,
    ui.sortBy,
  ]);

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <StatusPill tone="info">Backend Search • Pagination • Sorting</StatusPill>
          <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-slate-900">Live Feed</h1>
          <p className="mt-1 text-sm text-slate-600">
            Showing <span className="font-semibold text-slate-800">{ui.selectedCategory}</span> in{' '}
            <span className="font-semibold text-slate-800">{ui.location}</span>
          </p>
        </div>
        {isAdmin ? (
          <Link
            to="/admin/splits"
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-slate-800"
          >
            <Shield className="h-4 w-4" aria-hidden="true" />
            Manage Splits
          </Link>
        ) : (
          <Link
            to="/post-split"
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:from-indigo-700 hover:to-purple-700"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Post Split
          </Link>
        )}
      </div>

      <FilterToolbar />

      {status === 'loading' ? (
        <p className="py-12 text-center text-sm text-slate-500">Loading active splits…</p>
      ) : livePools.length === 0 ? (
        <EmptyState
          icon={Radio}
          title="No active splits match your filters"
          description="No fabricated listings are shown. Try adjusting your filters or post a new split to find partners nearby."
          action={
            <>
              {!isAdmin ? (
                <Link
                  to="/post-split"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Post Split
                </Link>
              ) : null}
              <Link
                to="/calculator"
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Calculator className="h-4 w-4" aria-hidden="true" />
                Deal Calculator
              </Link>
            </>
          }
        />
      ) : (
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {livePools.map((pool) => (
            <PoolCard key={pool._id} pool={pool} />
          ))}
        </div>
      )}
    </div>
  );
}
