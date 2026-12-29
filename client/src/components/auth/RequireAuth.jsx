import { Navigate, useLocation } from 'react-router-dom';
import { useAppSelector } from '../../app/hooks.js';

/**
 * UI-level route guard for UX convenience only.
 * All authorization MUST be enforced server-side via RBAC middleware.
 */
export function RequireAuth({ children, allowedRoles = null, redirectTo = '/login' }) {
  const { user, hydrated } = useAppSelector((state) => state.auth);
  const location = useLocation();

  if (!hydrated) {
    return (
      <div className="mx-auto max-w-md px-4 py-20 text-center text-sm text-slate-500">
        Checking session…
      </div>
    );
  }

  if (!user) {
    return <Navigate to={redirectTo} state={{ from: location.pathname }} replace />;
  }

  if (Array.isArray(allowedRoles) && !allowedRoles.includes(user.role)) {
    return (
      <div className="mx-auto max-w-lg px-4 py-20 text-center">
        <h1 className="text-2xl font-bold text-slate-900">Access Restricted</h1>
        <p className="mt-2 text-sm text-slate-600">
          Your account role ({user.role}) does not have permission to view this area.
        </p>
      </div>
    );
  }

  return children;
}
