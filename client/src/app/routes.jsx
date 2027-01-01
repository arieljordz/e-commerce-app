import { lazy } from 'react';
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
import { LoginPage } from '../pages/auth/LoginPage.jsx';
import { RegisterPage } from '../pages/auth/RegisterPage.jsx';
import { ForgotPasswordPage } from '../pages/auth/ForgotPasswordPage.jsx';
import { ResetPasswordPage } from '../pages/auth/ResetPasswordPage.jsx';
import { ProfilePage } from '../pages/account/ProfilePage.jsx';
import { SecurityPage } from '../pages/account/SecurityPage.jsx';
import { NotificationsPage } from '../pages/account/NotificationsPage.jsx';
import { PrivacyPage } from '../pages/PrivacyPage.jsx';
import { ReturnsPage, ShippingPage, TermsPage } from '../pages/PolicyPages.jsx';
import { NotFoundPage } from '../pages/NotFoundPage.jsx';

// Admin pages load on demand, so customers never download the admin bundle.
// AdminLayout wraps them in <Suspense>.
const adminPage = (name, load) => lazy(() => load().then((module) => ({ default: module[name] })));
const AdminDashboardPage = adminPage(
  'AdminDashboardPage',
  () => import('../pages/admin/AdminDashboardPage.jsx'),
);
const AdminOrdersPage = adminPage(
  'AdminOrdersPage',
  () => import('../pages/admin/AdminOrdersPage.jsx'),
);
const AdminOrderDetailPage = adminPage(
  'AdminOrderDetailPage',
  () => import('../pages/admin/AdminOrderDetailPage.jsx'),
);
const AdminVouchersPage = adminPage(
  'AdminVouchersPage',
  () => import('../pages/admin/AdminVouchersPage.jsx'),
);
const AdminReviewsPage = adminPage(
  'AdminReviewsPage',
  () => import('../pages/admin/AdminReviewsPage.jsx'),
);
const AdminCustomersPage = adminPage(
  'AdminCustomersPage',
  () => import('../pages/admin/AdminCustomersPage.jsx'),
);
const AdminCustomerDetailPage = adminPage(
  'AdminCustomerDetailPage',
  () => import('../pages/admin/AdminCustomersPage.jsx'),
);
const AdminTeamPage = adminPage('AdminTeamPage', () => import('../pages/admin/AdminTeamPage.jsx'));
const AdminCategoriesPage = adminPage(
  'AdminCategoriesPage',
  () => import('../pages/admin/AdminCategoriesPage.jsx'),
);
const AdminProductsPage = adminPage(
  'AdminProductsPage',
  () => import('../pages/admin/AdminProductsPage.jsx'),
);
const AdminProductNewPage = adminPage(
  'AdminProductNewPage',
  () => import('../pages/admin/AdminProductNewPage.jsx'),
);
const AdminProductEditPage = adminPage(
  'AdminProductEditPage',
  () => import('../pages/admin/AdminProductEditPage.jsx'),
);
const AdminInventoryPage = adminPage(
  'AdminInventoryPage',
  () => import('../pages/admin/AdminInventoryPage.jsx'),
);
const AdminSettingsPage = adminPage(
  'AdminSettingsPage',
  () => import('../pages/admin/AdminSettingsPage.jsx'),
);
const AdminBackupPage = adminPage(
  'AdminBackupPage',
  () => import('../pages/admin/AdminBackupPage.jsx'),
);

