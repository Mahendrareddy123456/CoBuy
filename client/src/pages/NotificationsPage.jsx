import { useEffect, useState } from 'react';
import { Bell, Check } from 'lucide-react';
import { apiClient } from '../services/api.js';
import { EmptyState } from '../components/ui/EmptyState.jsx';
import { StatusPill } from '../components/ui/StatusPill.jsx';

export function NotificationsPage() {
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiClient
      .get('/notifications/my')
      .then((res) => setNotifications(res.data.data.notifications || []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const markRead = async (id) => {
    await apiClient.patch(`/notifications/${id}/read`).catch(() => {});
    setNotifications((prev) =>
      prev.map((n) => (n._id === id ? { ...n, isRead: true } : n))
    );
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-10 sm:px-6 lg:px-8">
      <div>
        <StatusPill tone="info">Real-Time Socket.IO & Email Ready</StatusPill>
        <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-slate-900">
          Notifications
        </h1>
      </div>

      {loading ? (
        <p className="py-12 text-center text-sm text-slate-500">Loading notifications…</p>
      ) : notifications.length === 0 ? (
        <EmptyState
          icon={Bell}
          title="No notifications yet"
          description="Pool joins, payment confirmations, delivery updates, and movie ticket issuances will appear here."
        />
      ) : (
        <div className="space-y-3">
          {notifications.map((n) => (
            <article
              key={n._id}
              className={`flex items-start justify-between gap-4 rounded-2xl border p-4 ${
                n.isRead ? 'border-slate-200 bg-white' : 'border-indigo-200 bg-indigo-50/50'
              }`}
            >
              <div>
                <h2 className="text-sm font-bold text-slate-900">{n.title}</h2>
                <p className="mt-1 text-xs text-slate-600">{n.message}</p>
                <p className="mt-1.5 text-[11px] text-slate-400">
                  {new Date(n.createdAt).toLocaleString()}
                </p>
              </div>
              {!n.isRead ? (
                <button
                  type="button"
                  onClick={() => markRead(n._id)}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-xs font-semibold text-indigo-700 ring-1 ring-indigo-200 hover:bg-indigo-50"
                >
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  Mark read
                </button>
              ) : null}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
