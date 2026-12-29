import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { UserPlus, AlertCircle } from 'lucide-react';
import { useAppDispatch, useAppSelector } from '../app/hooks.js';
import { clearAuthError, signupCustomer } from '../features/auth/authSlice.js';
import { GoogleSignInButton } from '../components/auth/GoogleSignInButton.jsx';
import { POPULAR_LOCATIONS } from '../config/categories.js';

export function SignupPage() {
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const { user, submitting, error } = useAppSelector((state) => state.auth);

  const [form, setForm] = useState({
    name: '',
    email: '',
    phone: '',
    defaultCity: '',
    password: '',
  });
  const [clientError, setClientError] = useState('');

  useEffect(() => {
    dispatch(clearAuthError());
  }, [dispatch]);

  useEffect(() => {
    if (user) navigate('/profile', { replace: true });
  }, [user, navigate]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setClientError('');
    if (form.password.length < 8) {
      setClientError('Password must be at least 8 characters with upper, lower, and a number.');
      return;
    }
    await dispatch(signupCustomer(form));
  };

  return (
    <div className="mx-auto max-w-md px-4 py-12">
      <div className="rounded-3xl border border-slate-200 bg-white p-8 shadow-card">
        <div className="mb-6 flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-600 to-purple-600 text-white">
            <UserPlus className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <h1 className="text-2xl font-extrabold text-slate-900">Create Account</h1>
            <p className="text-xs text-slate-500">Customer signup only • RBAC protected</p>
          </div>
        </div>

        {clientError || error ? (
          <div
            role="alert"
            className="mb-4 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700"
          >
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{clientError || error}</span>
          </div>
        ) : null}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="signup-name" className="block text-sm font-semibold text-slate-800">
              Full name
            </label>
            <input
              id="signup-name"
              type="text"
              required
              minLength={2}
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm outline-none focus:border-indigo-500 focus:bg-white"
            />
          </div>

          <div>
            <label htmlFor="signup-email" className="block text-sm font-semibold text-slate-800">
              Email address
            </label>
            <input
              id="signup-email"
              type="email"
              required
              autoComplete="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm outline-none focus:border-indigo-500 focus:bg-white"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="signup-phone" className="block text-sm font-semibold text-slate-800">
                Phone <span className="font-normal text-slate-400">(optional)</span>
              </label>
              <input
                id="signup-phone"
                type="tel"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                placeholder="+91 9876543210"
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm outline-none focus:border-indigo-500 focus:bg-white"
              />
            </div>

            <div>
              <label htmlFor="signup-city" className="block text-sm font-semibold text-slate-800">
                City
              </label>
              <select
                id="signup-city"
                value={form.defaultCity}
                onChange={(e) => setForm({ ...form, defaultCity: e.target.value })}
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm outline-none focus:border-indigo-500 focus:bg-white"
              >
                <option value="">Select city</option>
                {POPULAR_LOCATIONS.filter((c) => c !== 'All Locations').map((city) => (
                  <option key={city} value={city}>
                    {city}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="signup-password" className="block text-sm font-semibold text-slate-800">
              Password
            </label>
            <input
              id="signup-password"
              type="password"
              required
              autoComplete="new-password"
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              placeholder="Min 8 chars: A-Z, a-z, 0-9"
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm outline-none focus:border-indigo-500 focus:bg-white"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 px-4 py-3 text-sm font-bold text-white shadow-sm transition hover:from-indigo-700 hover:to-purple-700 disabled:opacity-60"
          >
            {submitting ? 'Creating account…' : 'Create Customer Account'}
          </button>
        </form>

        <GoogleSignInButton text="signup_with" />

        <p className="mt-6 border-t border-slate-100 pt-5 text-center text-sm text-slate-600">
          Already have an account?{' '}
          <Link to="/login" className="font-semibold text-indigo-600 hover:underline">
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
