// Customer-facing wording for order and payment states (ARCHITECTURE §6).
import {
  AwaitingPaymentIcon,
  CancelledIcon,
  CashIcon,
  DeliveredIcon,
  DeliveryFailedIcon,
  PackedIcon,
  PaidIcon,
  PaymentFailedIcon,
  PlacedIcon,
  ProcessingIcon,
  ReturnedIcon,
  RetryIcon,
  ShippedIcon,
} from '../../components/ui/icons.js';

export const ORDER_STATUS_LABELS = {
  pending_payment: 'Awaiting payment',
  placed: 'Order placed',
  processing: 'Processing',
  packed: 'Packed',
  shipped: 'Shipped',
  delivered: 'Delivered',
  delivery_failed: 'Delivery attempt failed',
  returned: 'Returned to store',
  cancelled: 'Cancelled',
};

export const PAYMENT_STATUS_LABELS = {
  unpaid: 'Pay on delivery',
  collected: 'Paid (cash collected)',
  failed_collection: 'Payment not collected',
  pending: 'Payment pending',
  paid: 'Paid',
  failed: 'Payment failed',
  expired: 'Payment expired',
  refund_pending: 'Refund in progress',
  refunded: 'Refunded',
};

// One try at paying online. Admins see every attempt on an order.
export const PAYMENT_ATTEMPT_LABELS = {
  created: 'Opening payment page',
  pending: 'Waiting for payment',
  paid: 'Paid',
  failed: 'Failed',
  expired: 'Expired',
  cancelled: 'Cancelled',
};

// One icon per state, so a status never depends on colour alone.
export const ORDER_STATUS_ICONS = {
  pending_payment: AwaitingPaymentIcon,
  placed: PlacedIcon,
  processing: ProcessingIcon,
  packed: PackedIcon,
  shipped: ShippedIcon,
  delivered: DeliveredIcon,
  delivery_failed: DeliveryFailedIcon,
  returned: ReturnedIcon,
  cancelled: CancelledIcon,
};

export const PAYMENT_STATUS_ICONS = {
  unpaid: CashIcon,
  collected: CashIcon,
  failed_collection: PaymentFailedIcon,
  pending: AwaitingPaymentIcon,
  paid: PaidIcon,
  failed: PaymentFailedIcon,
  expired: PaymentFailedIcon,
  refund_pending: RetryIcon,
  refunded: ReturnedIcon,
};

export const CHANNEL_LABELS = { gcash: 'GCash', maya: 'Maya' };

export const STATUS_TONES = {
  cancelled: 'bg-slate-100 text-slate-700',
  delivery_failed: 'bg-amber-100 text-amber-800',
  returned: 'bg-slate-100 text-slate-700',
  delivered: 'bg-green-100 text-green-800',
};

export const orderStatusLabel = (status) => ORDER_STATUS_LABELS[status] ?? status;
export const paymentStatusLabel = (status) => PAYMENT_STATUS_LABELS[status] ?? status;

export function formatDateTime(value) {
  return new Date(value).toLocaleString('en-PH', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Manila',
  });
}
