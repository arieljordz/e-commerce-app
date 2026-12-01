import { Link } from 'react-router';
import { useStoreInfo } from '../features/catalog/queries.js';
import { formatPHP } from '../utils/money.js';

const STORE = import.meta.env.VITE_APP_NAME || 'My Online Store';

/** "Contact us" block with the email/phone the admin set in Store settings. */
export function StoreContact() {
  const store = useStoreInfo();
  const { contactEmail, contactPhone } = store.data ?? {};
  return (
    <section aria-labelledby="policy-contact">
      <h2 id="policy-contact">Contact us</h2>
      {contactEmail || contactPhone ? (
        <ul>
          {contactEmail && (
            <li>
              Email: <a href={`mailto:${contactEmail}`}>{contactEmail}</a>
            </li>
          )}
          {contactPhone && <li>Phone: {contactPhone}</li>}
        </ul>
      ) : (
        <p>Reply to any email we sent you about your order.</p>
      )}
    </section>
  );
}

function ShippingFeeLine() {
  const store = useStoreInfo();
  const s = store.data;
  if (!s) {
    return <li>A flat shipping fee applies to every order and is shown at checkout.</li>;
  }
  return (
    <>
      <li>
        Shipping costs {formatPHP(s.shippingFeeCentavos)} per order, anywhere in the country
        {s.freeShippingThresholdCentavos != null &&
          `, and is free when your items total ${formatPHP(s.freeShippingThresholdCentavos)} or more`}
        .
      </li>
      {s.codEnabled && (
        <li>
          Cash on Delivery is available for orders up to {formatPHP(s.codMaxOrderTotalCentavos)}.
        </li>
      )}
    </>
  );
}

/**
 * Store policies, written from docs/BUSINESS_RULES.md. The store owner must review
 * them (and have them checked for legal compliance) before launch — see
 * docs/RELEASE_READINESS.md.
 */
export function PolicyArticle({ title, updated = '1 December 2026', children }) {
  return (
    <article className="max-w-2xl space-y-4 text-slate-700 [&_h2]:mt-6 [&_h2]:text-lg [&_h2]:font-semibold [&_h2]:text-slate-900 [&_li]:ml-5 [&_li]:list-disc">
      <header className="space-y-1">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">{title}</h1>
        <p className="text-sm text-slate-500">Last updated {updated}</p>
      </header>
      {children}
    </article>
  );
}

export function TermsPage() {
  return (
    <PolicyArticle title="Terms of Sale">
      <p>
        These terms apply to orders placed with {STORE}. By placing an order you agree to them,
        together with our <Link to="/shipping">Shipping Policy</Link>,{' '}
        <Link to="/returns">Returns and Refunds Policy</Link> and{' '}
        <Link to="/privacy">Privacy Policy</Link>.
      </p>
      <h2>Accounts</h2>
      <ul>
        <li>
          You need an account to buy. Keep your password private; you are responsible for orders
          placed with your account.
        </li>
        <li>We may deactivate accounts used for fraud or abuse.</li>
      </ul>
      <h2>Prices and payment</h2>
      <ul>
        <li>
          Prices are in Philippine pesos (PHP) and include VAT. The total, including shipping and
          any voucher discount, is shown before you confirm your order.
        </li>
        <li>
          If a price changes while you check out, we show you the new total and ask you to confirm
          again. We never charge a total you did not see.
        </li>
        <li>
          Payment options: Cash on Delivery (for orders up to the limit shown at checkout), GCash or
          Maya through our payment provider, PayMongo. We never see or store your wallet
          credentials.
        </li>
        <li>
          Online orders must be paid within the time shown at checkout, or they are cancelled
          automatically.
        </li>
      </ul>
      <h2>Orders and stock</h2>
      <ul>
        <li>
          Your order is confirmed when it is placed (Cash on Delivery) or when your online payment
          is confirmed by the payment provider.
        </li>
        <li>Items are reserved for you when the order is placed. We do not take backorders.</li>
        <li>
          We may cancel an order if an item cannot be supplied or a payment cannot be verified; any
          payment is then refunded.
        </li>
      </ul>
      <h2>Vouchers</h2>
      <ul>
        <li>
          One voucher per order. Vouchers apply to the item subtotal, not shipping, and follow the
          conditions shown when you apply them.
        </li>
      </ul>
      <h2>Reviews</h2>
      <ul>
        <li>
          You can review items from delivered orders. Reviews are published after moderation and
          show your first name only.
        </li>
      </ul>
      <h2>Receipts</h2>
      <p>Official receipts are issued separately from this website. Contact us if you need one.</p>
      <StoreContact />
    </PolicyArticle>
  );
}

export function ShippingPage() {
  return (
    <PolicyArticle title="Shipping Policy">
      <ul>
        <li>We ship within the Philippines.</li>
        <ShippingFeeLine />
        <li>
          For Cash on Delivery orders, the store may adjust the shipping fee before the order ships
          (for example for remote areas). You will see the reason on your order page.
        </li>
        <li>
          Orders are packed and handed to a courier by the store. When your order ships we add the
          courier and tracking reference to your order page and notify you.
        </li>
        <li>
          Cash on Delivery: please prepare the exact total shown on your order. If delivery fails,
          the store will contact you.
        </li>
      </ul>
      <StoreContact />
    </PolicyArticle>
  );
}

export function ReturnsPage() {
  return (
    <PolicyArticle title="Returns, Cancellations and Refunds">
      <h2>Cancelling an order</h2>
      <ul>
        <li>
          You can cancel your own order from your order page until the store starts preparing it.
        </li>
        <li>After that, contact us. The store can cancel an order until it ships.</li>
      </ul>
      <h2>Refunds</h2>
      <ul>
        <li>
          If a paid GCash or Maya order is cancelled, we refund the amount paid through the payment
          provider. Refunds are processed manually; the reference is recorded on your order.
        </li>
        <li>
          Cash on Delivery orders are not charged until delivery, so there is nothing to refund
          before then.
        </li>
      </ul>
      <h2>Returns</h2>
      <ul>
        <li>
          If an item arrives damaged or is not what you ordered, contact us with your order number
          and photos. Your rights under the Consumer Act of the Philippines (RA 7394) are not
          affected.
        </li>
      </ul>
      <StoreContact />
    </PolicyArticle>
  );
}