// Guards are UX only — the API enforces every permission server-side.
export const routes = [
  {
    path: '/',
    element: <StorefrontLayout />,
    children: [
      { index: true, element: <HomePage />, handle: { title: 'Home' } },
      { path: 'products', element: <ProductListPage />, handle: { title: 'Products' } },
      { path: 'products/:slug', element: <ProductDetailPage />, handle: { title: 'Product' } },
      { path: 'privacy', element: <PrivacyPage />, handle: { title: 'Privacy Policy' } },
      { path: 'terms', element: <TermsPage />, handle: { title: 'Terms of Sale' } },
      { path: 'shipping', element: <ShippingPage />, handle: { title: 'Shipping Policy' } },
      { path: 'returns', element: <ReturnsPage />, handle: { title: 'Returns and refunds' } },
      {
        element: <AuthLayout />,
        children: [
          {
            element: <RedirectIfAuthenticated />,
            children: [
              { path: 'login', element: <LoginPage />, handle: { title: 'Sign in' } },
              { path: 'register', element: <RegisterPage />, handle: { title: 'Create account' } },
            ],
          },
          {
            path: 'forgot-password',
            element: <ForgotPasswordPage />,
            handle: { title: 'Forgot password' },
          },
          {
            path: 'reset-password',
            element: <ResetPasswordPage />,
            handle: { title: 'Reset password' },
          },
        ],
      },
      {
        path: 'account',
        element: <RequireAuth />,
        children: [
          {
            element: <AccountLayout />,
            children: [
              { index: true, element: <ProfilePage />, handle: { title: 'My account' } },
              {
                path: 'security',
                element: <SecurityPage />,
                handle: { title: 'Password and security' },
              },
              { path: 'orders', element: <OrdersPage />, handle: { title: 'My orders' } },
              {
                path: 'orders/:orderNumber',
                element: <OrderDetailPage />,
                handle: { title: 'Order details' },
              },
              { path: 'addresses', element: <AddressesPage />, handle: { title: 'Addresses' } },
              { path: 'wishlist', element: <WishlistPage />, handle: { title: 'Wishlist' } },
              {
                path: 'notifications',
                element: <NotificationsPage />,
                handle: { title: 'Notifications' },
              },
            ],
          },
        ],
      },
      {
        path: 'cart',
        element: <RequireAuth />,
        children: [{ index: true, element: <CartPage />, handle: { title: 'Cart' } }],
      },
      {
        path: 'checkout',
        element: <RequireAuth />,
        children: [
          { index: true, element: <CheckoutPage />, handle: { title: 'Checkout' } },
          { path: 'sandbox', element: <SandboxPaymentPage />, handle: { title: 'Test payment' } },
        ],
      },
      { path: '*', element: <NotFoundPage />, handle: { title: 'Page not found' } },
    ],
  },
  {
    path: '/admin',
    element: <RequireAdmin />,
    children: [
      {
        element: <AdminLayout />,
        children: [
          { index: true, element: <AdminDashboardPage />, handle: { title: 'Admin dashboard' } },
          { path: 'orders', element: <AdminOrdersPage />, handle: { title: 'Admin · Orders' } },
          {
            path: 'orders/:orderNumber',
            element: <AdminOrderDetailPage />,
            handle: { title: 'Admin · Order' },
          },
          {
            path: 'vouchers',
            element: <AdminVouchersPage />,
            handle: { title: 'Admin · Vouchers' },
          },
          { path: 'reviews', element: <AdminReviewsPage />, handle: { title: 'Admin · Reviews' } },
          {
            path: 'customers',
            element: <AdminCustomersPage />,
            handle: { title: 'Admin · Customers' },
          },
          {
            path: 'customers/:id',
            element: <AdminCustomerDetailPage />,
            handle: { title: 'Admin · Customer' },
          },
          {
            path: 'team',
            element: <AdminTeamPage />,
            handle: { title: 'Admin · Team and audit log' },
          },
          {
            path: 'notifications',
            element: <NotificationsPage />,
            handle: { title: 'Admin · Notifications' },
          },
          {
            path: 'categories',
            element: <AdminCategoriesPage />,
            handle: { title: 'Admin · Categories' },
          },
          {
            path: 'products',
            element: <AdminProductsPage />,
            handle: { title: 'Admin · Products' },
          },
          {
            path: 'products/new',
            element: <AdminProductNewPage />,
            handle: { title: 'Admin · New product' },
          },
          {
            path: 'products/:id',
            element: <AdminProductEditPage />,
            handle: { title: 'Admin · Edit product' },
          },
          {
            path: 'inventory',
            element: <AdminInventoryPage />,
            handle: { title: 'Admin · Inventory' },
          },
          {
            path: 'settings',
            element: <AdminSettingsPage />,
            handle: { title: 'Admin · Store settings' },
          },
          {
            path: 'backup',
            element: <AdminBackupPage />,
            handle: { title: 'Admin · Backup and restore' },
          },
          { path: '*', element: <NotFoundPage />, handle: { title: 'Page not found' } },
        ],
      },
    ],
  },
];
