import { Outlet } from 'react-router';

/** Narrow, centred column for sign-in style forms (inside the storefront layout). */
export function AuthLayout() {
  return (
    <div className="mx-auto w-full max-w-sm py-4 sm:py-8">
      <Outlet />
    </div>
  );
}
