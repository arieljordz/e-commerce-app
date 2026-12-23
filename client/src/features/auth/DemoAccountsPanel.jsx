import { DEMO_ACCOUNTS } from '../../config/demoAccounts.js';
import { Button } from '../../components/ui/Button.jsx';
import { ExpandIcon, ICON_MD, SignInIcon } from '../../components/ui/icons.js';

/**
 * Shared test accounts under the login form. Renders nothing when DEMO_ACCOUNTS is empty.
 * `onSignIn({ email, password })` is the login form's own sign-in.
 */
export function DemoAccountsPanel({ onSignIn, disabled }) {
  if (DEMO_ACCOUNTS.length === 0) return null;

  return (
    <details className="group border-t border-slate-200 pt-4">
      <summary className="flex min-h-11 list-none items-center justify-between gap-3 rounded-lg text-sm font-medium text-slate-700 hover:text-forest [&::-webkit-details-marker]:hidden">
        Just exploring? Use a test account
        <ExpandIcon
          size={ICON_MD}
          className="shrink-0 transition-transform group-open:rotate-180 motion-reduce:transition-none"
        />
      </summary>

      <div className="space-y-4 pt-3 text-sm text-slate-600">
        <p>Everyone shares these accounts, so don&apos;t enter personal details.</p>
        <ul className="space-y-3">
          {DEMO_ACCOUNTS.map(({ role, email, password }) => (
            <li
              key={email}
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 p-4"
            >
              <div className="min-w-0 space-y-1">
                <p className="font-semibold text-slate-900">{role}</p>
                <dl className="space-y-1">
                  <div>
                    <dt className="inline">Email: </dt>
                    <dd className="inline wrap-anywhere text-slate-900">{email}</dd>
                  </div>
                  <div>
                    <dt className="inline">Password: </dt>
                    <dd className="inline font-mono wrap-anywhere text-slate-900">{password}</dd>
                  </div>
                </dl>
              </div>
              <Button
                variant="secondary"
                icon={SignInIcon}
                className="sm:min-h-11"
                aria-label={`Sign in as ${role}`}
                disabled={disabled}
                onClick={() => onSignIn({ email, password })}
              >
                Sign in
              </Button>
            </li>
          ))}
        </ul>
      </div>
    </details>
  );
}
