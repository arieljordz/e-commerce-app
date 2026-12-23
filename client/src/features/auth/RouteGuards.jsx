import { Navigate, Outlet, useLocation } from 'react-router';
import { useAuth } from './AuthContext.js';
import { PageLoading } from '../../components/ui/PageLoading.jsx';
import { NotFoundPage } from '../../pages/NotFoundPage.jsx';
import { safeRedirect } from '../../utils/safeRedirect.js';

function LoginRedirect() {
  const location = useLocation();
  const redirect = encodeURIComponent(`${location.pathname}${location.search}`);
  return <Navigate to={`/login?redirect=${redirect}`} replace />;
}

/** Signed-in users only. UX only — the API enforces authentication. */
export function RequireAuth() {
  const { status } = useAuth();
  if (status === 'loading') return <PageLoading />;
  if (status === 'anonymous') return <LoginRedirect />;
  return <Outlet />;
}

/**
 * Admins only. Non-admins see "not found" rather than a hint that an admin area
 * exists. UX only — every /admin API route checks the role on the server.
 */
export function RequireAdmin() {
  const { status, user } = useAuth();
  if (status === 'loading') return <PageLoading />;
  if (status === 'anonymous') return <LoginRedirect />;
  if (user.role !== 'admin') {
    return (
      <main className="mx-auto max-w-[85rem] px-4 py-8">
        <NotFoundPage />
      </main>
    );
  }
  return <Outlet />;
}

/** For /login and /register: signed-in users are sent on to where they were going. */
export function RedirectIfAuthenticated() {
  const { status, user } = useAuth();
  const location = useLocation();
  if (status === 'loading') return <PageLoading />;
  if (status === 'authenticated') {
    const target = new URLSearchParams(location.search).get('redirect');
    return <Navigate to={safeRedirect(target, user)} replace />;
  }
  return <Outlet />;
}
