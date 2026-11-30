import { StorefrontLayout } from '../layouts/StorefrontLayout.jsx';
import { AccountLayout } from '../layouts/AccountLayout.jsx';
import { AdminLayout } from '../layouts/AdminLayout.jsx';
import { HomePage } from '../pages/storefront/HomePage.jsx';
import { AccountOverviewPage } from '../pages/account/AccountOverviewPage.jsx';
import { AdminDashboardPage } from '../pages/admin/AdminDashboardPage.jsx';
import { NotFoundPage } from '../pages/NotFoundPage.jsx';

// Route guards for /account (customer) and /admin (admin) arrive with auth in
// Phase 1. They are UX only — the API enforces every permission server-side.
export const routes = [
  {
    path: '/',
    element: <StorefrontLayout />,
    children: [
      { index: true, element: <HomePage /> },
      {
        path: 'account',
        element: <AccountLayout />,
        children: [{ index: true, element: <AccountOverviewPage /> }],
      },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
  {
    path: '/admin',
    element: <AdminLayout />,
    children: [
      { index: true, element: <AdminDashboardPage /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
];
