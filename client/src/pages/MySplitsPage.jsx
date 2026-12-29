import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Layers, Lock, Plus } from 'lucide-react';
import { useAppDispatch, useAppSelector } from '../app/hooks.js';
import { fetchMyPools } from '../features/pools/poolSlice.js';
import { PoolCard } from '../components/feed/PoolCard.jsx';
import { EmptyState } from '../components/ui/EmptyState.jsx';

export function MySplitsPage() {
  const dispatch = useAppDispatch();
  const user = useAppSelector((state) => state.auth.user);
  const { myPools, myStatus } = useAppSelector((state) => state.pools);

  useEffect(() => {
    if (user) {
      dispatch(fetchMyPools());
    }
  }, [dispatch, user]);

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight text-slate-900">My Splits</h1>
          <p className="mt-1 text-sm text-slate-600">
            Track pools you hosted or joined, payment deadlines, and locked pricing snapshots.
          </p>
        </div>
        {user ? (
          <Link
            to="/post-split"
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Post Split
          </Link>
        ) : null}
      </div>

      {!user ? (
        <EmptyState
          icon={Layers}
          title="Sign in to view your splits"
          description="Your personal pools, pricing snapshots, payments, and order tracking appear here once signed in."
          action={
            <Link
              to="/login"
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
            >
              <Lock className="h-4 w-4" aria-hidden="true" />
              Go to Login
            </Link>
          }
        />
      ) : myStatus === 'loading' ? (
        <p className="py-12 text-center text-sm text-slate-500">Loading your splits…</p>
      ) : myPools.length === 0 ? (
        <EmptyState
          icon={Layers}
          title="You have not joined any splits yet"
          description="Browse the Live Feed to join an eligible pool or post a new split using a verified offer."
          action={
            <Link
              to="/feed"
              className="rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
            >
              Browse Live Feed
            </Link>
          }
        />
      ) : (
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {myPools.map((pool) => (
            <PoolCard key={pool._id} pool={pool} />
          ))}
        </div>
      )}
    </div>
  );
}
