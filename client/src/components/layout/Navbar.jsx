import { useEffect, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import {
  Bell,
  MapPin,
  Plus,
  Layers,
  Calculator,
  Radio,
  User,
  Menu,
  X,
  Users,
  LogOut,
  Shield,
} from 'lucide-react';
import { USER_ROLES } from '@cobuy/shared';
import { BRAND } from '../../config/brand.js';
import { POPULAR_LOCATIONS } from '../../config/categories.js';
import { useAppDispatch, useAppSelector } from '../../app/hooks.js';
import { setLocation } from '../../features/ui/uiSlice.js';
import { logoutUser } from '../../features/auth/authSlice.js';
import { apiClient } from '../../services/api.js';

const NAV_ITEMS = [
  { to: '/feed', label: 'Live Feed', icon: Radio },
  { to: '/calculator', label: '1+1 Calculator', icon: Calculator },
  { to: '/my-splits', label: 'My Splits', icon: Layers },
  { to: '/profile', label: 'Profile', icon: User },
];

export function Navbar() {
  const dispatch = useAppDispatch();
  const routeLocation = useLocation();
  const location = useAppSelector((state) => state.ui.location);
  const user = useAppSelector((state) => state.auth.user);
  const isAdmin = user && [USER_ROLES.ADMIN, USER_ROLES.SUPER_ADMIN].includes(user.role);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    if (!user) {
      setUnreadCount(0);
      return undefined;
    }
    let active = true;
    apiClient
      .get('/notifications/my')
      .then((res) => {
        if (active) setUnreadCount(res.data?.data?.unreadCount || 0);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [user, routeLocation.pathname]);

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/90 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        {/* Brand Logo */}
        <Link to="/" className="flex shrink-0 items-center gap-2.5 group">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 via-purple-600 to-blue-600 text-white shadow-sm transition group-hover:scale-105">
            <Users className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="leading-tight">
            <span className="block text-lg font-extrabold tracking-tight text-slate-900">
              {BRAND.name}
            </span>
            <span className="hidden text-[10px] font-medium text-slate-500 sm:block">
              {BRAND.tagline}
            </span>
          </div>
        </Link>

        {/* Desktop Nav */}
        <nav className="hidden items-center gap-1 lg:flex" aria-label="Primary navigation">
          {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                `inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium transition ${
                  isActive
                    ? 'bg-indigo-50 text-indigo-700'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`
              }
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
              {label}
            </NavLink>
          ))}
        </nav>

        {/* Right Controls */}
        <div className="hidden items-center gap-3 md:flex">
          <label className="relative flex items-center text-slate-600">
            <MapPin className="pointer-events-none absolute left-2.5 h-4 w-4 text-indigo-600" />
            <span className="sr-only">Select location</span>
            <select
              value={location}
              onChange={(e) => dispatch(setLocation(e.target.value))}
              className="rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-sm font-medium text-slate-700 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
            >
              {POPULAR_LOCATIONS.map((city) => (
                <option key={city} value={city}>
                  {city}
                </option>
              ))}
            </select>
          </label>

          {isAdmin ? (
            <Link
              to="/admin"
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Shield className="h-3.5 w-3.5 text-indigo-600" aria-hidden="true" />
              Admin
            </Link>
          ) : null}

          {user ? (
            <>
              <Link
                to="/notifications"
                aria-label={`Notifications${unreadCount > 0 ? ` (${unreadCount} unread)` : ''}`}
                className="relative inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white p-2 text-slate-700 hover:bg-slate-50"
                title="Notifications"
              >
                <Bell className="h-4 w-4" aria-hidden="true" />
                {unreadCount > 0 ? (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-[1rem] items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                ) : null}
              </Link>
              <button
                type="button"
                onClick={() => dispatch(logoutUser())}
                className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                title={`Signed in as ${user.name}`}
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                Logout
              </button>
            </>
          ) : (
            <Link
              to="/login"
              className="rounded-lg px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-100"
            >
              Login
            </Link>
          )}

          {!isAdmin ? (
            <Link
              to="/post-split"
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:from-indigo-700 hover:to-purple-700 hover:shadow"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Post Split
            </Link>
          ) : (
            <Link
              to="/admin/splits"
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-slate-800"
            >
              <Shield className="h-4 w-4" aria-hidden="true" />
              Manage Splits
            </Link>
          )}
        </div>

        {/* Mobile menu button */}
        <button
          type="button"
          onClick={() => setMobileOpen((open) => !open)}
          aria-label="Toggle navigation menu"
          aria-expanded={mobileOpen}
          className="inline-flex items-center justify-center rounded-lg border border-slate-200 p-2 text-slate-700 hover:bg-slate-100 lg:hidden"
        >
          {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {/* Mobile Drawer */}
      {mobileOpen ? (
        <div className="border-t border-slate-200 bg-white px-4 pb-4 pt-3 lg:hidden">
          <div className="mb-3">
            <label className="relative flex items-center text-slate-600">
              <MapPin className="pointer-events-none absolute left-3 h-4 w-4 text-indigo-600" />
              <select
                value={location}
                onChange={(e) => dispatch(setLocation(e.target.value))}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm font-medium text-slate-700"
              >
                {POPULAR_LOCATIONS.map((city) => (
                  <option key={city} value={city}>
                    {city}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <nav className="flex flex-col gap-1">
            {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
              <NavLink
                key={to}
                to={to}
                onClick={() => setMobileOpen(false)}
                className={({ isActive }) =>
                  `inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium ${
                    isActive ? 'bg-indigo-50 text-indigo-700' : 'text-slate-700 hover:bg-slate-100'
                  }`
                }
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                {label}
              </NavLink>
            ))}
            {user ? (
              <NavLink
                to="/notifications"
                onClick={() => setMobileOpen(false)}
                className={({ isActive }) =>
                  `inline-flex items-center justify-between rounded-lg px-3 py-2 text-sm font-medium ${
                    isActive ? 'bg-indigo-50 text-indigo-700' : 'text-slate-700 hover:bg-slate-100'
                  }`
                }
              >
                <span className="inline-flex items-center gap-2">
                  <Bell className="h-4 w-4" aria-hidden="true" />
                  Notifications
                </span>
                {unreadCount > 0 ? (
                  <span className="rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-bold text-white">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                ) : null}
              </NavLink>
            ) : null}
            {!isAdmin ? (
              <Link
                to="/post-split"
                onClick={() => setMobileOpen(false)}
                className="mt-2 inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 px-4 py-2.5 text-sm font-semibold text-white"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Post Split
              </Link>
            ) : (
              <Link
                to="/admin/splits"
                onClick={() => setMobileOpen(false)}
                className="mt-2 inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white"
              >
                <Shield className="h-4 w-4" aria-hidden="true" />
                Manage Splits
              </Link>
            )}
          </nav>
        </div>
      ) : null}
    </header>
  );
}
