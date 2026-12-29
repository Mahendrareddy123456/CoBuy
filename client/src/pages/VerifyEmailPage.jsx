import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CheckCircle2, AlertCircle, MailCheck } from 'lucide-react';
import { apiClient } from '../services/api.js';
import { useAppDispatch } from '../app/hooks.js';
import { setUser } from '../features/auth/authSlice.js';

export function VerifyEmailPage() {
  const [params] = useSearchParams();
  const dispatch = useAppDispatch();
  const token = params.get('token') || '';
  const [state, setState] = useState({ status: token ? 'loading' : 'missing', message: '' });

  useEffect(() => {
    if (!token) return;
    apiClient
      .post('/auth/verify-email', { token })
      .then((res) => {
        dispatch(setUser(res.data.data.user));
        setState({ status: 'success', message: res.data.message || 'Email verified!' });
      })
      .catch((err) => {
        setState({ status: 'error', message: err.message || 'Invalid or expired link.' });
      });
  }, [token, dispatch]);

  return (
    <div className="mx-auto max-w-md px-4 py-16 text-center">
      <div className="rounded-3xl border border-slate-200 bg-white p-8 shadow-card">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
          {state.status === 'success' ? (
            <CheckCircle2 className="h-6 w-6 text-emerald-600" />
          ) : state.status === 'error' || state.status === 'missing' ? (
            <AlertCircle className="h-6 w-6 text-rose-600" />
          ) : (
            <MailCheck className="h-6 w-6" />
          )}
        </div>
        <h1 className="text-2xl font-extrabold text-slate-900">Email Verification</h1>
        <p className="mt-2 text-sm text-slate-600">
          {state.status === 'loading'
            ? 'Verifying your email address…'
            : state.status === 'missing'
            ? 'No verification token found in the URL.'
            : state.message}
        </p>
        <Link
          to="/profile"
          className="mt-6 inline-flex items-center justify-center rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
        >
          Go to Profile
        </Link>
      </div>
    </div>
  );
}
