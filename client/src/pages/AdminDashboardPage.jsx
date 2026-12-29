import { useEffect, useState } from 'react';
import { Shield, Lock, CheckCircle2, FileText } from 'lucide-react';
import { Link } from 'react-router-dom';
import { USER_ROLES, formatINR } from '@cobuy/shared';
import { useAppSelector } from '../app/hooks.js';
import { apiClient } from '../services/api.js';
import { EmptyState } from '../components/ui/EmptyState.jsx';
import { StatusPill } from '../components/ui/StatusPill.jsx';

const MODULES = [
  'Users & RBAC',
  'Categories & Products',
  'Offer Verification',
  'Pool Moderation',
  'Master Orders & Fulfillment',
  'Payments & Refunds',
  'Complaints',
  'Reports & Audit Logs',
];

export function AdminDashboardPage() {
  const user = useAppSelector((state) => state.auth.user);
  const [auditLogs, setAuditLogs] = useState([]);
  const [auditStatus, setAuditStatus] = useState('idle');
  const [metrics, setMetrics] = useState(null);

  const isAdmin = user && [USER_ROLES.ADMIN, USER_ROLES.SUPER_ADMIN].includes(user.role);
  const isSuperAdmin = user?.role === USER_ROLES.SUPER_ADMIN;

  useEffect(() => {
    if (!isAdmin) return;
    apiClient
      .get('/admin/overview')
      .then((res) => setMetrics(res.data.data.metrics))
      .catch(() => {});
  }, [isAdmin]);

  useEffect(() => {
    if (!isSuperAdmin) return;
    setAuditStatus('loading');
    apiClient
      .get('/auth/super-admin/audit-logs?limit=15')
      .then((res) => {
        setAuditLogs(res.data.data.logs || []);
        setAuditStatus('loaded');
      })
      .catch(() => {
        setAuditStatus('error');
      });
  }, [isSuperAdmin]);

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-10 sm:px-6 lg:px-8">
      <div>
        <StatusPill tone={isAdmin ? 'success' : 'warning'}>
          {isAdmin ? `Authenticated: ${user.role}` : 'Protected — Backend RBAC Enforced'}
        </StatusPill>
        <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-slate-900">
          Admin & Super Admin Console
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Every administrative endpoint enforces server-side RBAC with immutable AuditLog entries.
        </p>
      </div>

      {isAdmin && metrics ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-card">
            <p className="text-xs font-semibold uppercase text-slate-500">Total Customers</p>
            <p className="mt-1 text-2xl font-extrabold tabular-nums text-slate-900">{metrics.totalCustomers}</p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-card">
            <p className="text-xs font-semibold uppercase text-slate-500">Active Splits</p>
            <p className="mt-1 text-2xl font-extrabold tabular-nums text-indigo-700">{metrics.activeSplits}</p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-card">
            <p className="text-xs font-semibold uppercase text-slate-500">Completed Splits</p>
            <p className="mt-1 text-2xl font-extrabold tabular-nums text-emerald-700">{metrics.completedSplits}</p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-card">
            <p className="text-xs font-semibold uppercase text-slate-500">Captured Volume</p>
            <p className="mt-1 text-2xl font-extrabold tabular-nums text-slate-900">
              {formatINR(metrics.grossCapturedPaise || 0)}
            </p>
          </div>
        </div>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {MODULES.map((name) => {
          const linkMap = {
            'Users & RBAC': '/admin/users',
            'Categories & Products': '/admin/catalog',
            'Offer Verification': '/admin/offers',
            'Pool Moderation': '/admin/splits',
            'Master Orders & Fulfillment': '/admin/orders',
            'Payments & Refunds': '/admin/refunds',
            Complaints: '/admin/complaints',
          };
          const linkTarget = isAdmin ? linkMap[name] || null : null;

          if (linkTarget) {
            return (
              <Link
                key={name}
                to={linkTarget}
                className="rounded-2xl border border-indigo-200 bg-indigo-50/70 p-4 text-sm font-semibold text-indigo-900 shadow-card transition hover:bg-indigo-100"
              >
                <Shield className="mb-2 h-4 w-4 text-indigo-600" aria-hidden="true" />
                {name} →
              </Link>
            );
          }

          return (
            <div
              key={name}
              className="rounded-2xl border border-slate-200 bg-white p-4 text-sm font-semibold text-slate-800 shadow-card"
            >
              <Shield className="mb-2 h-4 w-4 text-indigo-600" aria-hidden="true" />
              {name}
            </div>
          );
        })}
      </div>

      {!isAdmin ? (
        <EmptyState
          icon={Lock}
          title="Admin authentication required"
          description="Sign in via the restricted Admin portal with an ADMIN or SUPER_ADMIN account. Public signup only creates CUSTOMER accounts."
          action={
            <Link
              to="/admin/login"
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800"
            >
              Admin Sign In
            </Link>
          }
        />
      ) : isSuperAdmin ? (
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
              <FileText className="h-4 w-4 text-indigo-600" aria-hidden="true" />
              Recent Audit Logs (Super Admin Only)
            </h2>
            <StatusPill tone="info">{auditLogs.length} entries</StatusPill>
          </div>
          {auditStatus === 'loading' ? (
            <p className="text-sm text-slate-500">Loading audit logs…</p>
          ) : auditLogs.length === 0 ? (
            <p className="text-sm text-slate-500">No audit entries recorded yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-100 text-xs">
                <thead className="bg-slate-50 text-left font-semibold uppercase text-slate-500">
                  <tr>
                    <th className="px-3 py-2">Action</th>
                    <th className="px-3 py-2">Role</th>
                    <th className="px-3 py-2">Entity</th>
                    <th className="px-3 py-2">Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {auditLogs.map((log) => (
                    <tr key={log._id}>
                      <td className="px-3 py-2 font-mono font-semibold text-slate-800">
                        {log.action}
                      </td>
                      <td className="px-3 py-2 text-slate-600">{log.actorRole}</td>
                      <td className="px-3 py-2 text-slate-600">{log.entityType}</td>
                      <td className="px-3 py-2 text-slate-500">
                        {new Date(log.createdAt).toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : (
        <div className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-sm text-emerald-800">
          <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />
          <span>
            Signed in as <strong>{user.role}</strong>. Use <strong>Pool Moderation</strong> to view
            and remove splits. Audit logs are restricted to <strong>SUPER_ADMIN</strong>.
          </span>
        </div>
      )}
    </div>
  );
}
