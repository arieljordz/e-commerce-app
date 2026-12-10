import { useStoreName } from '../features/catalog/queries.js';
import { PolicyArticle, StoreContact } from './PolicyPages.jsx';

/** Data Privacy Act of 2012 (RA 10173) notice. Owner/legal review required before launch. */
export function PrivacyPage() {
  const storeName = useStoreName();
  return (
    <PolicyArticle title="Privacy Policy">
      <p>
        {storeName} respects your privacy and processes personal data in line with the Data Privacy Act
        of 2012 (Republic Act No. 10173).
      </p>
      <h2>What we collect</h2>
      <ul>
        <li>
          Account details: name, email address, optional phone number and a protected (hashed)
          password.
        </li>
        <li>Delivery addresses you save, and the address, items and totals of each order.</li>
        <li>
          Payment status and the payment provider&apos;s reference. We never receive or store card
          numbers or e-wallet credentials.
        </li>
        <li>Reviews you submit, and in-app notifications about your orders.</li>
        <li>
          Security records: sign-in sessions and a one-way hash of the IP address used for
          administrative actions.
        </li>
      </ul>
      <h2>Why we use it</h2>
      <ul>
        <li>
          To create your account, process and deliver your orders, and send order and password-reset
          emails.
        </li>
        <li>To prevent fraud and keep the store secure.</li>
        <li>To meet legal and accounting obligations.</li>
      </ul>
      <p>We do not sell your personal data or use it for advertising.</p>
      <h2>Who we share it with</h2>
      <ul>
        <li>Couriers: your name, phone and delivery address, to deliver your order.</li>
        <li>PayMongo, for GCash and Maya payments.</li>
        <li>
          Service providers that host our website, database, images and email, under agreements that
          protect your data.
        </li>
      </ul>
      <h2>How long we keep it</h2>
      <ul>
        <li>Order records are kept as long as required for accounting and tax purposes.</li>
        <li>
          In-app notifications are deleted after 180 days; payment webhook records after about 13
          months.
        </li>
        <li>
          Account data is kept until you ask us to delete your account, except what we must keep for
          orders.
        </li>
      </ul>
      <h2>Your rights</h2>
      <p>
        You may ask to access, correct or delete your personal data, object to its processing, or
        file a complaint with the National Privacy Commission. You can update your profile and
        addresses yourself under My account. For other requests, including account deletion, contact
        us below.
      </p>
      <StoreContact />
    </PolicyArticle>
  );
}
