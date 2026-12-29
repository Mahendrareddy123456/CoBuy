import { Link } from 'react-router-dom';
import { MapPin, Store, Users, Clock, ShieldCheck, ArrowRight } from 'lucide-react';
import { formatINR } from '@cobuy/shared';
import { CategoryBadge } from '../ui/CategoryBadge.jsx';
import { StatusPill } from '../ui/StatusPill.jsx';

export function PoolCard({ pool }) {
  const maxCap = pool.maxParticipants || 2;
  const current = pool.currentParticipants || 0;
  const availableSlots =
    typeof pool.availableSlots === 'number' ? pool.availableSlots : Math.max(0, maxCap - current);
  const progressPct = Math.min(100, Math.round((current / maxCap) * 100));
  const isFull = availableSlots === 0 || pool.status === 'FULL';

  const expiresDate = pool.expiresAt ? new Date(pool.expiresAt) : null;
  const hoursLeft = expiresDate
    ? Math.max(0, Math.ceil((expiresDate.getTime() - Date.now()) / 3_600_000))
    : null;

  return (
    <article className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-card transition hover:-translate-y-0.5 hover:shadow-card-hover">
      <div>
        {/* Badges */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <CategoryBadge slug={pool.categorySlug} />
            {pool.offer?.offerType ? (
              <StatusPill tone="info">{pool.offer.offerType}</StatusPill>
            ) : null}
          </div>
          {pool.verifiedOfferHolder ? (
            <StatusPill tone="success">
              <ShieldCheck className="h-3 w-3" aria-hidden="true" />
              Verified Holder
            </StatusPill>
          ) : null}
        </div>

        {/* Title & Retailer */}
        <h3 className="mt-3 text-lg font-bold text-slate-900">{pool.title}</h3>
        <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-600">
          <span className="inline-flex items-center gap-1">
            <Store className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
            {pool.retailer}
          </span>
          <span className="inline-flex items-center gap-1">
            <MapPin className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
            {pool.mallOrVenue ? `${pool.mallOrVenue}, ` : ''}
            {pool.city}
          </span>
        </div>

        {pool.creator?.name ? (
          <p className="mt-2 text-xs text-slate-500">
            Hosted by <span className="font-semibold text-slate-700">{pool.creator.name}</span>
          </p>
        ) : null}

        {/* Capacity Progress */}
        <div className="mt-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-600">
            <span className="inline-flex items-center gap-1">
              <Users className="h-3.5 w-3.5 text-indigo-600" aria-hidden="true" />
              {current}/{maxCap} joined
            </span>
            <span className={availableSlots > 0 ? 'text-emerald-700' : 'text-slate-500'}>
              {availableSlots > 0 ? `${availableSlots} slot${availableSlots === 1 ? '' : 's'} left` : 'Pool Full'}
            </span>
          </div>
          <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full rounded-full bg-gradient-to-r from-indigo-600 to-purple-600 transition-all"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        {/* Pricing */}
        <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-3 text-xs">
          <div>
            <p className="text-slate-400">Original</p>
            <p className="mt-0.5 font-bold tabular-nums text-slate-800">
              {formatINR(pool.estimatedOriginalTotalPaise || 0)}
            </p>
          </div>
          <div>
            <p className="text-slate-400">Est. Share</p>
            <p className="mt-0.5 font-bold tabular-nums text-indigo-700">
              {formatINR(pool.estimatedPerParticipantPaise || 0)}
            </p>
          </div>
          <div>
            <p className="text-slate-400">Savings</p>
            <p className="mt-0.5 font-bold tabular-nums text-emerald-700">
              {formatINR(pool.estimatedSavingsPaise || 0)}
            </p>
          </div>
        </div>
      </div>

      {/* Footer */}
      <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
        <span className="inline-flex items-center gap-1 text-xs text-slate-500">
          <Clock className="h-3.5 w-3.5" aria-hidden="true" />
          {hoursLeft !== null ? `${hoursLeft}h left` : 'Active'}
        </span>
        <Link
          to={`/pools/${pool.shareCode || pool._id}`}
          className={`inline-flex items-center gap-1 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
            isFull
              ? 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              : 'bg-gradient-to-r from-indigo-600 to-purple-600 text-white hover:from-indigo-700 hover:to-purple-700'
          }`}
        >
          {isFull ? 'View Pool' : 'Join Split'}
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>
    </article>
  );
}
