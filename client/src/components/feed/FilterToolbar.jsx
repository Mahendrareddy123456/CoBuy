import { Search, SlidersHorizontal, RotateCcw, ShieldCheck } from 'lucide-react';
import { useAppDispatch, useAppSelector } from '../../app/hooks.js';
import {
  setCategory,
  setSearchQuery,
  setLocation,
  setOfferType,
  setMaxBudgetRupees,
  setVerifiedOnly,
  setAvailableSlotsOnly,
  setSortBy,
  resetFilters,
} from '../../features/ui/uiSlice.js';
import {
  CATEGORY_TABS,
  OFFER_TYPE_OPTIONS,
  POPULAR_LOCATIONS,
} from '../../config/categories.js';

export function FilterToolbar({ showCategoryTabs = true }) {
  const dispatch = useAppDispatch();
  const ui = useAppSelector((state) => state.ui);

  return (
    <section
      aria-label="Category tabs and split filters"
      className="rounded-2xl border border-slate-200 bg-white p-4 shadow-card sm:p-5"
    >
      {showCategoryTabs ? (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex flex-wrap gap-2" role="tablist" aria-label="Categories">
            {CATEGORY_TABS.map((tab) => {
              const active = ui.selectedCategory === tab.slug;
              return (
                <button
                  key={tab.slug}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => dispatch(setCategory(tab.slug))}
                  className={`rounded-full px-4 py-1.5 text-sm font-semibold transition ${
                    active
                      ? 'bg-gradient-to-r from-indigo-600 to-purple-600 text-white shadow-sm'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
          <button
            type="button"
            onClick={() => dispatch(resetFilters())}
            className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 hover:text-slate-900"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Reset Filters
          </button>
        </div>
      ) : null}

      <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-12">
        <div className="relative lg:col-span-4">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={ui.searchQuery}
            onChange={(e) => dispatch(setSearchQuery(e.target.value))}
            placeholder="Search product, brand, mall, or person..."
            aria-label="Search pools"
            className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-9 pr-3 text-sm text-slate-900 outline-none transition focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-100"
          />
        </div>

        <div className="lg:col-span-2">
          <select
            value={ui.location}
            onChange={(e) => dispatch(setLocation(e.target.value))}
            aria-label="Filter by location"
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-700 outline-none focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-100"
          >
            {POPULAR_LOCATIONS.map((city) => (
              <option key={city} value={city}>
                {city}
              </option>
            ))}
          </select>
        </div>

        <div className="lg:col-span-2">
          <select
            value={ui.offerType}
            onChange={(e) => dispatch(setOfferType(e.target.value))}
            aria-label="Filter by offer type"
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-700 outline-none focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-100"
          >
            {OFFER_TYPE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div className="lg:col-span-2">
          <input
            type="number"
            min="0"
            value={ui.maxBudgetRupees}
            onChange={(e) => dispatch(setMaxBudgetRupees(e.target.value))}
            placeholder="Max budget (₹)"
            aria-label="Maximum budget in rupees"
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-700 outline-none focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-100"
          />
        </div>

        <div className="lg:col-span-2">
          <select
            value={ui.sortBy}
            onChange={(e) => dispatch(setSortBy(e.target.value))}
            aria-label="Sort pools"
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-700 outline-none focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-100"
          >
            <option value="expiring_soon">Expiring soon</option>
            <option value="newest">Newest first</option>
            <option value="highest_savings">Highest savings</option>
            <option value="lowest_contribution">Lowest share</option>
          </select>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-4 text-xs text-slate-600">
        <span className="inline-flex items-center gap-1 font-medium text-slate-500">
          <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
          Quick filters:
        </span>
        <label className="inline-flex cursor-pointer items-center gap-1.5 font-medium">
          <input
            type="checkbox"
            checked={ui.verifiedOnly}
            onChange={(e) => dispatch(setVerifiedOnly(e.target.checked))}
            className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
          />
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
          Verified offer-holders only
        </label>
        <label className="inline-flex cursor-pointer items-center gap-1.5 font-medium">
          <input
            type="checkbox"
            checked={ui.availableSlotsOnly}
            onChange={(e) => dispatch(setAvailableSlotsOnly(e.target.checked))}
            className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
          />
          Available slots only
        </label>
      </div>
    </section>
  );
}
