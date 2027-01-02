import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Plus,
  Calculator,
  Radio,
  ShieldCheck,
  Shield,
  TrendingUp,
  Layers,
  ArrowRight,
  Sparkles,
  Glasses,
  Shirt,
  Film,
  Tag,
  Database,
} from 'lucide-react';
import { formatINR, CATEGORY_SLUGS, USER_ROLES } from '@cobuy/shared';
import { useAppDispatch, useAppSelector } from '../app/hooks.js';
import { fetchPlatformOverview } from '../features/platform/platformSlice.js';
import { setCategory } from '../features/ui/uiSlice.js';
import { apiClient } from '../services/api.js';
import { PRIMARY_CATEGORY_CARDS, FUTURE_CATEGORIES } from '../config/categories.js';
import { FilterToolbar } from '../components/feed/FilterToolbar.jsx';
import { PoolCard } from '../components/feed/PoolCard.jsx';
import { EmptyState } from '../components/ui/EmptyState.jsx';
import { StatusPill } from '../components/ui/StatusPill.jsx';

const CATEGORY_ICONS = {
  [CATEGORY_SLUGS.EYEWEAR]: Glasses,
  [CATEGORY_SLUGS.FASHION]: Shirt,
  [CATEGORY_SLUGS.MOVIES]: Film,
  [CATEGORY_SLUGS.OTHERS]: Tag,
};

