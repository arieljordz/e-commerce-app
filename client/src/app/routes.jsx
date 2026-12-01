import { StorefrontLayout } from '../layouts/StorefrontLayout.jsx';
import { AccountLayout } from '../layouts/AccountLayout.jsx';
import { AdminLayout } from '../layouts/AdminLayout.jsx';
import { AuthLayout } from '../layouts/AuthLayout.jsx';
import {
  RedirectIfAuthenticated,
  RequireAdmin,
  RequireAuth,
} from '../features/auth/RouteGuards.jsx';
import { HomePage } from '../pages/storefront/HomePage.jsx';
import { ProductListPage } from '../pages/storefront/ProductListPage.jsx';
import { ProductDetailPage } from '../pages/storefront/ProductDetailPage.jsx';
import { CartPage } from '../pages/storefront/CartPage.jsx';
import { WishlistPage } from '../pages/account/WishlistPage.jsx';
import { CheckoutPage } from '../pages/storefront/CheckoutPage.jsx';
import { SandboxPaymentPage } from '../pages/storefront/SandboxPaymentPage.jsx';
import { AddressesPage } from '../pages/account/AddressesPage.jsx';
import { OrdersPage } from '../pages/account/OrdersPage.jsx';
import { OrderDetailPage } from '../pages/account/OrderDetailPage.jsx';
import { AdminSettingsPage } from '../pages/admin/AdminSettingsPage.jsx';
import { LoginPage } from '../pages/auth/LoginPage.jsx';
import { RegisterPage } from '../pages/auth/RegisterPage.jsx';
import { ForgotPasswordPage } from '../pages/auth/ForgotPasswordPage.jsx';
import { ResetPasswordPage } from '../pages/auth/ResetPasswordPage.jsx';
import { ProfilePage } from '../pages/account/ProfilePage.jsx';
import { SecurityPage } from '../pages/account/SecurityPage.jsx';
import { AdminDashboardPage } from '../pages/admin/AdminDashboardPage.jsx';
import { AdminOrdersPage } from '../pages/admin/AdminOrdersPage.jsx';
import { AdminOrderDetailPage } from '../pages/admin/AdminOrderDetailPage.jsx';
import { AdminVouchersPage } from '../pages/admin/AdminVouchersPage.jsx';
import { AdminReviewsPage } from '../pages/admin/AdminReviewsPage.jsx';
import { AdminCustomerDetailPage, AdminCustomersPage } from '../pages/admin/AdminCustomersPage.jsx';
import { AdminTeamPage } from '../pages/admin/AdminTeamPage.jsx';
import { NotificationsPage } from '../pages/account/NotificationsPage.jsx';
import { AdminCategoriesPage } from '../pages/admin/AdminCategoriesPage.jsx';
import { AdminProductsPage } from '../pages/admin/AdminProductsPage.jsx';
import { AdminProductNewPage } from '../pages/admin/AdminProductNewPage.jsx';
import { AdminProductEditPage } from '../pages/admin/AdminProductEditPage.jsx';
import { AdminInventoryPage } from '../pages/admin/AdminInventoryPage.jsx';
import { PrivacyPage } from '../pages/PrivacyPage.jsx';
import { NotFoundPage } from '../pages/NotFoundPage.jsx';

// Guards are UX only — the API enforces every permission server-side.
export const routes = [
  {
    path: '/',
    element: <StorefrontLayout />,
    children: [
      { index: true, element: <HomePage /> },
      { path: 'products', element: <ProductListPage /> },
      { path: 'products/:slug', element: <ProductDetailPage /> },
      { path: 'privacy', element: <PrivacyPage /> },
      {
        element: <AuthLayout />,
        children: [
          {
            element: <RedirectIfAuthenticated />,
            children: [
              { path: 'login', element: <LoginPage /> },
              { path: 'register', element: <RegisterPage /> },
            ],
          },
          { path: 'forgot-password', element: <ForgotPasswordPage /> },
          { path: 'reset-password', element: <ResetPasswordPage /> },
        ],
      },
      {
        path: 'account',
        element: <RequireAuth />,
        children: [
          {
            element: <AccountLayout />,
            children: [
              { index: true, element: <ProfilePage /> },
              { path: 'security', element: <SecurityPage /> },
              { path: 'orders', element: <OrdersPage /> },
              { path: 'orders/:orderNumber', element: <OrderDetailPage /> },
              { path: 'addresses', element: <AddressesPage /> },
              { path: 'wishlist', element: <WishlistPage /> },
              { path: 'notifications', element: <NotificationsPage /> },
            ],
          },
        ],
      },
      {
        path: 'cart',
        element: <RequireAuth />,
        children: [{ index: true, element: <CartPage /> }],
      },
      {
        path: 'checkout',
        element: <RequireAuth />,
        children: [
          { index: true, element: <CheckoutPage /> },
          { path: 'sandbox', element: <SandboxPaymentPage /> },
        ],
      },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
  {
    path: '/admin',
    element: <RequireAdmin />,
    children: [
      {
        element: <AdminLayout />,
        children: [
          { index: true, element: <AdminDashboardPage /> },
          { path: 'orders', element: <AdminOrdersPage /> },
          { path: 'orders/:orderNumber', element: <AdminOrderDetailPage /> },
          { path: 'vouchers', element: <AdminVouchersPage /> },
          { path: 'reviews', element: <AdminReviewsPage /> },
          { path: 'customers', element: <AdminCustomersPage /> },
          { path: 'customers/:id', element: <AdminCustomerDetailPage /> },
          { path: 'team', element: <AdminTeamPage /> },
          { path: 'notifications', element: <NotificationsPage /> },
          { path: 'categories', element: <AdminCategoriesPage /> },
          { path: 'products', element: <AdminProductsPage /> },
          { path: 'products/new', element: <AdminProductNewPage /> },
          { path: 'products/:id', element: <AdminProductEditPage /> },
          { path: 'inventory', element: <AdminInventoryPage /> },
          { path: 'settings', element: <AdminSettingsPage /> },
          { path: '*', element: <NotFoundPage /> },
        ],
      },
    ],
  },
];
