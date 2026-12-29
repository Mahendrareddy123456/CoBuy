import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, AlertCircle } from 'lucide-react';
import { COMPLAINT_STATUSES } from '@cobuy/shared';
import { apiClient } from '../services/api.js';
import { StatusPill } from '../components/ui/StatusPill.jsx';

export function AdminComplaintsPage() {
  const [complaints, setComplaints] = useState([]);
  const [notes, setNotes] = useState({});
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState({ ok: '', err: '' });

  const loadComplaints = () => {
    setLoading(true);
    apiClient
      .get('/admin/complaints')
      .then((res) => setComplaints(res.data.data.complaints || []))
      .catch((err) => setMsg({ ok: '', err: err.message }))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadComplaints();
  }, []);

  const updateComplaint = async (id, status) => {
    setMsg({ ok: '', err: '' });
    try {
      await apiClient.patch(`/admin/complaints/${id}`, {
        status,
        resolutionNote: notes[id] || '',
      });
      setMsg({ ok: `Complaint marked ${status}.`, err: '' });
      loadComplaints();
    } catch (err) {
      setMsg({ ok: '', err: err.message });
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-10 sm:px-6 lg:px-8">
      <div>
        <Link to="/admin" className="inline-flex items-center gap-1.5 text-sm font-semibold text-indigo-600 hover:underline">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to Admin Console
        </Link>
        <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-slate-900">
          Customer Complaints
        </h1>
      </div>

      {msg.ok ? (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-sm text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          {msg.ok}
        </div>
      ) : null}
      {msg.err ? (
        <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          {msg.err}
        </div>
      ) : null}

      {loading ? (
        <p className="text-sm text-slate-500">Loading complaints…</p>
      ) : complaints.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 p-8 text-center text-sm text-slate-600">
          No customer complaints submitted.
        </p>
      ) : (
        <div className="space-y-3">
          {complaints.map((c) => (
            <article key={c._id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-card">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <StatusPill tone="info">{c.category}</StatusPill>
                  <h2 className="mt-2 text-base font-bold text-slate-900">{c.subject}</h2>
                  <p className="mt-1 text-sm text-slate-600">{c.description}</p>
                </div>
                <StatusPill tone={c.status === 'RESOLVED' ? 'success' : 'warning'}>
                  {c.status}
                </StatusPill>
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                <input
                  type="text"
                  value={notes[c._id] || ''}
                  onChange={(e) => setNotes((prev) => ({ ...prev, [c._id]: e.target.value }))}
                  placeholder="Resolution note..."
                  className="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs"
                />
                <button
                  type="button"
                  onClick={() => updateComplaint(c._id, COMPLAINT_STATUSES.IN_REVIEW)}
                  className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  In Review
                </button>
                <button
                  type="button"
                  onClick={() => updateComplaint(c._id, COMPLAINT_STATUSES.RESOLVED)}
                  className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  Resolve
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
