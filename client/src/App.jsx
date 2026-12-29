import { useEffect } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { USER_ROLES } from '@cobuy/shared';
import { useAppDispatch } from './app/hooks.js';
import { fetchCurrentUser } from './features/auth/authSlice.js';
import { RequireAuth } from './components/auth/RequireAuth.jsx';
import { MainLayout } from './components/layout/MainLayout.jsx';
import { HomePage } from './pages/HomePage.jsx';
import { LiveFeedPage } from './pages/LiveFeedPage.jsx';
import { CalculatorPage } from './pages/CalculatorPage.jsx';
import { MySplitsPage } from './pages/MySplitsPage.jsx';
import { ProfilePage } from './pages/ProfilePage.jsx';
import { PostSplitPage } from './pages/PostSplitPage.jsx';
import { SplitDetailsPage } from './pages/SplitDetailsPage.jsx';
import { LoginPage } from './pages/LoginPage.jsx';
import { SignupPage } from './pages/SignupPage.jsx';
import { AdminLoginPage } from './pages/AdminLoginPage.jsx';
import { ForgotPasswordPage } from './pages/ForgotPasswordPage.jsx';
import { ResetPasswordPage } from './pages/ResetPasswordPage.jsx';
import { VerifyEmailPage } from './pages/VerifyEmailPage.jsx';
import { PaymentsPage } from './pages/PaymentsPage.jsx';
import { OrdersPage } from './pages/OrdersPage.jsx';
import { NotificationsPage } from './pages/NotificationsPage.jsx';
import { SupportPage } from './pages/SupportPage.jsx';
import { CategoryPage } from './pages/CategoryPage.jsx';
import { ProductDetailsPage } from './pages/ProductDetailsPage.jsx';
import { AdminDashboardPage } from './pages/AdminDashboardPage.jsx';
import { AdminSplitsPage } from './pages/AdminSplitsPage.jsx';
import { AdminCatalogPage } from './pages/AdminCatalogPage.jsx';
import { AdminOffersPage } from './pages/AdminOffersPage.jsx';
import { AdminOrdersPage } from './pages/AdminOrdersPage.jsx';
import { AdminUsersPage } from './pages/AdminUsersPage.jsx';
import { AdminComplaintsPage } from './pages/AdminComplaintsPage.jsx';
import { AdminRefundsPage } from './pages/AdminRefundsPage.jsx';
import { NotFoundPage } from './pages/NotFoundPage.jsx';

export function AppRoutes() {
  const dispatch = useAppDispatch();

  useEffect(() => {
    dispatch(fetchCurrentUser());
  }, [dispatch]);

  return (
    <Routes>
      <Route element={<MainLayout />}>
        <Route path="/" element={<HomePage />} />
        <Route path="/feed" element={<LiveFeedPage />} />
        <Route path="/calculator" element={<CalculatorPage />} />
        <Route path="/my-splits" element={<MySplitsPage />} />
        <Route path="/profile" element={<ProfilePage />} />
        <Route path="/post-split" element={<PostSplitPage />} />
        <Route path="/pools/:idOrCode" element={<SplitDetailsPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/signup" element={<SignupPage />} />
        <Route path="/admin/login" element={<AdminLoginPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route path="/verify-email" element={<VerifyEmailPage />} />
        <Route
          path="/payments"
          element={
            <RequireAuth>
              <PaymentsPage />
            </RequireAuth>
          }
        />
        <Route
          path="/orders"
          element={
            <RequireAuth>
              <OrdersPage />
            </RequireAuth>
          }
        />
        <Route
          path="/notifications"
          element={
            <RequireAuth>
              <NotificationsPage />
            </RequireAuth>
          }
        />
        <Route
          path="/support"
          element={
            <RequireAuth>
              <SupportPage />
            </RequireAuth>
          }
        />
        <Route path="/categories/:slug" element={<CategoryPage />} />
        <Route path="/products/:idOrSlug" element={<ProductDetailsPage />} />
        <Route
          path="/admin"
          element={
            <RequireAuth
              allowedRoles={[USER_ROLES.ADMIN, USER_ROLES.SUPER_ADMIN]}
              redirectTo="/admin/login"
            >
              <AdminDashboardPage />
            </RequireAuth>
          }
        />
        <Route
          path="/admin/splits"
          element={
            <RequireAuth
              allowedRoles={[USER_ROLES.ADMIN, USER_ROLES.SUPER_ADMIN]}
              redirectTo="/admin/login"
            >
              <AdminSplitsPage />
            </RequireAuth>
          }
        />
        <Route
          path="/admin/catalog"
          element={
            <RequireAuth
              allowedRoles={[USER_ROLES.ADMIN, USER_ROLES.SUPER_ADMIN]}
              redirectTo="/admin/login"
            >
              <AdminCatalogPage />
            </RequireAuth>
          }
        />
        <Route
          path="/admin/offers"
          element={
            <RequireAuth
              allowedRoles={[USER_ROLES.ADMIN, USER_ROLES.SUPER_ADMIN]}
              redirectTo="/admin/login"
            >
              <AdminOffersPage />
            </RequireAuth>
          }
        />
        <Route
          path="/admin/orders"
          element={
            <RequireAuth
              allowedRoles={[USER_ROLES.ADMIN, USER_ROLES.SUPER_ADMIN]}
              redirectTo="/admin/login"
            >
              <AdminOrdersPage />
            </RequireAuth>
          }
        />
        <Route
          path="/admin/users"
          element={
            <RequireAuth
              allowedRoles={[USER_ROLES.ADMIN, USER_ROLES.SUPER_ADMIN]}
              redirectTo="/admin/login"
            >
              <AdminUsersPage />
            </RequireAuth>
          }
        />
        <Route
          path="/admin/complaints"
          element={
            <RequireAuth
              allowedRoles={[USER_ROLES.ADMIN, USER_ROLES.SUPER_ADMIN]}
              redirectTo="/admin/login"
            >
              <AdminComplaintsPage />
            </RequireAuth>
          }
        />
        <Route
          path="/admin/refunds"
          element={
            <RequireAuth
              allowedRoles={[USER_ROLES.ADMIN, USER_ROLES.SUPER_ADMIN]}
              redirectTo="/admin/login"
            >
              <AdminRefundsPage />
            </RequireAuth>
          }
        />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  );
}
