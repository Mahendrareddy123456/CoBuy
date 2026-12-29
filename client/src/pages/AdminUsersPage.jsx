import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, ShieldCheck, AlertCircle, CheckCircle2 } from 'lucide-react';
import { USER_ROLES } from '@cobuy/shared';
import { useAppSelector } from '../app/hooks.js';
import { apiClient } from '../services/api.js';
import { StatusPill } from '../components/ui/StatusPill.jsx';

export function AdminUsersPage() {
  const currentUser = useAppSelector((state) => state.auth.user);
  const isSuperAdmin = currentUser?.role === USER_ROLES.SUPER_ADMIN;

  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState({ ok: '', err: '' });

  const loadUsers = () => {
    setLoading(true);
    apiClient
      .get('/admin/users')
      .then((res) => setUsers(res.data.data.users || []))
      .catch((err) => setMsg({ ok: '', err: err.message }))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadUsers();
  }, []);

  const toggleOfferHolder = async (userId, currentValue) => {
    setMsg({ ok: '', err: '' });
    try {
      await apiClient.patch(`/admin/users/${userId}/verify-holder`, {
        isOfferHolderVerified: !currentValue,
      });
      setMsg({ ok: 'Offer-holder verification updated.', err: '' });
      loadUsers();
    } catch (err) {
      setMsg({ ok: '', err: err.message });
    }
  };

  const changeRole = async (userId, role) => {
    setMsg({ ok: '', err: '' });
    try {
      await apiClient.patch(`/admin/users/${userId}/role`, { role });
      setMsg({ ok: `User role updated to ${role}.`, err: '' });
      loadUsers();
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
          Users & RBAC Management
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Role elevation is enforced strictly by backend <code>SUPER_ADMIN</code> authorization.
        </p>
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
        <p className="text-sm text-slate-500">Loading users…</p>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-card">
          <table className="min-w-full divide-y divide-slate-100 text-sm">
            <thead className="bg-slate-50 text-left text-xs font-semibold uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">Email</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Offer Holder</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users.map((u) => (
                <tr key={u._id}>
                  <td className="px-4 py-3 font-semibold text-slate-900">{u.name}</td>
                  <td className="px-4 py-3 text-slate-600">{u.email}</td>
                  <td className="px-4 py-3">
                    {isSuperAdmin ? (
                      <select
                        value={u.role}
                        onChange={(e) => changeRole(u._id, e.target.value)}
                        aria-label={`Role for ${u.email}`}
                        className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-semibold"
                      >
                        {Object.values(USER_ROLES).map((role) => (
                          <option key={role} value={role}>
                            {role}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <StatusPill tone="info">{u.role}</StatusPill>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <StatusPill tone={u.isOfferHolderVerified ? 'success' : 'neutral'}>
                      {u.isOfferHolderVerified ? 'Verified' : 'Unverified'}
                    </StatusPill>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => toggleOfferHolder(u._id, u.isOfferHolderVerified)}
                      className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                    >
                      <ShieldCheck className="h-3.5 w-3.5" />
                      {u.isOfferHolderVerified ? 'Revoke Holder' : 'Verify Holder'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
