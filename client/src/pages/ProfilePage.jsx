import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  User,
  ShieldCheck,
  AlertCircle,
  CheckCircle2,
  LogOut,
  KeyRound,
  Mail,
  Shield,
} from 'lucide-react';
import { USER_ROLES } from '@cobuy/shared';
import { useAppDispatch, useAppSelector } from '../app/hooks.js';
import { logoutUser, updateProfile } from '../features/auth/authSlice.js';
import { apiClient } from '../services/api.js';
import { POPULAR_LOCATIONS } from '../config/categories.js';
import { StatusPill } from '../components/ui/StatusPill.jsx';
import { EmptyState } from '../components/ui/EmptyState.jsx';

export function ProfilePage() {
  const dispatch = useAppDispatch();
  const { user, submitting, error } = useAppSelector((state) => state.auth);

  const [form, setForm] = useState({ name: '', phone: '', defaultCity: '' });
  const [profileMessage, setProfileMessage] = useState('');
  const [verifyMessage, setVerifyMessage] = useState('');
  const [passwordForm, setPasswordForm] = useState({ currentPassword: '', newPassword: '' });
  const [passwordStatus, setPasswordStatus] = useState({ loading: false, ok: '', err: '' });

  useEffect(() => {
    if (user) {
      setForm({
        name: user.name || '',
        phone: user.phone || '',
        defaultCity: user.defaultCity || '',
      });
    }
  }, [user]);

  if (!user) {
    return (
      <div className="mx-auto max-w-5xl space-y-6 px-4 py-10 sm:px-6 lg:px-8">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight text-slate-900">User Profile</h1>
          <p className="mt-1 text-sm text-slate-600">
            Manage profile details, email verification, password, and account security.
          </p>
        </div>

        <EmptyState
          icon={User}
          title="Not signed in"
          description="Sign in with your CoBuy account to view and manage your profile, saved city, and security settings."
          action={
            <>
              <Link
                to="/login"
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
              >
                Sign In
              </Link>
              <Link
                to="/signup"
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Create Account
              </Link>
            </>
          }
        />
      </div>
    );
  }

  const handleProfileSave = async (e) => {
    e.preventDefault();
    setProfileMessage('');
    const result = await dispatch(updateProfile(form));
    if (updateProfile.fulfilled.match(result)) {
      setProfileMessage('Profile updated successfully.');
    }
  };

  const handleResendVerification = async () => {
    setVerifyMessage('');
    try {
      const res = await apiClient.post('/auth/resend-verification');
      setVerifyMessage(res.data.message);
    } catch (err) {
      setVerifyMessage(err.message);
    }
  };

  const handlePasswordChange = async (e) => {
    e.preventDefault();
    setPasswordStatus({ loading: true, ok: '', err: '' });
    try {
      const res = await apiClient.post('/auth/change-password', passwordForm);
      setPasswordForm({ currentPassword: '', newPassword: '' });
      setPasswordStatus({ loading: false, ok: res.data.message, err: '' });
    } catch (err) {
      setPasswordStatus({ loading: false, ok: '', err: err.message });
    }
  };

  const isAdmin = [USER_ROLES.ADMIN, USER_ROLES.SUPER_ADMIN].includes(user.role);

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <StatusPill tone="info">{user.role}</StatusPill>
            <StatusPill tone={user.isEmailVerified ? 'success' : 'warning'}>
              {user.isEmailVerified ? 'Email Verified' : 'Email Unverified'}
            </StatusPill>
          </div>
          <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-slate-900">
            {user.name}
          </h1>
          <p className="text-sm text-slate-600">{user.email}</p>
        </div>

        <div className="flex flex-wrap gap-2">
          {isAdmin ? (
            <Link
              to="/admin"
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800"
            >
              <Shield className="h-4 w-4" aria-hidden="true" />
              Admin Console
            </Link>
          ) : null}
          <button
            type="button"
            onClick={() => dispatch(logoutUser())}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            Sign Out
          </button>
        </div>
      </div>

      {!user.isEmailVerified ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <div className="flex items-center gap-2">
            <Mail className="h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
            <span>Verify your email address to unlock offer creation and pool notifications.</span>
          </div>
          <button
            type="button"
            onClick={handleResendVerification}
            className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700"
          >
            Resend Link
          </button>
          {verifyMessage ? <p className="w-full text-xs text-amber-800">{verifyMessage}</p> : null}
        </div>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-4">
        <Link to="/my-splits" className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-center text-sm font-semibold text-slate-700 hover:border-indigo-300 hover:text-indigo-700">My Splits</Link>
        <Link to="/orders" className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-center text-sm font-semibold text-slate-700 hover:border-indigo-300 hover:text-indigo-700">My Orders & Tickets</Link>
        <Link to="/payments" className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-center text-sm font-semibold text-slate-700 hover:border-indigo-300 hover:text-indigo-700">Payments & Refunds</Link>
        <Link to="/notifications" className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-center text-sm font-semibold text-slate-700 hover:border-indigo-300 hover:text-indigo-700">Notifications</Link>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        {/* Profile Details Form */}
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card">
          <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
            <ShieldCheck className="h-4 w-4 text-indigo-600" aria-hidden="true" />
            Account Details
          </h2>

          {profileMessage ? (
            <p className="mt-3 flex items-center gap-1.5 text-sm text-emerald-700">
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              {profileMessage}
            </p>
          ) : null}
          {error ? (
            <p className="mt-3 flex items-center gap-1.5 text-sm text-rose-700">
              <AlertCircle className="h-4 w-4" aria-hidden="true" />
              {error}
            </p>
          ) : null}

          <form onSubmit={handleProfileSave} className="mt-4 space-y-4">
            <div>
              <label htmlFor="prof-name" className="block text-sm font-semibold text-slate-700">
                Full name
              </label>
              <input
                id="prof-name"
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm"
              />
            </div>

            <div>
              <label htmlFor="prof-phone" className="block text-sm font-semibold text-slate-700">
                Phone
              </label>
              <input
                id="prof-phone"
                type="tel"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm"
              />
            </div>

            <div>
              <label htmlFor="prof-city" className="block text-sm font-semibold text-slate-700">
                Default city
              </label>
              <select
                id="prof-city"
                value={form.defaultCity}
                onChange={(e) => setForm({ ...form, defaultCity: e.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm"
              >
                <option value="">Not set</option>
                {POPULAR_LOCATIONS.filter((c) => c !== 'All Locations').map((city) => (
                  <option key={city} value={city}>
                    {city}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
            >
              {submitting ? 'Saving…' : 'Save Changes'}
            </button>
          </form>
        </section>

        {/* Change Password */}
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card">
          <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
            <KeyRound className="h-4 w-4 text-indigo-600" aria-hidden="true" />
            Change Password
          </h2>

          {passwordStatus.ok ? (
            <p className="mt-3 flex items-center gap-1.5 text-sm text-emerald-700">
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              {passwordStatus.ok}
            </p>
          ) : null}
          {passwordStatus.err ? (
            <p className="mt-3 flex items-center gap-1.5 text-sm text-rose-700">
              <AlertCircle className="h-4 w-4" aria-hidden="true" />
              {passwordStatus.err}
            </p>
          ) : null}

          <form onSubmit={handlePasswordChange} className="mt-4 space-y-4">
            <div>
              <label htmlFor="curr-pw" className="block text-sm font-semibold text-slate-700">
                Current password
              </label>
              <input
                id="curr-pw"
                type="password"
                required
                value={passwordForm.currentPassword}
                onChange={(e) =>
                  setPasswordForm({ ...passwordForm, currentPassword: e.target.value })
                }
                className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm"
              />
            </div>

            <div>
              <label htmlFor="new-pw" className="block text-sm font-semibold text-slate-700">
                New password
              </label>
              <input
                id="new-pw"
                type="password"
                required
                minLength={8}
                value={passwordForm.newPassword}
                onChange={(e) => setPasswordForm({ ...passwordForm, newPassword: e.target.value })}
                placeholder="Min 8 chars: A-Z, a-z, 0-9"
                className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm"
              />
            </div>

            <button
              type="submit"
              disabled={passwordStatus.loading}
              className="rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
            >
              {passwordStatus.loading ? 'Updating…' : 'Update Password'}
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
