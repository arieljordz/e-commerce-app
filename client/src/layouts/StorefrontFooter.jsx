import { Link } from 'react-router';
import { useCategories, useStoreInfo, useStoreName } from '../features/catalog/queries.js';
import { InstallAppButton } from '../features/pwa/InstallAppButton.jsx';
import { StoreMark } from '../components/StoreMark.jsx';
import { CashIcon, ICON_SM, MailIcon, PhoneIcon, WalletIcon } from '../components/ui/icons.js';

const POLICIES = [
  ['/shipping', 'Shipping'],
  ['/returns', 'Returns and refunds'],
  ['/terms', 'Terms of Sale'],
  ['/privacy', 'Privacy Policy'],
];

const linkClass =
  'inline-flex min-h-11 items-center gap-2 break-all text-emerald-100 underline-offset-4 hover:text-volt hover:underline sm:min-h-8';

function Column({ title, children }) {
  return (
    <div>
      <h2 className="font-semibold text-on-dark">{title}</h2>
      <div className="mt-2">{children}</div>
    </div>
  );
}

/** Contact details and payment methods come from Store settings; nothing is shown that isn't set. */
export function StorefrontFooter() {
  const storeName = useStoreName();
  const store = useStoreInfo().data;
  const categories = (useCategories().data ?? []).slice(0, 4);
  const hasContact = Boolean(store?.contactEmail || store?.contactPhone);
  const payments = [
    store?.codEnabled && { label: 'Cash on delivery', icon: CashIcon },
    store?.onlinePaymentEnabled && { label: 'GCash and Maya', icon: WalletIcon },
  ].filter(Boolean);

  return (
    <footer className="bg-pine text-sm text-emerald-100">
      <div className="mx-auto max-w-[85rem] px-4 py-10 sm:px-6 lg:px-8">
        <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-[1.6fr_1fr_1fr_1.2fr]">
          <div className="space-y-4">
            <div className="flex items-center gap-2 text-lg font-bold text-on-dark">
              <StoreMark size={32} />
              <span className="line-clamp-2 break-words">{storeName}</span>
            </div>
            <p className="max-w-xs">Everyday finds, delivered nationwide.</p>
            {payments.length > 0 && (
              <ul aria-label="Payment methods" className="flex flex-wrap gap-2">
                {payments.map(({ label, icon: Icon }) => (
                  <li
                    key={label}
                    className="inline-flex items-center gap-1.5 rounded-full border border-emerald-700 px-3 py-1 text-xs"
                  >
                    <Icon size={ICON_SM} className="text-volt" />
                    {label}
                  </li>
                ))}
              </ul>
            )}
            <InstallAppButton />
          </div>

          <Column title="Shop">
            <ul>
              <li>
                <Link to="/products" className={linkClass}>
                  All products
                </Link>
              </li>
              {categories.map((category) => (
                <li key={category.id}>
                  <Link to={`/products?category=${category.slug}`} className={linkClass}>
                    {category.name}
                  </Link>
                </li>
              ))}
            </ul>
          </Column>

          <Column title="Help">
            <nav aria-label="Store policies">
              <ul>
                {POLICIES.map(([to, label]) => (
                  <li key={to}>
                    <Link to={to} className={linkClass}>
                      {label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          </Column>

          {hasContact && (
            <Column title="Contact us">
              <ul>
                {store.contactEmail && (
                  <li>
                    <a href={`mailto:${store.contactEmail}`} className={linkClass}>
                      <MailIcon size={ICON_SM} className="shrink-0 text-volt" />
                      <span className="sr-only">Email </span>
                      {store.contactEmail}
                    </a>
                  </li>
                )}
                {store.contactPhone && (
                  <li>
                    <a
                      href={`tel:${store.contactPhone.replace(/[^\d+]/g, '')}`}
                      className={linkClass}
                    >
                      <PhoneIcon size={ICON_SM} className="shrink-0 text-volt" />
                      <span className="sr-only">Call </span>
                      {store.contactPhone}
                    </a>
                  </li>
                )}
              </ul>
            </Column>
          )}
        </div>
        <p className="mt-8 border-t border-emerald-800 pt-6 text-xs">
          © {new Date().getFullYear()} {storeName}
        </p>
      </div>
    </footer>
  );
}
