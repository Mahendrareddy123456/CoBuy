import { useState } from 'react';
import { LifeBuoy, CheckCircle2, AlertCircle } from 'lucide-react';
import { apiClient } from '../services/api.js';

export function SupportPage() {
  const [form, setForm] = useState({
    category: 'OTHER',
    subject: '',
    description: '',
  });
  const [status, setStatus] = useState({ loading: false, ok: '', err: '' });

  const handleSubmit = async (e) => {
    e.preventDefault();
    setStatus({ loading: true, ok: '', err: '' });
    try {
      await apiClient.post('/admin/complaints', form);
      setForm({ category: 'OTHER', subject: '', description: '' });
      setStatus({
        loading: false,
        ok: 'Support ticket submitted. An administrator will review it shortly.',
        err: '',
      });
    } catch (err) {
      setStatus({ loading: false, ok: '', err: err.message });
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6 px-4 py-10 sm:px-6 lg:px-8">
      <div>
        <h1 className="flex items-center gap-2 text-3xl font-extrabold tracking-tight text-slate-900">
          <LifeBuoy className="h-7 w-7 text-indigo-600" aria-hidden="true" />
          Customer Support
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Report payment, refund, fulfillment, offer dispute, or user conduct issues.
        </p>
      </div>

      {status.ok ? (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          {status.ok}
        </div>
      ) : null}
      {status.err ? (
        <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          {status.err}
        </div>
      ) : null}

      <form
        onSubmit={handleSubmit}
        className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-card"
      >
        <div>
          <label htmlFor="sup-cat" className="block text-sm font-semibold text-slate-800">
            Category
          </label>
          <select
            id="sup-cat"
            value={form.category}
            onChange={(e) => setForm({ ...form, category: e.target.value })}
            className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm"
          >
            <option value="PAYMENT">Payment Issue</option>
            <option value="REFUND">Refund Request</option>
            <option value="FULFILLMENT">Delivery / Ticket Fulfillment</option>
            <option value="OFFER_DISPUTE">Offer Dispute</option>
            <option value="USER_CONDUCT">User Conduct</option>
            <option value="OTHER">Other</option>
          </select>
        </div>

        <div>
          <label htmlFor="sup-subj" className="block text-sm font-semibold text-slate-800">
            Subject
          </label>
          <input
            id="sup-subj"
            type="text"
            required
            value={form.subject}
            onChange={(e) => setForm({ ...form, subject: e.target.value })}
            className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm"
          />
        </div>

        <div>
          <label htmlFor="sup-desc" className="block text-sm font-semibold text-slate-800">
            Description
          </label>
          <textarea
            id="sup-desc"
            rows={4}
            required
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm"
          />
        </div>

        <button
          type="submit"
          disabled={status.loading}
          className="rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-indigo-700 disabled:opacity-60"
        >
          {status.loading ? 'Submitting…' : 'Submit Ticket'}
        </button>
      </form>
    </div>
  );
}
