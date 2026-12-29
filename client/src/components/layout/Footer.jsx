import { Link } from 'react-router-dom';
import { ShieldCheck } from 'lucide-react';
import { BRAND } from '../../config/brand.js';

export function Footer() {
  return (
    <footer className="mt-16 border-t border-slate-200 bg-slate-50">
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="grid gap-8 md:grid-cols-4">
          <div className="md:col-span-2">
            <p className="text-lg font-extrabold tracking-tight text-slate-900">{BRAND.name}</p>
            <p className="mt-1 text-sm font-medium text-indigo-600">{BRAND.tagline}</p>
            <p className="mt-3 max-w-md text-sm text-slate-600">
              Multi-category collaborative shopping platform across Eyewear, Fashion, and Movies —
              built with integer-paise proportional pricing and verified offer-sharing workflows.
            </p>
            <p className="mt-3 inline-flex items-center gap-1.5 text-xs text-slate-500">
              <ShieldCheck className="h-4 w-4 text-emerald-600" aria-hidden="true" />
              No fake reviews, no fabricated savings, no unverified order confirmations.
            </p>
          </div>

          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Explore
            </h3>
            <ul className="mt-3 space-y-2 text-sm text-slate-600">
              <li>
                <Link to="/feed" className="hover:text-indigo-600">
                  Live Feed
                </Link>
              </li>
              <li>
                <Link to="/calculator" className="hover:text-indigo-600">
                  1+1 Deal Calculator
                </Link>
              </li>
              <li>
                <Link to="/post-split" className="hover:text-indigo-600">
                  Post a Split
                </Link>
              </li>
              <li>
                <Link to="/my-splits" className="hover:text-indigo-600">
                  My Splits
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Account & Ops
            </h3>
            <ul className="mt-3 space-y-2 text-sm text-slate-600">
              <li>
                <Link to="/login" className="hover:text-indigo-600">
                  Login
                </Link>
              </li>
              <li>
                <Link to="/signup" className="hover:text-indigo-600">
                  Create Customer Account
                </Link>
              </li>
              <li>
                <Link to="/admin" className="hover:text-indigo-600">
                  Admin Console
                </Link>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-8 flex flex-col items-start justify-between gap-2 border-t border-slate-200 pt-6 text-xs text-slate-500 sm:flex-row sm:items-center">
          <p>© {new Date().getFullYear()} {BRAND.name}. All rights reserved.</p>
          <p>Multi-category collaborative shopping platform.</p>
        </div>
      </div>
    </footer>
  );
}
