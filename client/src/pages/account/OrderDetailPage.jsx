import { useState } from 'react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router';
import { useMutation } from '@tanstack/react-query';
import { useCancelOrder, useOrder } from '../../features/orders/queries.js';
import {
  CHANNEL_LABELS,
  formatDateTime,
  orderStatusLabel,
  paymentStatusLabel,
} from '../../features/orders/orderStatus.js';
import { AddressLines } from '../../features/orders/AddressForm.jsx';
import { StatusPill } from './OrdersPage.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { FormAlert } from '../../components/ui/FormAlert.jsx';
import { PageLoading } from '../../components/ui/PageLoading.jsx';
import { NotFoundPage } from '../NotFoundPage.jsx';
import { formatPHP } from '../../utils/money.js';
import { imageUrl } from '../../utils/imageUrl.js';
import { goToCheckout, startPayment } from '../../services/ordersApi.js';
import { ReviewForm } from '../../features/reviews/ReviewForm.jsx';
import { CancelledIcon, PaidIcon, ReviewsIcon } from '../../components/ui/icons.js';

const REVIEW_STATUS = {
  pending: 'Thanks! Your review is waiting for approval.',
  published: 'Your review is published.',
  rejected: 'Your review was not published.',
};

/** Delivered orders: one review per product. */
function OrderReviews({ order }) {
  const [open, setOpen] = useState(null);
  const products = [...new Map(order.items.map((i) => [i.productId, i])).values()];
  const byProduct = new Map((order.reviews ?? []).map((r) => [r.productId, r]));
  return (
    <section aria-labelledby="reviews-heading" className="space-y-3">
      <h2 id="reviews-heading" className="text-lg font-semibold">
        Review your items
      </h2>
      <ul className="space-y-3">
        {products.map((item) => {
          const review = byProduct.get(item.productId);
          return (
            <li key={item.productId} className="space-y-2 text-sm">
              <p className="font-medium">{item.productName}</p>
              {review ? (
                <p className="text-slate-600">{REVIEW_STATUS[review.status]}</p>
              ) : open === item.productId ? (
                <ReviewForm
                  orderNumber={order.orderNumber}
                  item={item}
                  onCancel={() => setOpen(null)}
                />
              ) : (
                <Button
                  icon={ReviewsIcon}
                  variant="secondary"
                  onClick={() => setOpen(item.productId)}
                >
                  Write a review<span className="sr-only"> of {item.productName}</span>
                </Button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Shown while an online order awaits payment: due time and a way back to the gateway. */
function PayNow({ order }) {
  const pay = useMutation({
    mutationFn: () => startPayment(order.orderNumber),
    onSuccess: (payment) => goToCheckout(payment.checkoutUrl),
  });
  return (
    <div className="space-y-3 rounded-lg border border-amber-300 bg-amber-50 p-4">
      <p className="text-sm text-amber-900">
        Pay {formatPHP(order.totalCentavos)} by {formatDateTime(order.paymentDueAt)} to confirm this
        order. After that it is cancelled automatically.
      </p>
      <FormAlert>{pay.error?.message}</FormAlert>
      <Button
        icon={PaidIcon}
        loading={pay.isPending}
        loadingText="Opening payment…"
        onClick={() => pay.mutate()}
      >
        Pay now with {CHANNEL_LABELS[order.paymentChannel] ?? 'GCash or Maya'}
      </Button>
    </div>
  );
}

/** Message for the customer coming back from the gateway (?payment=…). */
function PaymentReturnNotice({ order, outcome }) {
  if (!outcome || order.paymentMethod !== 'online') return null;
  if (order.paymentStatus === 'paid') {
    return (
      <FormAlert tone="success">Payment received. Thank you! Your order is confirmed.</FormAlert>
    );
  }
  if (order.status !== 'pending_payment') return null;
  if (outcome === 'return') {
    return (
      <p role="status" className="rounded-md bg-slate-100 px-3 py-2 text-sm text-slate-800">
        We&apos;re confirming your payment. This page updates automatically.
      </p>
    );
  }
  return (
    <FormAlert>
      {outcome === 'failed' ? 'The payment did not go through.' : 'The payment was not completed.'}{' '}
      You can try again below.
    </FormAlert>
  );
}

function CancelOrder({ orderNumber }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const cancel = useCancelOrder(orderNumber);

  if (!open) {
    return (
      <Button icon={CancelledIcon} variant="secondary" onClick={() => setOpen(true)}>
        Cancel order
      </Button>
    );
  }
  return (
    <form
      className="space-y-3 rounded-lg border border-slate-200 p-4"
      onSubmit={(event) => {
        event.preventDefault();
        cancel.mutate(reason.trim() || undefined);
      }}
    >
      <label htmlFor="cancel-reason" className="block text-sm font-medium">
        Reason (optional)
      </label>
      <input
        id="cancel-reason"
        value={reason}
        maxLength={500}
        onChange={(e) => setReason(e.target.value)}
        className="block w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
      />
      <FormAlert>{cancel.error?.message}</FormAlert>
      <div className="flex flex-wrap gap-3">
        <Button
          icon={CancelledIcon}
          type="submit"
          loading={cancel.isPending}
          loadingText="Cancelling…"
        >
          Confirm cancellation
        </Button>
        <Button variant="secondary" onClick={() => setOpen(false)}>
          Keep order
        </Button>
      </div>
    </form>
  );
}

export function OrderDetailPage() {
  const { orderNumber } = useParams();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const order = useOrder(orderNumber);

  if (order.isPending) return <PageLoading label="Loading order…" />;
  if (order.isError) {
    if ([400, 404].includes(order.error.status)) return <NotFoundPage />;
    return <FormAlert>{order.error.message}</FormAlert>;
  }
  const o = order.data;

  return (
    <div className="space-y-6">
      {location.state?.placed &&
        (o.status === 'pending_payment' ? (
          <FormAlert>
            Your order is reserved, but we couldn&apos;t open the payment page. Use Pay now to try
            again.
          </FormAlert>
        ) : (
          <FormAlert tone="success">
            Thank you! Your order has been placed. We sent a confirmation to your email.
          </FormAlert>
        ))}
      <PaymentReturnNotice order={o} outcome={searchParams.get('payment')} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold tracking-tight">Order {o.orderNumber}</h1>
          <p className="text-sm text-slate-600">Placed {formatDateTime(o.placedAt)}</p>
        </div>
        <StatusPill status={o.status} />
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <section aria-labelledby="items-heading" className="space-y-3">
          <h2 id="items-heading" className="text-lg font-semibold">
            Items
          </h2>
          <ul className="divide-y divide-slate-200 border-y border-slate-200">
            {o.items.map((item) => (
              <li key={item.variantId} className="flex gap-3 py-3 text-sm">
                <div className="h-14 w-14 shrink-0 overflow-hidden rounded bg-slate-100">
                  {item.imageUrl && (
                    <img
                      src={imageUrl(item.imageUrl, { width: 112 })}
                      alt=""
                      className="h-full w-full object-cover"
                    />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{item.productName}</p>
                  <p className="text-xs text-slate-600">
                    {[item.variantLabel, `SKU ${item.sku}`].filter(Boolean).join(' · ')}
                  </p>
                  <p className="text-xs text-slate-600">
                    {item.quantity} × {formatPHP(item.unitPriceCentavos)}
                  </p>
                </div>
                <p className="font-medium">{formatPHP(item.lineTotalCentavos)}</p>
              </li>
            ))}
          </ul>
          <dl className="ml-auto max-w-xs space-y-1 text-sm">
            <div className="flex justify-between">
              <dt>Subtotal</dt>
              <dd>{formatPHP(o.subtotalCentavos)}</dd>
            </div>
            {o.discountCentavos > 0 && (
              <div className="flex justify-between">
                <dt>{o.voucher ? `Voucher ${o.voucher.code}` : 'Discount'}</dt>
                <dd>−{formatPHP(o.discountCentavos)}</dd>
              </div>
            )}
            <div className="flex justify-between">
              <dt>Shipping</dt>
              <dd>{o.shippingFeeCentavos ? formatPHP(o.shippingFeeCentavos) : 'Free'}</dd>
            </div>
            <div className="flex justify-between border-t border-slate-200 pt-1 font-semibold">
              <dt>Total</dt>
              <dd>{formatPHP(o.totalCentavos)}</dd>
            </div>
          </dl>
        </section>

        <div className="space-y-6">
          <section aria-labelledby="delivery-heading" className="space-y-2">
            <h2 id="delivery-heading" className="text-lg font-semibold">
              Delivery
            </h2>
            <AddressLines address={o.shippingAddress} />
            {o.shipment?.trackingReference && (
              <p className="text-sm">
                Tracking: {o.shipment.courierName && `${o.shipment.courierName} · `}
                {o.shipment.trackingReference}
              </p>
            )}
            {o.customerNote && <p className="text-sm text-slate-600">Note: {o.customerNote}</p>}
          </section>

          <section aria-labelledby="payment-heading" className="space-y-1">
            <h2 id="payment-heading" className="text-lg font-semibold">
              Payment
            </h2>
            <p className="text-sm">
              {o.paymentMethod === 'cod'
                ? 'Cash on delivery'
                : (CHANNEL_LABELS[o.paymentChannel] ?? 'Online payment')}{' '}
              · {paymentStatusLabel(o.paymentStatus)}
            </p>
            {o.paymentStatus === 'refund_pending' && (
              <p className="text-sm text-slate-600">
                Your payment arrived after the order was cancelled. The store will refund it.
              </p>
            )}
          </section>

          {o.status === 'pending_payment' && <PayNow order={o} />}

          <section aria-labelledby="timeline-heading" className="space-y-2">
            <h2 id="timeline-heading" className="text-lg font-semibold">
              Status history
            </h2>
            <ol className="space-y-3 border-l border-slate-200 pl-4">
              {o.timeline.map((entry, i) => (
                <li key={`${entry.status}-${i}`} className="text-sm">
                  <p className="font-medium">{orderStatusLabel(entry.status)}</p>
                  <p className="text-xs text-slate-600">
                    {formatDateTime(entry.at)} · {entry.by === 'customer' ? 'You' : 'Store'}
                  </p>
                  {entry.note && <p className="text-xs text-slate-600">{entry.note}</p>}
                </li>
              ))}
            </ol>
          </section>

          {o.canReview && <OrderReviews order={o} />}
          {o.canCancel && <CancelOrder orderNumber={o.orderNumber} />}
          <Link to="/account/orders" className="block text-sm underline">
            All orders
          </Link>
        </div>
      </div>
    </div>
  );
}