export function HomePage() {
  const dispatch = useAppDispatch();
  const { status, databaseConnected, stats } = useAppSelector((state) => state.platform);
  const selectedCategory = useAppSelector((state) => state.ui.selectedCategory);
  const location = useAppSelector((state) => state.ui.location);
  const user = useAppSelector((state) => state.auth?.user || null);
  const isAdmin = user && [USER_ROLES.ADMIN, USER_ROLES.SUPER_ADMIN].includes(user.role);
  const [activePools, setActivePools] = useState([]);
  const [poolsLoading, setPoolsLoading] = useState(false);

  useEffect(() => {
    if (status === 'idle') {
      dispatch(fetchPlatformOverview());
    }
  }, [dispatch, status]);

  useEffect(() => {
    let active = true;
    setPoolsLoading(true);
    apiClient
      .get('/pools', {
        params: {
          category: selectedCategory !== 'all' ? selectedCategory : undefined,
          city: location !== 'All Locations' ? location : undefined,
          limit: 6,
        },
      })
      .then((res) => {
        if (active) setActivePools(res?.data?.data?.pools || []);
      })
      .catch(() => {
        if (active) setActivePools([]);
      })
      .finally(() => {
        if (active) setPoolsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedCategory, location]);

  const activeCategoryLabel =
    selectedCategory === 'all'
      ? 'all categories'
      : selectedCategory.charAt(0).toUpperCase() + selectedCategory.slice(1);

  return (
    <div>
      {/* Hero Section */}
      <section className="hero-gradient relative overflow-hidden text-white">
        <div
          className="pointer-events-none absolute inset-0 opacity-20"
          style={{
            backgroundImage:
              'radial-gradient(circle at 20% 20%, rgba(255,255,255,0.45), transparent 40%), radial-gradient(circle at 80% 70%, rgba(196,181,253,0.45), transparent 45%)',
          }}
        />
        <div className="relative mx-auto max-w-7xl px-4 py-16 sm:px-6 sm:py-20 lg:px-8">
          <div className="grid items-center gap-10 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold tracking-wide text-indigo-50 ring-1 ring-white/25 backdrop-blur-sm">
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                Multi-Category Group Buying • Eyewear, Fashion & Movies
              </span>
              <h1 className="mt-5 text-4xl font-extrabold tracking-tight sm:text-5xl">
                Share amazing offers with people nearby.
              </h1>
              <p className="mt-4 max-w-2xl text-base text-indigo-100 sm:text-lg">
                Connect with customers, share promotional deals and save money together. Pool
                eligible 1+1, BOGO, and Buy 2 Get 1 offers with transparent value-based pricing.
              </p>

              <div className="mt-8 flex flex-wrap gap-3">
                {isAdmin ? (
                  <Link
                    to="/admin/splits"
                    className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-bold text-slate-900 shadow-lg transition hover:bg-slate-100"
                  >
                    <Shield className="h-4 w-4" aria-hidden="true" />
                    Manage Splits
                  </Link>
                ) : (
                  <Link
                    to="/post-split"
                    className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-bold text-indigo-700 shadow-lg transition hover:bg-indigo-50"
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    Post Split
                  </Link>
                )}
                <Link
                  to="/calculator"
                  className="inline-flex items-center gap-2 rounded-xl bg-white/15 px-5 py-3 text-sm font-bold text-white ring-1 ring-white/30 backdrop-blur-sm transition hover:bg-white/25"
                >
                  <Calculator className="h-4 w-4" aria-hidden="true" />
                  Deal Calculator
                </Link>
              </div>
            </div>

            {/* Honest Live Stats Card */}
            <div className="lg:col-span-5">
              <div className="rounded-3xl bg-white/10 p-6 ring-1 ring-white/25 backdrop-blur-md">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wider text-indigo-100">
                    Verified Platform Snapshot
                  </span>
                  <StatusPill tone={databaseConnected ? 'success' : 'warning'}>
                    <Database className="h-3 w-3" aria-hidden="true" />
                    {databaseConnected ? 'DB Connected' : 'Setup Pending'}
                  </StatusPill>
                </div>

                <div className="mt-5 grid grid-cols-2 gap-4">
                  <div className="rounded-2xl bg-white/10 p-4 ring-1 ring-white/15">
                    <div className="flex items-center gap-2 text-indigo-100">
                      <Radio className="h-4 w-4" aria-hidden="true" />
                      <span className="text-xs font-medium">Live Pools</span>
                    </div>
                    <p className="mt-2 text-3xl font-extrabold tabular-nums">
                      {status === 'loading' ? '…' : stats.livePoolCount}
                    </p>
                  </div>
                  <div className="rounded-2xl bg-white/10 p-4 ring-1 ring-white/15">
                    <div className="flex items-center gap-2 text-indigo-100">
                      <TrendingUp className="h-4 w-4" aria-hidden="true" />
                      <span className="text-xs font-medium">Verified Savings</span>
                    </div>
                    <p className="mt-2 text-3xl font-extrabold tabular-nums">
                      {status === 'loading' ? '…' : formatINR(stats.verifiedSavingsPaise)}
                    </p>
                  </div>
                </div>

                <p className="mt-4 text-xs leading-relaxed text-indigo-100/90">
                  <ShieldCheck className="mr-1 inline h-3.5 w-3.5 text-emerald-300" />
                  {databaseConnected
                    ? 'Metrics are aggregated directly from confirmed MongoDB pools.'
                    : 'Zero fabricated metrics. Live pools and savings populate directly from MongoDB.'}
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Main Content */}
      <div className="mx-auto max-w-7xl space-y-12 px-4 py-10 sm:px-6 lg:px-8">
        {/* Category Tabs & Filters */}
        <div className="-mt-16 relative z-10">
          <FilterToolbar />
        </div>

        {/* Live Feed Section */}
        <section aria-labelledby="live-feed-heading">
          <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 id="live-feed-heading" className="text-2xl font-bold tracking-tight text-slate-900">
                Active Splits
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                Showing {activeCategoryLabel} in {location}. Completed splits are removed
                automatically after fulfillment.
              </p>
            </div>
            <Link
              to="/feed"
              className="inline-flex items-center gap-1 text-sm font-semibold text-indigo-600 hover:text-indigo-700"
            >
              Open full feed
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>

          {poolsLoading && activePools.length === 0 ? (
            <p className="py-10 text-center text-sm text-slate-500">Loading active splits…</p>
          ) : activePools.length > 0 ? (
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {activePools.map((pool) => (
                <PoolCard key={pool._id} pool={pool} />
              ))}
            </div>
          ) : (
            <EmptyState
              icon={Layers}
              title="No active splits published yet"
              description="We never display fabricated listings, fake ratings, or placeholder verification badges. Post the first split or try the deal calculator."
              action={
                <>
                  <Link
                    to="/calculator"
                    className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
                  >
                    <Calculator className="h-4 w-4" aria-hidden="true" />
                    Try Deal Calculator
                  </Link>
                  {!isAdmin ? (
                    <Link
                      to="/post-split"
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <Plus className="h-4 w-4" aria-hidden="true" />
                      Post Split
                    </Link>
                  ) : null}
                </>
              }
            />
          )}
        </section>

        {/* Primary Categories */}
        <section aria-labelledby="categories-heading">
          <div className="mb-6">
            <h2 id="categories-heading" className="text-2xl font-bold tracking-tight text-slate-900">
              Built for Multi-Category Offer Sharing
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Each category has dedicated validation rules, offer eligibility checks, and
              fulfillment workflows.
            </p>
          </div>

          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {PRIMARY_CATEGORY_CARDS.map((cat) => {
              const Icon = CATEGORY_ICONS[cat.slug];
              return (
                <article
                  key={cat.slug}
                  className="group flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-card transition hover:-translate-y-0.5 hover:shadow-card-hover"
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <span
                        className={`inline-flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br ${cat.accentClass} text-white shadow-sm`}
                      >
                        <Icon className="h-5 w-5" aria-hidden="true" />
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${cat.badgeClass}`}
                      >
                        {cat.fulfillmentLabel}
                      </span>
                    </div>
                    <h3 className="mt-4 text-lg font-bold text-slate-900">{cat.name}</h3>
                    <p className="mt-1.5 text-sm text-slate-600">{cat.tagline}</p>

                    <div className="mt-4 flex flex-wrap gap-1.5">
                      {cat.items.map((item) => (
                        <span
                          key={item}
                          className="rounded-lg bg-slate-100 px-2 py-1 text-xs font-medium text-slate-700"
                        >
                          {item}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="mt-6 flex items-center justify-between border-t border-slate-100 pt-4">
                    <span className="text-xs font-semibold text-indigo-600">
                      {cat.offerHighlights.join(' • ')}
                    </span>
                    <div className="flex items-center gap-3">
                      <Link
                        to={`/categories/${cat.slug}`}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-700 hover:underline"
                      >
                        Browse
                      </Link>
                      <button
                        type="button"
                        onClick={() => {
                          dispatch(setCategory(cat.slug));
                          window.scrollTo({ top: 360, behavior: 'smooth' });
                        }}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700 hover:text-indigo-700"
                      >
                        Filter
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>

          {/* Extensible Future Categories */}
          <div className="mt-6 flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
            <span className="font-semibold text-slate-800">Extensible architecture ready for:</span>
            {FUTURE_CATEGORIES.map((future) => (
              <span
                key={future.slug}
                className="rounded-full bg-white px-3 py-1 font-medium text-slate-600 ring-1 ring-slate-200"
              >
                {future.name}
              </span>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
